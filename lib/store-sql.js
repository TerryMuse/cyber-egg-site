'use strict';

/**
 * SQL 数据层（Cloudflare D1）：与 store-memory 公开 API 一一对应的 async 实现。
 * 计数类字段（失效票数、领取数等）一律由查询聚合得出，不落冗余计数列。
 */

const crypto = require('node:crypto');
const { EGGS } = require('./seed');
const { hashPassword } = require('./auth');
const d1 = require('./d1');

const CATEGORIES = ['API额度', '服务器', 'GPU', '工具', '托管', '代码', '其他'];
const GRADES = ['金蛋', '银蛋', '铜蛋'];

const DDL = [
  `CREATE TABLE IF NOT EXISTS meta (
     key TEXT PRIMARY KEY,
     value TEXT
   )`,
  `CREATE TABLE IF NOT EXISTS users (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     username TEXT UNIQUE,
     password TEXT,
     role TEXT,
     created_at TEXT
   )`,
  `CREATE TABLE IF NOT EXISTS eggs (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     vendor TEXT,
     title TEXT,
     description TEXT,
     category TEXT,
     grade TEXT,
     score REAL,
     claim_url TEXT,
     claim_method TEXT,
     source TEXT,
     claim_deadline TEXT,
     validity_after_claim TEXT,
     status TEXT,
     submitted_by INTEGER,
     submitted_at TEXT,
     reviewed_by INTEGER,
     reviewed_at TEXT,
     review_note TEXT,
     last_checked_at TEXT,
     created_at TEXT,
     updated_at TEXT
   )`,
  `CREATE TABLE IF NOT EXISTS egg_states (
     user_id INTEGER,
     egg_id INTEGER,
     state TEXT,
     updated_at TEXT,
     PRIMARY KEY (user_id, egg_id)
   )`,
  `CREATE TABLE IF NOT EXISTS fail_reports (
     egg_id INTEGER,
     user_id INTEGER,
     reason TEXT,
     created_at TEXT,
     PRIMARY KEY (egg_id, user_id)
   )`,
  `CREATE TABLE IF NOT EXISTS events (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     type TEXT,
     text TEXT,
     created_at TEXT
   )`,
  `CREATE TABLE IF NOT EXISTS reviews (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     egg_id INTEGER,
     action TEXT,
     note TEXT,
     actor_id INTEGER,
     actor_name TEXT,
     created_at TEXT
   )`,
  `CREATE INDEX IF NOT EXISTS idx_eggs_status ON eggs (status)`,
  `CREATE INDEX IF NOT EXISTS idx_eggs_category ON eggs (category)`,
  `CREATE INDEX IF NOT EXISTS idx_reviews_egg ON reviews (egg_id)`
];

const EGG_COLUMNS = [
  'id', 'vendor', 'title', 'description', 'category', 'grade', 'score',
  'claim_url', 'claim_method', 'source', 'claim_deadline', 'validity_after_claim',
  'status', 'submitted_by', 'submitted_at', 'reviewed_by', 'reviewed_at',
  'review_note', 'last_checked_at', 'created_at', 'updated_at'
];

/* ---------------- 基础工具 ---------------- */

function nowISO() {
  return new Date().toISOString();
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T23:59:59+08:00`).getTime();
  if (Number.isNaN(target)) return null;
  return Math.ceil((target - Date.now()) / 86400000);
}

function toNumberOrNull(value) {
  return value === null || value === undefined ? null : Number(value);
}

function toUser(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    username: row.username,
    password_hash: row.password,
    role: row.role,
    created_at: row.created_at
  };
}

function toEgg(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    vendor: row.vendor,
    title: row.title,
    description: row.description,
    category: row.category,
    grade: row.grade,
    score: Number(row.score),
    claim_url: row.claim_url === undefined ? null : row.claim_url,
    claim_method: row.claim_method === undefined ? '' : row.claim_method,
    source: row.source === undefined ? null : row.source,
    claim_deadline: row.claim_deadline === undefined ? null : row.claim_deadline,
    validity_after_claim: row.validity_after_claim === undefined ? null : row.validity_after_claim,
    status: row.status,
    // 与内存版一致：原样返回的蛋对象里计数恒为 0，真实票数由 decorate 聚合覆盖
    fail_votes: 0,
    submitted_by: toNumberOrNull(row.submitted_by),
    reviewed_by: toNumberOrNull(row.reviewed_by),
    review_note: row.review_note === undefined ? null : row.review_note,
    last_checked_at: row.last_checked_at === undefined ? null : row.last_checked_at,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function placeholders(count) {
  return new Array(count).fill('?').join(',');
}

/** 表名与列名来自本文件内的常量，取值全部走绑定参数。 */
async function insertRows(table, columns, rows) {
  const per = Math.max(1, Math.floor(90 / columns.length));
  for (let i = 0; i < rows.length; i += per) {
    const slice = rows.slice(i, i + per);
    const tuple = `(${placeholders(columns.length)})`;
    const sql = `INSERT INTO ${table} (${columns.join(',')}) VALUES ${slice.map(() => tuple).join(',')}`;
    await d1.query(sql, slice.flat());
  }
}

async function pushEvent(type, text) {
  await d1.query('INSERT INTO events (type, text, created_at) VALUES (?, ?, ?)', [type, text, nowISO()]);
  await d1.query('DELETE FROM events WHERE id NOT IN (SELECT id FROM events ORDER BY id DESC LIMIT 60)');
}

/* ---------------- 初始化与种子 ---------------- */

async function ping() {
  await d1.query('SELECT 1 AS ok');
}

async function init() {
  for (const sql of DDL) await d1.query(sql);

  const counted = await d1.query('SELECT COUNT(*) AS n FROM eggs');
  if (Number(counted[0] && counted[0].n) === 0) {
    const now = nowISO();
    const rows = EGGS.map((item, index) => [
      index + 1,
      item.vendor,
      item.title,
      item.description,
      item.category,
      item.grade,
      item.score,
      item.claim_url || null,
      item.claim_method || '',
      item.source || null,
      item.claim_deadline || null,
      item.validity_after_claim || null,
      item.status || 'active',
      null,
      null,
      null,
      null,
      null,
      now,
      now,
      now
    ]);
    // 显式指定 id（1..N），保证 /egg/3 之类的链接在 SQL 模式下与内存版一致
    await insertRows('eggs', EGG_COLUMNS, rows);
    await d1.query(
      'INSERT INTO reviews (egg_id, action, note, actor_id, actor_name, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [null, 'init', `初始化蛋库，导入 ${rows.length} 颗鸡蛋`, null, null, now]
    );
    await pushEvent('system', `蛋库初始化完成，共 ${rows.length} 颗鸡蛋入库`);
  }

  // 2026-12-26 InstaBox 新规同步（幂等）：存量库门槛文案改对
  await d1.query(
    "UPDATE eggs SET claim_method = ? WHERE vendor = 'InstaBox' AND claim_method LIKE '%门槛：无绑卡%'",
    ['入口 instabox.io 用 Google 登录 → 创建实例 → 控制台拿 SSH 连接。门槛：2026-12-23 起新免费账号须绑卡验证（不扣费），此前注册的老账号免绑；闲置30分钟暂停，重新唤醒即可。']
  );

  await getSecret();
  return { mode: 'd1' };
}

async function getSecret() {
  const fromEnv = String(process.env.CE_SESSION_SECRET || '').trim();
  if (fromEnv.length >= 32) return fromEnv;

  const rows = await d1.query('SELECT value FROM meta WHERE key = ?', ['session_secret']);
  const stored = rows[0] ? String(rows[0].value || '').trim() : '';
  if (stored.length >= 32) return stored;

  const key = crypto.randomBytes(32).toString('hex');
  await d1.query(
    'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    ['session_secret', key]
  );
  return key;
}

/* ---------------- 用户 ---------------- */

async function findUserByUsername(username) {
  const name = String(username || '').trim();
  if (!name) return null;
  const rows = await d1.query('SELECT * FROM users WHERE lower(username) = lower(?) LIMIT 1', [name]);
  return toUser(rows[0]);
}

async function findUserById(id) {
  const rows = await d1.query('SELECT * FROM users WHERE id = ? LIMIT 1', [Number(id)]);
  return toUser(rows[0]);
}

async function userById(id) {
  return findUserById(id);
}

async function createUser(username, password) {
  const name = String(username || '').trim();
  if (!/^[A-Za-z0-9_\u4e00-\u9fa5-]{3,20}$/.test(name)) {
    return { error: '用户名需 3-20 位，仅限中英文、数字、下划线与短横线' };
  }
  if (String(password || '').length < 8) return { error: '密码至少 8 位' };
  if (await findUserByUsername(name)) return { error: '这个用户名已经被人抢先注册了' };

  const createdAt = nowISO();
  const passwordHash = hashPassword(password);
  let meta;
  try {
    ({ meta } = await d1.queryMeta(
      'INSERT INTO users (username, password, role, created_at) VALUES (?, ?, ?, ?)',
      [name, passwordHash, 'user', createdAt]
    ));
  } catch (err) {
    if (/UNIQUE/i.test(String(err && err.message))) return { error: '这个用户名已经被人抢先注册了' };
    throw err;
  }
  const user = {
    id: Number(meta.last_row_id),
    username: name,
    password_hash: passwordHash,
    role: 'user',
    created_at: createdAt
  };
  await pushEvent('join', `新成员 @${name} 接入赛博蛋网`);
  return { user };
}

/**
 * 管理员账号只来自部署时注入的环境变量，不在代码或数据文件中留有默认口令。
 * CE_ADMIN_USER 默认 admin；CE_ADMIN_PASSWORD 必须由部署方提供且不少于 16 位。
 */
async function ensureAdmin() {
  const username = String(process.env.CE_ADMIN_USER || 'admin').trim();
  const password = String(process.env.CE_ADMIN_PASSWORD || '');
  if (!password) return { status: 'disabled', reason: 'CE_ADMIN_PASSWORD 未注入，管理员登录关闭' };
  if (password.length < 16) return { status: 'rejected', reason: 'CE_ADMIN_PASSWORD 少于 16 位，管理员登录关闭' };

  const existing = await findUserByUsername(username);
  if (existing && existing.role !== 'admin') {
    return { status: 'rejected', reason: `同名普通用户 @${username} 已存在，拒绝提权` };
  }
  if (existing) {
    await d1.query('UPDATE users SET password = ? WHERE id = ?', [hashPassword(password), existing.id]);
    return { status: 'updated', username };
  }

  const createdAt = nowISO();
  const { meta } = await d1.queryMeta(
    'INSERT INTO users (username, password, role, created_at) VALUES (?, ?, ?, ?)',
    [username, hashPassword(password), 'admin', createdAt]
  );
  const id = Number(meta.last_row_id);
  await d1.query(
    'INSERT INTO reviews (egg_id, action, note, actor_id, actor_name, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [null, 'admin_bootstrap', '管理员账号由部署环境变量创建', id, username, createdAt]
  );
  return { status: 'created', username };
}

/* ---------------- 读取与装饰 ---------------- */

async function context(viewer) {
  const counts = new Map();
  for (const row of await d1.query('SELECT egg_id, COUNT(*) AS n FROM fail_reports GROUP BY egg_id')) {
    counts.set(Number(row.egg_id), Number(row.n));
  }
  const states = new Map();
  const reports = new Set();
  if (viewer) {
    const uid = viewer.id;
    for (const row of await d1.query('SELECT egg_id, state FROM egg_states WHERE user_id = ?', [uid])) {
      states.set(Number(row.egg_id), row.state);
    }
    for (const row of await d1.query('SELECT egg_id FROM fail_reports WHERE user_id = ?', [uid])) {
      reports.add(Number(row.egg_id));
    }
  }
  return { counts, states, reports };
}

function decorateWith(egg, viewer, ctx) {
  const uid = viewer ? viewer.id : null;
  const own = uid ? ctx.states.get(egg.id) || null : null;
  const voted = uid ? ctx.reports.has(egg.id) : false;
  const left = daysUntil(egg.claim_deadline);
  return {
    ...egg,
    fail_votes: ctx.counts.get(egg.id) || 0,
    my_state: own,
    my_report: voted,
    days_left: left,
    expiring_soon: left !== null && left >= 0 && left <= 7,
    overdue: left !== null && left < 0
  };
}

async function decorate(egg, viewer) {
  if (!egg) return null;
  return decorateWith(egg, viewer, await context(viewer));
}

async function getEgg(id, viewer) {
  const rows = await d1.query('SELECT * FROM eggs WHERE id = ? LIMIT 1', [Number(id)]);
  if (!rows.length) return null;
  return decorateWith(toEgg(rows[0]), viewer, await context(viewer));
}

async function listEggs(options = {}) {
  const { q = '', cat = '', grade = '', status = 'active', sort = 'score', viewer = null, mine = '' } = options;
  const keyword = String(q).trim().toLowerCase();
  const ctx = await context(viewer);
  let rows = (await d1.query('SELECT * FROM eggs')).map((row) => decorateWith(toEgg(row), viewer, ctx));

  if (status === 'active') rows = rows.filter((e) => e.status === 'active');
  else if (status === 'expired') rows = rows.filter((e) => e.status === 'expired');
  else if (status === 'all') rows = rows.filter((e) => e.status !== 'pending' && e.status !== 'rejected');
  else if (status === 'pending') rows = rows.filter((e) => e.status === 'pending');

  if (cat) rows = rows.filter((e) => e.category === cat);
  if (grade) rows = rows.filter((e) => e.grade === grade);

  if (keyword) {
    rows = rows.filter((e) =>
      [e.vendor, e.title, e.description, e.claim_method, e.category, e.source]
        .join(' ')
        .toLowerCase()
        .includes(keyword)
    );
  }

  if (mine === 'claimed') rows = rows.filter((e) => e.my_state === 'claimed');
  if (mine === 'want') rows = rows.filter((e) => e.my_state === 'want');

  rows.sort((a, b) => {
    if (sort === 'deadline') {
      const da = a.claim_deadline ? new Date(a.claim_deadline).getTime() : Infinity;
      const db = b.claim_deadline ? new Date(b.claim_deadline).getTime() : Infinity;
      return da - db;
    }
    if (sort === 'newest') return b.id - a.id;
    if (sort === 'risk') return b.fail_votes - a.fail_votes;
    return b.score - a.score;
  });
  return rows;
}

async function categoryFacets(viewer) {
  const rows = await listEggs({ status: 'all', viewer });
  const map = new Map();
  for (const egg of rows) map.set(egg.category, (map.get(egg.category) || 0) + 1);
  return [...map.entries()].map(([name, count]) => ({ name, count }));
}

async function countOf(sql, params = []) {
  const rows = await d1.query(sql, params);
  return Number((rows[0] && rows[0].n) || 0);
}

async function stats(viewer) {
  const ctx = await context(viewer);
  const all = (await d1.query('SELECT * FROM eggs')).map((row) => decorateWith(toEgg(row), viewer, ctx));
  const active = all.filter((e) => e.status === 'active');
  return {
    total: active.length,
    gold: active.filter((e) => e.grade === '金蛋').length,
    expiring: active.filter((e) => e.expiring_soon).length,
    claims: await countOf("SELECT COUNT(*) AS n FROM egg_states WHERE state = 'claimed'"),
    reports: await countOf('SELECT COUNT(*) AS n FROM fail_reports'),
    members: await countOf('SELECT COUNT(*) AS n FROM users'),
    pending: all.filter((e) => e.status === 'pending').length
  };
}

/* ---------------- 个人领取状态 ---------------- */

async function setEggState(userId, eggId, next) {
  const rows = await d1.query('SELECT * FROM eggs WHERE id = ? LIMIT 1', [Number(eggId)]);
  if (!rows.length) return { error: '这颗蛋已经被回收了' };
  const egg = toEgg(rows[0]);

  const prevRows = await d1.query('SELECT state FROM egg_states WHERE user_id = ? AND egg_id = ?', [Number(userId), egg.id]);
  const prev = prevRows[0] ? prevRows[0].state : null;

  if (next === 'claimed' || next === 'want') {
    await d1.query(
      'INSERT INTO egg_states (user_id, egg_id, state, updated_at) VALUES (?, ?, ?, ?) ' +
        'ON CONFLICT(user_id, egg_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at',
      [Number(userId), egg.id, next, nowISO()]
    );
  } else {
    await d1.query('DELETE FROM egg_states WHERE user_id = ? AND egg_id = ?', [Number(userId), egg.id]);
  }

  if (prev !== next) {
    const label = next === 'claimed' ? '已领取' : next === 'want' ? '加入待领' : '移出清单';
    const who = await findUserById(userId);
    await pushEvent('state', `@${who ? who.username : '匿名'} 将「${egg.vendor}」${label}`);
  }
  return { state: next ?? null };
}

async function userStates(userId) {
  const out = {};
  const rows = await d1.query('SELECT egg_id, state FROM egg_states WHERE user_id = ?', [Number(userId)]);
  for (const row of rows) out[String(row.egg_id)] = row.state;
  return out;
}

/* ---------------- 失效报告 ---------------- */

async function voteCount(eggId) {
  return countOf('SELECT COUNT(*) AS n FROM fail_reports WHERE egg_id = ?', [Number(eggId)]);
}

async function reportFail(userId, eggId, reason) {
  const rows = await d1.query('SELECT * FROM eggs WHERE id = ? LIMIT 1', [Number(eggId)]);
  if (!rows.length) return { error: '这颗蛋已经被回收了' };
  const egg = toEgg(rows[0]);
  const text = String(reason || '').trim().slice(0, 200);
  const at = nowISO();

  await d1.query(
    'INSERT INTO fail_reports (egg_id, user_id, reason, created_at) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(egg_id, user_id) DO UPDATE SET reason = excluded.reason, created_at = excluded.created_at',
    [egg.id, Number(userId), text || '未填写原因', at]
  );
  await d1.query('UPDATE eggs SET updated_at = ? WHERE id = ?', [at, egg.id]);

  const count = await voteCount(egg.id);
  const who = await findUserById(userId);
  await pushEvent('report', `@${who ? who.username : '匿名'} 报告「${egg.vendor}」可能失效（${count} 票）`);

  let status = egg.status;
  if (count >= 3 && egg.status === 'active') {
    status = 'review';
    await d1.query('UPDATE eggs SET status = ?, updated_at = ? WHERE id = ?', [status, nowISO(), egg.id]);
    await pushEvent('review', `「${egg.vendor}」累计 3 票失效报告，已进入人工复核`);
  }
  return { count, status };
}

async function withdrawReport(userId, eggId) {
  const rows = await d1.query('SELECT * FROM eggs WHERE id = ? LIMIT 1', [Number(eggId)]);
  if (!rows.length) return { error: '这颗蛋已经被回收了' };
  const egg = toEgg(rows[0]);

  await d1.query('DELETE FROM fail_reports WHERE egg_id = ? AND user_id = ?', [egg.id, Number(userId)]);
  const count = await voteCount(egg.id);
  let status = egg.status;
  if (count < 3 && egg.status === 'review') {
    status = 'active';
    await d1.query('UPDATE eggs SET status = ?, updated_at = ? WHERE id = ?', [status, nowISO(), egg.id]);
  }
  return { count, status };
}

async function hasReported(userId, eggId) {
  const rows = await d1.query('SELECT 1 AS ok FROM fail_reports WHERE egg_id = ? AND user_id = ? LIMIT 1', [
    Number(eggId),
    Number(userId)
  ]);
  return Boolean(rows.length);
}

async function failReasons(eggId) {
  return d1.query('SELECT reason, created_at FROM fail_reports WHERE egg_id = ? ORDER BY created_at DESC', [Number(eggId)]);
}

/* ---------------- 投稿与审核 ---------------- */

async function submitEgg(user, data) {
  const vendor = String(data.vendor || '').trim().slice(0, 80);
  const title = String(data.title || '').trim().slice(0, 160);
  const description = String(data.description || '').trim().slice(0, 2000);
  const claimMethod = String(data.claim_method || '').trim().slice(0, 2000);
  const category = CATEGORIES.includes(data.category) ? data.category : '其他';
  const grade = GRADES.includes(data.grade) ? data.grade : '银蛋';
  let score = Number.parseInt(data.score, 10);
  if (!Number.isFinite(score)) score = 70;
  score = Math.max(0, Math.min(100, score));
  let claimUrl = String(data.claim_url || '').trim().slice(0, 500) || null;
  if (claimUrl && !/^https?:\/\//i.test(claimUrl)) claimUrl = `https://${claimUrl}`;
  const deadline = /^\d{4}-\d{2}-\d{2}$/.test(String(data.claim_deadline || '')) ? data.claim_deadline : null;
  const validity = String(data.validity_after_claim || '').trim().slice(0, 80) || null;

  if (!vendor) return { error: '请填写服务商名称' };
  if (!title) return { error: '请填写鸡蛋标题' };
  if (description.length < 10) return { error: '介绍太短了，至少 10 个字' };
  if (claimMethod.length < 10) return { error: '领取方法太短了，至少 10 个字' };

  const at = nowISO();
  const { meta } = await d1.queryMeta(
    'INSERT INTO eggs (vendor, title, description, category, grade, score, claim_url, claim_method, source, ' +
      'claim_deadline, validity_after_claim, status, submitted_by, submitted_at, reviewed_by, reviewed_at, ' +
      'review_note, last_checked_at, created_at, updated_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      vendor, title, description, category, grade, score, claimUrl, claimMethod, '用户投稿',
      deadline, validity, 'pending', Number(user.id), at, null, null, null, null, at, at
    ]
  );
  const egg = {
    id: Number(meta.last_row_id),
    vendor, title, description, category, grade, score,
    claim_url: claimUrl,
    claim_method: claimMethod,
    source: '用户投稿',
    claim_deadline: deadline,
    validity_after_claim: validity,
    status: 'pending',
    fail_votes: 0,
    submitted_by: Number(user.id),
    reviewed_by: null,
    review_note: null,
    last_checked_at: null,
    created_at: at,
    updated_at: at
  };

  await d1.query(
    'INSERT INTO reviews (egg_id, action, note, actor_id, actor_name, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [egg.id, 'submit', `@${user.username} 投稿`, Number(user.id), user.username, at]
  );
  await pushEvent('submit', `@${user.username} 投稿了「${vendor} · ${title}」，等待审核`);
  return { egg };
}

async function reviewEgg(admin, eggId, action, note) {
  const rows = await d1.query('SELECT * FROM eggs WHERE id = ? LIMIT 1', [Number(eggId)]);
  if (!rows.length) return { error: '投稿不存在' };
  const egg = toEgg(rows[0]);
  const cleanNote = String(note || '').trim().slice(0, 240) || null;
  const at = nowISO();

  let status;
  let reviewNote;
  let checkedAt;
  if (action === 'approve') {
    status = 'active';
    reviewNote = cleanNote;
    checkedAt = at;
  } else if (action === 'reject') {
    status = 'rejected';
    reviewNote = cleanNote || '未通过审核';
    checkedAt = egg.last_checked_at;
  } else if (action === 'expire') {
    status = 'expired';
    reviewNote = cleanNote || '人工标记失效';
    checkedAt = at;
  } else if (action === 'restore') {
    status = 'active';
    reviewNote = cleanNote;
    checkedAt = at;
  } else {
    return { error: '未知的审核动作' };
  }

  await d1.query(
    'UPDATE eggs SET status = ?, reviewed_by = ?, reviewed_at = ?, review_note = ?, last_checked_at = ?, updated_at = ? WHERE id = ?',
    [status, Number(admin.id), at, reviewNote, checkedAt, at, egg.id]
  );
  await d1.query(
    'INSERT INTO reviews (egg_id, action, note, actor_id, actor_name, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [egg.id, action, cleanNote, Number(admin.id), admin.username, at]
  );
  const map = { approve: '通过', reject: '拒绝', expire: '标记失效', restore: '恢复上架' };
  await pushEvent('review', `管理员${map[action]}了「${egg.vendor} · ${egg.title}」`);

  return {
    egg: {
      ...egg,
      status,
      reviewed_by: Number(admin.id),
      review_note: reviewNote,
      last_checked_at: checkedAt,
      updated_at: at
    }
  };
}

async function pendingEggs() {
  const rows = await d1.query("SELECT * FROM eggs WHERE status = 'pending' ORDER BY id DESC");
  return rows.map(toEgg);
}

async function reportedEggs() {
  const ctx = await context(null);
  return (await d1.query('SELECT * FROM eggs'))
    .map((row) => decorateWith(toEgg(row), null, ctx))
    .filter((e) => e.fail_votes > 0)
    .sort((a, b) => b.fail_votes - a.fail_votes);
}

async function reviewLog(limit = 30) {
  const rows = await d1.query('SELECT * FROM reviews ORDER BY id DESC LIMIT ?', [Number(limit)]);
  if (!rows.length) return [];

  const eggIds = [...new Set(rows.map((row) => row.egg_id).filter((id) => id !== null && id !== undefined))];
  const adminIds = [...new Set(rows.map((row) => row.actor_id).filter((id) => id !== null && id !== undefined))];

  const eggs = new Map();
  if (eggIds.length) {
    const found = await d1.query(`SELECT * FROM eggs WHERE id IN (${placeholders(eggIds.length)})`, eggIds);
    for (const row of found) eggs.set(Number(row.id), toEgg(row));
  }
  const admins = new Map();
  if (adminIds.length) {
    const found = await d1.query(`SELECT * FROM users WHERE id IN (${placeholders(adminIds.length)})`, adminIds);
    for (const row of found) {
      const user = toUser(row);
      admins.set(user.id, { id: user.id, username: user.username, role: user.role, created_at: user.created_at });
    }
  }

  return rows.map((row) => ({
    id: Number(row.id),
    egg_id: toNumberOrNull(row.egg_id),
    admin_id: toNumberOrNull(row.actor_id),
    action: row.action,
    note: row.note === undefined ? null : row.note,
    created_at: row.created_at,
    egg: row.egg_id === null || row.egg_id === undefined ? null : eggs.get(Number(row.egg_id)) || null,
    admin: row.actor_id === null || row.actor_id === undefined ? null : admins.get(Number(row.actor_id)) || null
  }));
}

async function activities(limit = 12) {
  const rows = await d1.query('SELECT * FROM events ORDER BY id DESC LIMIT ?', [Number(limit)]);
  return rows.map((row) => ({ at: row.created_at, type: row.type, text: row.text }));
}

module.exports = {
  ping,
  init,
  getSecret,
  todayISO,
  daysUntil,
  CATEGORIES,
  GRADES,
  findUserByUsername,
  findUserById,
  createUser,
  ensureAdmin,
  getEgg,
  listEggs,
  categoryFacets,
  stats,
  setEggState,
  userStates,
  reportFail,
  withdrawReport,
  hasReported,
  submitEgg,
  reviewEgg,
  pendingEggs,
  reportedEggs,
  reviewLog,
  activities,
  failReasons,
  userById,
  decorate
};
