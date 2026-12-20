'use strict';

const esc = (value) =>
  String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const GRADE_CLASS = { 金蛋: 'gold', 银蛋: 'silver', 铜蛋: 'bronze' };

function fmtDate(value) {
  if (!value) return '长期';
  return String(value).slice(0, 10);
}

function deadlineLabel(egg) {
  if (!egg.claim_deadline) return { text: '长期有效', tone: 'calm' };
  const left = egg.days_left;
  if (left === null || left === undefined) return { text: fmtDate(egg.claim_deadline), tone: 'calm' };
  if (left < 0) return { text: '已截止', tone: 'dead' };
  if (left === 0) return { text: '今天截止', tone: 'hot' };
  if (left <= 3) return { text: `剩 ${left} 天`, tone: 'hot' };
  if (left <= 7) return { text: `剩 ${left} 天`, tone: 'warm' };
  return { text: `剩 ${left} 天`, tone: 'calm' };
}

function deadlineChip(egg) {
  const info = deadlineLabel(egg);
  return `<span class="chip chip-deadline tone-${info.tone}" data-deadline="${
    egg.claim_deadline ? esc(fmtDate(egg.claim_deadline)) : ''
  }">${esc(info.text)}</span>`;
}

function statusChip(egg) {
  const map = {
    active: ['在线', 'on'],
    review: ['复核中', 'warn'],
    expired: ['已失效', 'dead'],
    pending: ['待审核', 'warn'],
    rejected: ['已拒绝', 'dead']
  };
  const [text, tone] = map[egg.status] || ['未知', 'calm'];
  return `<span class="chip chip-status ${tone}">${esc(text)}</span>`;
}

function statusText(egg) {
  const map = { active: '在线', review: '复核中', expired: '已失效', pending: '待审核', rejected: '已拒绝' };
  return map[egg.status] || '未知';
}

const CATEGORY_ICON = {
  API额度: '◈',
  服务器: '▤',
  GPU: '◍',
  工具: '⚒',
  托管: '☁',
  代码: '⌘',
  其他: '◇'
};

function eggCard(egg, viewer) {
  const gradeClass = GRADE_CLASS[egg.grade] || 'silver';
  const desc = egg.description.length > 74 ? `${egg.description.slice(0, 74)}…` : egg.description;
  return `
  <article class="egg-card grade-${gradeClass}${egg.status === 'expired' ? ' is-dead' : ''}" data-egg-id="${egg.id}">
    <div class="card-top">
      <span class="grade-pill">${esc(egg.grade)}</span>
      <span class="cat-pill">${CATEGORY_ICON[egg.category] || '◇'} ${esc(egg.category)}</span>
      ${statusChip(egg)}
      ${deadlineChip(egg)}
    </div>
    <h3 class="card-title"><a href="/egg/${egg.id}">${esc(egg.vendor)}</a></h3>
    <p class="card-sub">${esc(egg.title)}</p>
    <p class="card-desc">${esc(desc)}</p>
    <div class="score-row">
      <span class="score-label">含金量</span>
      <span class="meter"><i style="width:${Math.max(0, Math.min(100, egg.score))}%"></i></span>
      <b class="score-num">${egg.score}</b>
    </div>
    <div class="card-foot">
      <span class="risk${egg.fail_votes ? ' has' : ''}" title="失效报告票数">⚑ ${egg.fail_votes}</span>
      <div class="quick-actions">
        ${viewer
          ? `<form class="js-state" action="/eggs/${egg.id}/state" method="post">
               <button type="submit" name="state" value="claimed" class="mini ${egg.my_state === 'claimed' ? 'is-on' : ''}">已领</button>
               <button type="submit" name="state" value="want" class="mini ${egg.my_state === 'want' ? 'is-on' : ''}">待领</button>
             </form>`
          : `<a class="mini mini-link" href="/login?next=/egg/${egg.id}">登录后记录</a>`}
        <a class="mini ghost" href="/egg/${egg.id}">详情</a>
      </div>
    </div>
  </article>`;
}

function ticker(items) {
  if (!items.length) return '';
  const row = items
    .map((e) => `<span class="tick"><i></i>${esc(e.text)}</span>`)
    .join('<span class="tick-sep">///</span>');
  return `<div class="ticker" aria-hidden="true"><div class="ticker-track">${row}<span class="tick-sep">///</span>${row}</div></div>`;
}

function flashBanner(query) {
  const blocks = [];
  if (query.ok) blocks.push(`<div class="flash ok" role="status"><span>✓</span>${esc(query.ok)}</div>`);
  if (query.err) blocks.push(`<div class="flash err" role="alert"><span>!</span>${esc(query.err)}</div>`);
  return blocks.join('');
}

function layout({ title, body, user, active = '', flash = '', bodyClass = '' }) {
  const navLink = (href, label, key) =>
    `<a href="${href}" class="nav-link${active === key ? ' is-active' : ''}">${label}</a>`;
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="赛博鸡蛋 · 免费额度情报社区：每天一颗免费算力蛋，AI 额度、云服务器、GPU 算力全网巡检。">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0' stop-color='%233de8ff'/%3E%3Cstop offset='1' stop-color='%23ff3f9f'/%3E%3C/linearGradient%3E%3C/defs%3E%3Cellipse cx='16' cy='17' rx='9' ry='12' fill='url(%23g)'/%3E%3C/svg%3E">
<link rel="stylesheet" href="/assets/app.css">
<noscript><style>.egg-card{opacity:1!important;transform:none!important}</style></noscript>
</head>
<body class="${esc(bodyClass)}">
<div class="bg-grid" aria-hidden="true"></div>
<div class="bg-aurora" aria-hidden="true"></div>
<div class="bg-scan" aria-hidden="true"></div>

<header class="topbar">
  <div class="topbar-inner">
    <a class="brand" href="/">
      <span class="brand-orb" aria-hidden="true"></span>
      <span class="brand-text">CYBER<b>EGG</b></span>
      <span class="brand-caret" aria-hidden="true"></span>
    </a>
    <nav class="nav">
      ${navLink('/', '蛋库', 'home')}
      ${navLink('/me', '我的蛋', 'me')}
      ${navLink('/submit', '投稿', 'submit')}
      ${user && user.role === 'admin' ? navLink('/admin', '控制台', 'admin') : ''}
    </nav>
    <div class="nav-right">
      ${user
        ? `<span class="user-chip${user.role === 'admin' ? ' is-admin' : ''}"><i></i>@${esc(user.username)}</span>
           <form action="/logout" method="post"><button type="submit" class="btn-ghost btn-sm">退出</button></form>`
        : `<a class="btn-ghost btn-sm" href="/login">登录</a>
           <a class="btn btn-sm" href="/register">注册</a>`}
    </div>
  </div>
</header>

<main class="shell">
  ${flashBanner(flash)}
  ${body}
</main>

<footer class="footer">
  <div class="footer-inner">
    <div class="footer-brand">
      <span class="brand-orb small" aria-hidden="true"></span>
      <span>CYBER<b>EGG</b> 赛博鸡蛋</span>
    </div>
    <p>免费额度情报由社区共同巡检 · 领取前请自行核实官方条款 · 数据每日人工复核</p>
    <div class="footer-links">
      <a href="/">蛋库</a><a href="/submit">投稿</a><a href="/me">我的记录</a>
    </div>
  </div>
</footer>

<script src="/assets/app.js" defer></script>
</body>
</html>`;
}

module.exports = {
  esc,
  layout,
  eggCard,
  ticker,
  deadlineChip,
  deadlineLabel,
  statusChip,
  statusText,
  fmtDate,
  flashBanner,
  GRADE_CLASS,
  CATEGORY_ICON
};
