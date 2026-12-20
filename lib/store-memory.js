'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { EGGS } = require('./seed');
const { hashPassword } = require('./auth');

const DATA_DIR = path.join(process.env.TMPDIR || '/tmp', 'cyber-egg-data');
const DATA_FILE = path.join(DATA_DIR, 'data.json');
const SECRET_FILE = path.join(DATA_DIR, 'secret.key');

const CATEGORIES = ['API额度', '服务器', 'GPU', '工具', '托管', '代码', '其他'];
const GRADES = ['金蛋', '银蛋', '铜蛋'];

let state = null;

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

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function save() {
  ensureDir(DATA_DIR);
  const tmp = `${DATA_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state));
  fs.renameSync(tmp, DATA_FILE);
}

function pushEventTo(target, type, text) {
  target.events.unshift({ at: nowISO(), type, text });
  if (target.events.length > 60) target.events.length = 60;
}

function pushEvent(type, text) {
  pushEventTo(state, type, text);
}

/* ---------------- 初始化与种子 ---------------- */

function freshState() {
  const s = {
    version: 1,
    next: { user: 1, egg: 1, log: 1 },
    users: [],
    eggs: [],
    user_eggs: {},
    fail_votes: {},
    review_log: [],
    events: []
  };
  for (const item of EGGS) {
    s.eggs.push({
      id: s.next.egg++,
      vendor: item.vendor,
      title: item.title,
      description: item.description,
      category: item.category,
      grade: item.grade,
      score: item.score,
      claim_url: item.claim_url || null,
      claim_method: item.claim_method || '',
      source: item.source || null,
      claim_deadline: item.claim_deadline || null,
      validity_after_claim: item.validity_after_claim || null,
      status: item.status || 'active',
      fail_votes: 0,
      submitted_by: null,
      reviewed_by: null,
      review_note: null,
      last_checked_at: nowISO(),
      created_at: nowISO(),
      updated_at: nowISO()
    });
  }

  // 不预置任何账号：管理员由部署时的环境变量（CE_ADMIN_USER / CE_ADMIN_PASSWORD）创建，
  // 普通用户必须自行注册。避免可猜测的默认口令与演示账号。
  s.review_log.push({
    id: s.next.log++,
    egg_id: null,
    admin_id: null,
    action: 'init',
    note: `初始化蛋库，导入 ${s.eggs.length} 颗鸡蛋`,
    created_at: nowISO()
  });
  pushEventTo(s, 'system', `蛋库初始化完成，共 ${s.eggs.length} 颗鸡蛋入库`);
  return s;
}

function init() {
  ensureDir(DATA_DIR);
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.eggs) || !Array.isArray(parsed.users)) throw new Error('bad data');
    state = parsed;
  } catch {
    state = freshState();
    save();
  }
  return state;
}

function getSecret() {
  const fromEnv = String(process.env.CE_SESSION_SECRET || '').trim();
  if (fromEnv.length >= 32) return fromEnv;
  ensureDir(DATA_DIR);
  try {
    const key = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (key.length >= 32) return key;
  } catch { /* 首次启动 */ }
  const key = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, key);
  return key;
}

/* ---------------- 用户 ---------------- */

function findUserByUsername(username) {
  const name = String(username || '').trim();
  return state.users.find((u) => u.username.toLowerCase() === name.toLowerCase()) || null;
}

function findUserById(id) {
  return state.users.find((u) => u.id === Number(id)) || null;
}

function createUser(username, password) {
  const name = String(username || '').trim();
  if (!/^[A-Za-z0-9_\u4e00-\u9fa5-]{3,20}$/.test(name)) {
    return { error: '用户名需 3-20 位，仅限中英文、数字、下划线与短横线' };
  }
  if (String(password || '').length < 8) return { error: '密码至少 8 位' };
  if (findUserByUsername(name)) return { error: '这个用户名已经被人抢先注册了' };
  const user = {
    id: state.next.user++,
    username: name,
    password_hash: hashPassword(password),
    role: 'user',
    created_at: nowISO()
  };
  state.users.push(user);
  pushEvent('join', `新成员 @${name} 接入赛博蛋网`);
  save();
  return { user };
}

/**
 * 管理员账号只来自部署时注入的环境变量，不在代码或数据文件中留有默认口令。
 * CE_ADMIN_USER 默认 admin；CE_ADMIN_PASSWORD 必须由部署方提供且不少于 16 位。
 */
function ensureAdmin() {
  const username = String(process.env.CE_ADMIN_USER || 'admin').trim();
  const password = String(process.env.CE_ADMIN_PASSWORD || '');
  if (!password) return { status: 'disabled', reason: 'CE_ADMIN_PASSWORD 未注入，管理员登录关闭' };
  if (password.length < 16) return { status: 'rejected', reason: 'CE_ADMIN_PASSWORD 少于 16 位，管理员登录关闭' };

  const existing = findUserByUsername(username);
  if (existing && existing.role !== 'admin') {
    return { status: 'rejected', reason: `同名普通用户 @${username} 已存在，拒绝提权` };
  }
  if (existing) {
    existing.password_hash = hashPassword(password);
    save();
    return { status: 'updated', username };
  }
  const user = {
    id: state.next.user++,
    username,
    password_hash: hashPassword(password),
    role: 'admin',
    created_at: nowISO()
  };
  state.users.push(user);
  state.review_log.push({
    id: state.next.log++,
    egg_id: null,
    admin_id: user.id,
    action: 'admin_bootstrap',
    note: '管理员账号由部署环境变量创建',
    created_at: nowISO()
  });
  save();
  return { status: 'created', username };
}

/* ---------------- 鸡蛋读取与装饰 ---------------- */

function voteCount(eggId) {
  let n = 0;
  for (const key of Object.keys(state.fail_votes)) {
    if (key.endsWith(`:${eggId}`)) n += 1;
  }
  return n;
}

function decorate(egg, viewer) {
  const uid = viewer ? viewer.id : null;
  const own = uid ? state.user_eggs[`${uid}:${egg.id}`] : null;
  const voted = uid ? Boolean(state.fail_votes[`${uid}:${egg.id}`]) : false;
  const left = daysUntil(egg.claim_deadline);
  return {
    ...egg,
    fail_votes: voteCount(egg.id),
    my_state: own ? own.state : null,
    my_report: voted,
    days_left: left,
    expiring_soon: left !== null && left >= 0 && left <= 7,
    overdue: left !== null && left < 0
  };
}

function getEgg(id, viewer) {
  const egg = state.eggs.find((e) => e.id === Number(id));
  return egg ? decorate(egg, viewer) : null;
}

function listEggs(options = {}) {
  const { q = '', cat = '', grade = '', status = 'active', sort = 'score', viewer = null, mine = '' } = options;
  const keyword = String(q).trim().toLowerCase();
  let rows = state.eggs.map((e) => decorate(e, viewer));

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

function categoryFacets(viewer) {
  const rows = listEggs({ status: 'all', viewer });
  const map = new Map();
  for (const egg of rows) map.set(egg.category, (map.get(egg.category) || 0) + 1);
  return [...map.entries()].map(([name, count]) => ({ name, count }));
}

function stats(viewer) {
  const all = state.eggs.map((e) => decorate(e, viewer));
  const active = all.filter((e) => e.status === 'active');
  const claimedEntries = Object.entries(state.user_eggs).filter(([, v]) => v.state === 'claimed');
  return {
    total: active.length,
    gold: active.filter((e) => e.grade === '金蛋').length,
    expiring: active.filter((e) => e.expiring_soon).length,
    claims: claimedEntries.length,
    reports: Object.keys(state.fail_votes).length,
    members: state.users.length,
    pending: all.filter((e) => e.status === 'pending').length
  };
}

/* ---------------- 个人领取状态 ---------------- */

function setEggState(userId, eggId, next) {
  const egg = state.eggs.find((e) => e.id === Number(eggId));
  if (!egg) return { error: '这颗蛋已经被回收了' };
  const key = `${userId}:${egg.id}`;
  const prev = state.user_eggs[key]?.state || null;
  if (next === 'claimed' || next === 'want') {
    state.user_eggs[key] = { state: next, updated_at: nowISO() };
  } else {
    delete state.user_eggs[key];
  }
  if (prev !== next) {
    const label = next === 'claimed' ? '已领取' : next === 'want' ? '加入待领' : '移出清单';
    const who = findUserById(userId);
    pushEvent('state', `@${who ? who.username : '匿名'} 将「${egg.vendor}」${label}`);
  }
  save();
  return { state: next ?? null };
}

function userStates(userId) {
  const out = {};
  for (const [key, value] of Object.entries(state.user_eggs)) {
    if (key.startsWith(`${userId}:`)) out[key.split(':')[1]] = value.state;
  }
  return out;
}

/* ---------------- 失效报告 ---------------- */

function reportFail(userId, eggId, reason) {
  const egg = state.eggs.find((e) => e.id === Number(eggId));
  if (!egg) return { error: '这颗蛋已经被回收了' };
  const key = `${userId}:${egg.id}`;
  const text = String(reason || '').trim().slice(0, 200);
  state.fail_votes[key] = { reason: text || '未填写原因', created_at: nowISO() };
  egg.updated_at = nowISO();
  const count = voteCount(egg.id);
  const who = findUserById(userId);
  pushEvent('report', `@${who ? who.username : '匿名'} 报告「${egg.vendor}」可能失效（${count} 票）`);
  if (count >= 3 && egg.status === 'active') {
    egg.status = 'review';
    pushEvent('review', `「${egg.vendor}」累计 3 票失效报告，已进入人工复核`);
  }
  save();
  return { count, status: egg.status };
}

function withdrawReport(userId, eggId) {
  const egg = state.eggs.find((e) => e.id === Number(eggId));
  if (!egg) return { error: '这颗蛋已经被回收了' };
  delete state.fail_votes[`${userId}:${egg.id}`];
  const count = voteCount(egg.id);
  if (count < 3 && egg.status === 'review') egg.status = 'active';
  save();
  return { count, status: egg.status };
}

function hasReported(userId, eggId) {
  return Boolean(state.fail_votes[`${userId}:${eggId}`]);
}

/* ---------------- 投稿与审核 ---------------- */

function submitEgg(user, data) {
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

  const egg = {
    id: state.next.egg++,
    vendor, title, description,
    category, grade, score,
    claim_url: claimUrl,
    claim_method: claimMethod,
    source: '用户投稿',
    claim_deadline: deadline,
    validity_after_claim: validity,
    status: 'pending',
    fail_votes: 0,
    submitted_by: user.id,
    reviewed_by: null,
    review_note: null,
    last_checked_at: null,
    created_at: nowISO(),
    updated_at: nowISO()
  };
  state.eggs.push(egg);
  state.review_log.push({
    id: state.next.log++,
    egg_id: egg.id,
    admin_id: null,
    action: 'submit',
    note: `@${user.username} 投稿`,
    created_at: nowISO()
  });
  pushEvent('submit', `@${user.username} 投稿了「${vendor} · ${title}」，等待审核`);
  save();
  return { egg };
}

function reviewEgg(admin, eggId, action, note) {
  const egg = state.eggs.find((e) => e.id === Number(eggId));
  if (!egg) return { error: '投稿不存在' };
  const cleanNote = String(note || '').trim().slice(0, 240) || null;
  if (action === 'approve') {
    egg.status = 'active';
    egg.reviewed_by = admin.id;
    egg.review_note = cleanNote;
    egg.last_checked_at = nowISO();
  } else if (action === 'reject') {
    egg.status = 'rejected';
    egg.reviewed_by = admin.id;
    egg.review_note = cleanNote || '未通过审核';
  } else if (action === 'expire') {
    egg.status = 'expired';
    egg.reviewed_by = admin.id;
    egg.review_note = cleanNote || '人工标记失效';
    egg.last_checked_at = nowISO();
  } else if (action === 'restore') {
    egg.status = 'active';
    egg.reviewed_by = admin.id;
    egg.review_note = cleanNote;
    egg.last_checked_at = nowISO();
  } else {
    return { error: '未知的审核动作' };
  }
  egg.updated_at = nowISO();
  state.review_log.push({
    id: state.next.log++,
    egg_id: egg.id,
    admin_id: admin.id,
    action,
    note: cleanNote,
    created_at: nowISO()
  });
  const map = { approve: '通过', reject: '拒绝', expire: '标记失效', restore: '恢复上架' };
  pushEvent('review', `管理员${map[action]}了「${egg.vendor} · ${egg.title}」`);
  save();
  return { egg };
}

function pendingEggs() {
  return state.eggs.filter((e) => e.status === 'pending').sort((a, b) => b.id - a.id);
}

function reportedEggs() {
  return state.eggs
    .map((e) => decorate(e, null))
    .filter((e) => e.fail_votes > 0)
    .sort((a, b) => b.fail_votes - a.fail_votes);
}

function reviewLog(limit = 30) {
  return state.review_log
    .slice()
    .reverse()
    .slice(0, limit)
    .map((row) => {
      const egg = row.egg_id ? state.eggs.find((e) => e.id === row.egg_id) : null;
      const admin = row.admin_id ? findUserById(row.admin_id) : null;
      return { ...row, egg, admin };
    });
}

function activities(limit = 12) {
  return state.events.slice(0, limit);
}

function failReasons(eggId) {
  const out = [];
  for (const [key, value] of Object.entries(state.fail_votes)) {
    if (key.endsWith(`:${eggId}`)) out.push(value);
  }
  return out.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

function userById(id) {
  return findUserById(id);
}

module.exports = {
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
