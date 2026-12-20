'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const store = require('./lib/store');
const auth = require('./lib/auth');
const pages = require('./lib/pages');
const limiter = require('./lib/ratelimit');

const PORT = Number(process.env.PORT || 8000);
const HOST = '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY = 256 * 1024;

const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2'
};

/* ---------------- 工具 ---------------- */

function securityHeaders(extra = {}) {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; base-uri 'none'; form-action 'self'",
    ...extra
  };
}

function sendHtml(res, status, html, extraHeaders = {}) {
  res.writeHead(status, securityHeaders({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  }));
  res.end(html);
}

function sendJson(res, status, payload) {
  res.writeHead(status, securityHeaders({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  }));
  res.end(JSON.stringify(payload));
}

function redirect(res, location, cookie) {
  const headers = { Location: location, 'Cache-Control': 'no-store' };
  if (cookie) headers['Set-Cookie'] = cookie;
  res.writeHead(302, securityHeaders(headers));
  res.end();
}

function notFound(res, user) {
  sendHtml(res, 404, pages.errorPage({ user, code: '404', message: '这颗蛋不在这片赛博荒野上，可能已经被回收了。' }));
}

function forbidden(res, user, message = '你没有访问这里的权限。') {
  sendHtml(res, 403, pages.errorPage({ user, code: '403', message }));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const type = String(req.headers['content-type'] || '');
      if (type.includes('application/json')) {
        try {
          resolve(raw ? JSON.parse(raw) : {});
        } catch {
          resolve({});
        }
        return;
      }
      const params = {};
      for (const [key, value] of new URLSearchParams(raw)) params[key] = value;
      resolve(params);
    });
    req.on('error', reject);
  });
}

async function currentUser(req) {
  const cookies = auth.parseCookies(req.headers.cookie);
  const data = auth.readToken(cookies[auth.COOKIE_NAME]);
  if (!data) return null;
  return store.findUserById(data.u);
}

function isSecure(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  return proto === 'https';
}

function safeNext(value, fallback = '/') {
  const target = String(value || '');
  if (!target.startsWith('/') || target.startsWith('//')) return fallback;
  return target;
}

function backTo(req, fallback = '/') {
  try {
    const ref = new URL(String(req.headers.referer || ''));
    if (ref.pathname.startsWith('/')) return `${ref.pathname}${ref.search}`;
  } catch { /* ignore */ }
  return fallback;
}

function withFlash(target, key, message) {
  const url = new URL(target, 'http://local');
  url.searchParams.set(key, message);
  return `${url.pathname}${url.search}`;
}

function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket.remoteAddress || 'unknown';
}

function tooMany(res, retryAfter, user, asJson) {
  if (asJson) return sendJson(res, 429, { ok: false, error: '操作太频繁，请稍后再试' });
  res.writeHead(429, securityHeaders({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Retry-After': String(retryAfter)
  }));
  res.end(pages.errorPage({ user, code: '429', message: `操作太频繁，请在 ${retryAfter} 秒后重试。` }));
}

function serveStatic(req, res, pathname) {
  const root = path.resolve(PUBLIC_DIR);
  const filePath = path.resolve(root, `.${pathname}`);
  if (!filePath.startsWith(root + path.sep)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('not found');
      return;
    }
    res.writeHead(200, securityHeaders({
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'public, max-age=600'
    }));
    res.end(data);
  });
}

/* ---------------- 页面数据 ---------------- */

function homeQuery(url, user) {
  const query = {
    q: (url.searchParams.get('q') || '').slice(0, 60),
    cat: url.searchParams.get('cat') || '',
    grade: url.searchParams.get('grade') || '',
    status: url.searchParams.get('status') || 'active',
    sort: url.searchParams.get('sort') || 'score',
    mine: user ? url.searchParams.get('mine') || '' : ''
  };
  if (query.mine && !['claimed', 'want'].includes(query.mine)) query.mine = '';
  return query;
}

async function renderHome(req, res, url, user) {
  const query = homeQuery(url, user);
  const eggs = await store.listEggs({ ...query, viewer: user });
  sendHtml(res, 200, pages.homePage({
    user,
    eggs,
    facets: await store.categoryFacets(user),
    stats: await store.stats(user),
    activities: await store.activities(10),
    query,
    mine: query.mine
  }));
}

async function renderEgg(req, res, id, user) {
  const egg = await store.getEgg(id, user);
  if (!egg) return notFound(res, user);
  const related = (await store.listEggs({ status: 'active', cat: egg.category, viewer: user }))
    .filter((e) => e.id !== egg.id)
    .slice(0, 3);
  sendHtml(res, 200, pages.eggPage({
    user,
    egg: { ...egg, reasons: await store.failReasons(egg.id) },
    related,
    adminMode: Boolean(user && user.role === 'admin')
  }));
}

/* ---------------- 路由 ---------------- */

async function handle(req, res) {
  const url = new URL(req.url, 'http://local');
  const pathname = decodeURIComponent(url.pathname);
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  const user = await currentUser(req);

  if (method === 'GET' && pathname.startsWith('/assets/')) return serveStatic(req, res, pathname);
  if (method === 'GET' && pathname === '/favicon.ico') {
    res.writeHead(204).end();
    return;
  }

  if (method === 'GET') {
    if (pathname === '/') return renderHome(req, res, url, user);
    if (pathname === '/healthz') return sendJson(res, 200, { ok: true, ts: Date.now() });

    const eggMatch = pathname.match(/^\/egg\/(\d+)$/);
    if (eggMatch) return renderEgg(req, res, Number(eggMatch[1]), user);

    if (pathname === '/login') {
      return sendHtml(res, 200, pages.authPage({
        user,
        mode: 'login',
        next: safeNext(url.searchParams.get('next') || '/'),
        hint: url.searchParams.get('expired') ? '登录状态已过期，请重新登录。' : ''
      }));
    }
    if (pathname === '/register') {
      return sendHtml(res, 200, pages.authPage({ user, mode: 'register', next: safeNext(url.searchParams.get('next') || '/') }));
    }
    if (pathname === '/me') {
      if (!user) return redirect(res, '/login?next=/me');
      const all = await store.listEggs({ status: 'all', viewer: user });
      return sendHtml(res, 200, pages.mePage({
        user,
        claimed: all.filter((e) => e.my_state === 'claimed'),
        want: all.filter((e) => e.my_state === 'want'),
        reportCount: all.filter((e) => e.my_report).length
      }));
    }
    if (pathname === '/submit') {
      if (!user) return redirect(res, '/login?next=/submit');
      return sendHtml(res, 200, pages.submitPage({ user }));
    }
    if (pathname === '/admin') {
      if (!user) return redirect(res, '/login?next=/admin');
      if (user.role !== 'admin') return forbidden(res, user, '控制台仅管理员可见。');
      return sendHtml(res, 200, pages.adminPage({
        user,
        pending: await store.pendingEggs(),
        reported: await store.reportedEggs(),
        logs: await store.reviewLog(20),
        stats: await store.stats(user)
      }));
    }
    if (pathname === '/logout') return redirect(res, '/');
    return notFound(res, user);
  }

  if (method === 'POST') {
    let body = {};
    try {
      body = await readBody(req);
    } catch {
      return sendJson(res, 413, { ok: false, error: '提交内容过大' });
    }

    const ip = clientIp(req);
    const flood = limiter.hit(`post:ip:${ip}`, 120, 60 * 1000);
    if (!flood.ok) return tooMany(res, flood.retryAfter, user, pathname.startsWith('/api/'));

    if (pathname === '/register') {
      const gate = limiter.hit(`reg:ip:${ip}`, 20, 60 * 60 * 1000);
      if (!gate.ok) return tooMany(res, gate.retryAfter, user, false);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      if (password !== String(body.password2 || '')) {
        return sendHtml(res, 400, pages.authPage({ user, mode: 'register', error: '两次输入的密码不一致' }));
      }
      const result = await store.createUser(username, password);
      if (result.error) {
        return sendHtml(res, 400, pages.authPage({ user, mode: 'register', error: result.error }));
      }
      const token = auth.issueToken(result.user.id);
      return redirect(res, withFlash(safeNext(body.next, '/me'), 'ok', `账号已创建，欢迎加入 @${result.user.username}`), auth.sessionCookie(token, isSecure(req)));
    }

    if (pathname === '/login') {
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const byIp = limiter.hit(`login:ip:${ip}`, 30, 10 * 60 * 1000);
      const byUser = limiter.hit(`login:u:${username.toLowerCase().slice(0, 40)}`, 5, 10 * 60 * 1000);
      if (!byIp.ok || !byUser.ok) {
        return tooMany(res, Math.max(byIp.retryAfter || 1, byUser.retryAfter || 1), user, false);
      }
      const account = await store.findUserByUsername(username);
      if (!account || !auth.verifyPassword(password, account.password_hash)) {
        return sendHtml(res, 401, pages.authPage({ user, mode: 'login', error: '用户名或密码不对，再试一次。', next: safeNext(body.next) }));
      }
      const token = auth.issueToken(account.id);
      return redirect(res, withFlash(safeNext(body.next, '/me'), 'ok', `欢迎回来，@${account.username}`), auth.sessionCookie(token, isSecure(req)));
    }

    if (pathname === '/logout') {
      return redirect(res, '/', auth.clearCookie());
    }

    if (pathname === '/submit') {
      if (!user) return redirect(res, '/login?next=/submit');
      const gate = limiter.hit(`submit:u:${user.id}`, 10, 60 * 60 * 1000);
      if (!gate.ok) return tooMany(res, gate.retryAfter, user, false);
      const result = await store.submitEgg(user, body);
      if (result.error) {
        return sendHtml(res, 400, pages.submitPage({ user, form: body, error: result.error }));
      }
      return redirect(res, withFlash('/submit', 'ok', '投稿已进入审核队列，通过后会出现在蛋库。'));
    }

    const apiState = pathname.match(/^\/api\/eggs\/(\d+)\/state$/);
    if (apiState) {
      if (!user) return sendJson(res, 401, { ok: false, error: '请先登录' });
      const result = await store.setEggState(user.id, Number(apiState[1]), body.state);
      if (result.error) return sendJson(res, 404, { ok: false, error: result.error });
      return sendJson(res, 200, { ok: true, state: result.state });
    }

    const apiReport = pathname.match(/^\/api\/eggs\/(\d+)\/report$/);
    if (apiReport) {
      if (!user) return sendJson(res, 401, { ok: false, error: '请先登录' });
      const result = await store.reportFail(user.id, Number(apiReport[1]), body.reason);
      if (result.error) return sendJson(res, 404, { ok: false, error: result.error });
      return sendJson(res, 200, { ok: true, count: result.count, status: result.status });
    }

    const stateMatch = pathname.match(/^\/eggs\/(\d+)\/state$/);
    if (stateMatch) {
      if (!user) return redirect(res, '/login?next=/');
      await store.setEggState(user.id, Number(stateMatch[1]), body.state);
      const target = body.state === 'claimed' ? '已记入「已领取」' : body.state === 'want' ? '已加入待领清单' : '记录已清除';
      return redirect(res, withFlash(backTo(req, `/egg/${stateMatch[1]}`), 'ok', target));
    }

    const reportMatch = pathname.match(/^\/eggs\/(\d+)\/report$/);
    if (reportMatch) {
      if (!user) return redirect(res, '/login?next=/');
      const result = await store.reportFail(user.id, Number(reportMatch[1]), body.reason);
      if (result.error) return redirect(res, withFlash(backTo(req, `/egg/${reportMatch[1]}`), 'err', result.error));
      const msg = result.status === 'review'
        ? `报告已提交，累计 ${result.count} 票，该蛋已进入人工复核`
        : `报告已提交，当前 ${result.count} 票`;
      return redirect(res, withFlash(backTo(req, `/egg/${reportMatch[1]}`), 'ok', msg));
    }

    const withdrawMatch = pathname.match(/^\/eggs\/(\d+)\/report\/withdraw$/);
    if (withdrawMatch) {
      if (!user) return redirect(res, '/login?next=/');
      await store.withdrawReport(user.id, Number(withdrawMatch[1]));
      return redirect(res, withFlash(backTo(req, `/egg/${withdrawMatch[1]}`), 'ok', '已撤销你的失效报告'));
    }

    const adminMatch = pathname.match(/^\/admin\/eggs\/(\d+)\/(approve|reject|expire|restore)$/);
    if (adminMatch) {
      if (!user) return redirect(res, '/login?next=/admin');
      if (user.role !== 'admin') return forbidden(res, user, '控制台仅管理员可见。');
      const result = await store.reviewEgg(user, Number(adminMatch[1]), adminMatch[2], body.note);
      if (result.error) return redirect(res, withFlash('/admin', 'err', result.error));
      const labels = { approve: '已通过并上架', reject: '已拒绝该投稿', expire: '已标记为失效', restore: '已恢复上架' };
      return redirect(res, withFlash(safeNext(body.back, '/admin'), 'ok', labels[adminMatch[2]]));
    }

    return notFound(res, user);
  }

  res.writeHead(405, securityHeaders({ Allow: 'GET, POST' })).end('method not allowed');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    console.error('[cyber-egg] request failed', err);
    if (!res.headersSent) {
      sendHtml(res, 500, pages.errorPage({ user: null, code: '500', message: '系统打了个嗝，稍后再试一次。' }));
    } else {
      res.end();
    }
  });
});

async function bootstrap() {
  await store.init();
  auth.init(await store.getSecret());

  const adminStatus = await store.ensureAdmin();
  console.log(`[cyber-egg] datastore=${store.mode()}`);
  if (adminStatus.status === 'created' || adminStatus.status === 'updated') {
    console.log(`[cyber-egg] admin ready user=${adminStatus.username} action=${adminStatus.status} source=deploy-env`);
  } else {
    console.warn(`[cyber-egg] admin login disabled: ${adminStatus.reason}`);
  }

  server.listen(PORT, HOST, () => {
    console.log(`[cyber-egg] listening on http://${HOST}:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('[cyber-egg] startup failed', err);
  process.exit(1);
});

process.on('uncaughtException', (err) => {
  console.error('[cyber-egg] uncaught', err);
});
process.on('unhandledRejection', (err) => {
  console.error('[cyber-egg] unhandled rejection', err);
});

module.exports = server;
