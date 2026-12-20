'use strict';

const {
  esc, layout, eggCard, ticker, deadlineChip, statusChip, statusText, fmtDate, GRADE_CLASS, CATEGORY_ICON
} = require('./ui');

/* ---------------- 通用小工具 ---------------- */

function buildLink(query, patch) {
  const merged = { ...query, ...patch };
  const params = new URLSearchParams();
  for (const key of ['q', 'cat', 'grade', 'status', 'sort', 'mine']) {
    const value = merged[key];
    if (value !== undefined && value !== null && value !== '' && value !== 'all-default') params.set(key, value);
  }
  const qs = params.toString();
  return `/${qs ? `?${qs}` : ''}`;
}

function parseClaim(method) {
  const text = String(method || '').trim();
  if (!text) return { steps: [], gate: '' };
  let gate = '';
  let body = text;
  const idx = text.search(/门槛[:：]/);
  if (idx > -1) {
    body = text.slice(0, idx).replace(/[。；;\s]+$/, '');
    gate = text.slice(idx).replace(/^门槛[:：]\s*/, '').replace(/[。\s]+$/, '');
  }
  const steps = body
    .split(/→|->/)
    .map((part) => part.trim().replace(/^[。；;\s]+/, '').replace(/[。；;\s]+$/, ''))
    .filter(Boolean);
  return { steps, gate };
}

function statePanel(egg, user) {
  if (!user) {
    return `<div class="panel-cta">
      <p>登录后可以标记「已领 / 待领」，并让系统记住你的进度。</p>
      <a class="btn" href="/login?next=/egg/${egg.id}">登录 / 注册</a>
    </div>`;
  }
  const current = egg.my_state;
  return `<form class="js-state state-form" action="/eggs/${egg.id}/state" method="post">
    <button type="submit" name="state" value="claimed" class="state-btn${current === 'claimed' ? ' is-on' : ''}">
      <span class="ico">✓</span><b>我已领取</b><small>记录到我的蛋</small>
    </button>
    <button type="submit" name="state" value="want" class="state-btn${current === 'want' ? ' is-on' : ''}">
      <span class="ico">☆</span><b>待领清单</b><small>稍后再来捡</small>
    </button>
    ${current ? '<button type="submit" name="state" value="none" class="state-clear">清除我的记录</button>' : ''}
  </form>`;
}

function reportPanel(egg, user) {
  if (!user) {
    return `<p class="muted">登录后可以提交失效报告，帮后来人避坑。</p>
      <a class="btn-ghost btn-sm" href="/login?next=/egg/${egg.id}">去登录</a>`;
  }
  const reasons = egg.reasons || [];
  const list = reasons.length
    ? `<ul class="reason-list">${reasons.slice(0, 5).map((r) => `<li>${esc(r.reason)}</li>`).join('')}</ul>`
    : '<p class="muted small">暂时还没有人报告失效。</p>';
  const action = egg.my_report
    ? `<form action="/eggs/${egg.id}/report/withdraw" method="post" class="js-report-withdraw">
         <button type="submit" class="btn-ghost btn-sm">撤销我的报告</button>
       </form>`
    : `<form action="/eggs/${egg.id}/report" method="post" class="report-form">
         <textarea name="reason" rows="2" maxlength="200" placeholder="哪里失效了？例如：活动页 404 / 已改为付费 / 需要邀请码"></textarea>
         <button type="submit" class="btn btn-sm">提交失效报告</button>
       </form>`;
  return `<div class="report-box">
    <div class="report-head">
      <span class="risk${egg.fail_votes ? ' has' : ''}">⚑ ${egg.fail_votes} 票</span>
      <span class="muted small">累计 3 票自动进入人工复核</span>
    </div>
    ${action}
    ${list}
  </div>`;
}

/* ---------------- 首页 ---------------- */

function homePage({ user, eggs, facets, stats, activities, query, mine }) {
  const catChips = [{ name: '', label: '全部' }, ...facets.map((f) => ({ name: f.name, label: `${CATEGORY_ICON[f.name] || '◇'} ${f.name} ${f.count}` }))]
    .map((c) => `<a class="pill${(query.cat || '') === c.name ? ' is-on' : ''}" href="${buildLink(query, { cat: c.name })}">${esc(c.label)}</a>`)
    .join('');

  const gradeChips = [{ name: '', label: '不限成色' }, { name: '金蛋', label: '金蛋' }, { name: '银蛋', label: '银蛋' }, { name: '铜蛋', label: '铜蛋' }]
    .map((g) => `<a class="pill grade-${GRADE_CLASS[g.name] || 'any'}${(query.grade || '') === g.name ? ' is-on' : ''}" href="${buildLink(query, { grade: g.name })}">${esc(g.label)}</a>`)
    .join('');

  const statusChips = [
    { name: 'active', label: '在架' },
    { name: 'all', label: '全部状态' },
    { name: 'expired', label: '已失效' }
  ]
    .map((s) => `<a class="pill${(query.status || 'active') === s.name ? ' is-on' : ''}" href="${buildLink(query, { status: s.name })}">${esc(s.label)}</a>`)
    .join('');

  const mineChips = user
    ? `<div class="filter-row">
        <span class="filter-label">我的</span>
        ${[['', '全部'], ['claimed', '已领'], ['want', '待领']]
          .map(([v, l]) => `<a class="pill${(mine || '') === v ? ' is-on' : ''}" href="${buildLink(query, { mine: v })}">${esc(l)}</a>`)
          .join('')}
      </div>`
    : '';

  const sortChips = [['score', '含金量'], ['deadline', '截止优先'], ['newest', '最新入库'], ['risk', '失效最多']]
    .map(([v, l]) => `<a class="pill${(query.sort || 'score') === v ? ' is-on' : ''}" href="${buildLink(query, { sort: v })}">${esc(l)}</a>`)
    .join('');

  const hidden = ['cat', 'grade', 'status', 'sort', 'mine']
    .filter((k) => query[k])
    .map((k) => `<input type="hidden" name="${k}" value="${esc(query[k])}">`)
    .join('');

  const cards = eggs.length
    ? `<div class="egg-grid">${eggs.map((egg) => eggCard(egg, user)).join('')}</div>`
    : `<div class="empty">
        <div class="empty-egg" aria-hidden="true"></div>
        <h3>这片赛博荒野暂时空着</h3>
        <p>没有匹配的鸡蛋。换个关键词，或者干脆投稿一颗新的。</p>
        <a class="btn" href="/submit">投稿一颗</a>
      </div>`;

  const body = `
  <section class="hero">
    <div class="hero-copy">
      <p class="kicker">// 免费额度情报站 · 社区巡检中</p>
      <h1>赛博荒野里，<br>每天捡一颗<span class="grad">还热乎的免费蛋</span></h1>
      <p class="lede">AI 额度、云服务器、GPU 算力、开发者工具——全网的「免费午餐」被一颗颗捡回来，标注领取路径、截止日期和真实有效期。失效了就投一票，别让后来人踩空。</p>
      <div class="hero-actions">
        <a class="btn btn-lg" href="#eggs">开始捡蛋</a>
        <a class="btn-ghost btn-lg" href="/submit">投稿一颗 ↗</a>
      </div>
      <dl class="hero-stats">
        <div><dt>${stats.total}</dt><dd>在架鸡蛋</dd></div>
        <div><dt>${stats.gold}</dt><dd>金蛋库存</dd></div>
        <div><dt>${stats.expiring}</dt><dd>7 天内截止</dd></div>
        <div><dt>${stats.claims}</dt><dd>社区领取记录</dd></div>
      </dl>
    </div>
    <div class="hero-visual" aria-hidden="true">
      <div class="orb">
        <div class="orb-ring"></div>
        <div class="orb-ring r2"></div>
        <div class="orb-ring r3"></div>
        <div class="orb-core"><span>EGG</span><i></i></div>
      </div>
      <span class="orb-tag t1">latency 12ms</span>
      <span class="orb-tag t2">free tier</span>
      <span class="orb-tag t3">${stats.members} operators</span>
    </div>
  </section>

  ${ticker(activities)}

  <section class="board" id="eggs">
    <div class="board-head">
      <h2>蛋库 <span class="count">${eggs.length} 颗</span></h2>
      <form class="search" method="get" action="/">
        ${hidden}
        <input type="search" name="q" value="${esc(query.q || '')}" placeholder="搜索服务商 / 关键词，如 百炼、GPU、实名">
        <button type="submit">搜索</button>
      </form>
    </div>

    <div class="filters">
      <div class="filter-row"><span class="filter-label">分类</span>${catChips}</div>
      <div class="filter-row"><span class="filter-label">成色</span>${gradeChips}</div>
      <div class="filter-row"><span class="filter-label">状态</span>${statusChips}</div>
      ${mineChips}
      <div class="filter-row"><span class="filter-label">排序</span>${sortChips}</div>
    </div>

    ${cards}
  </section>`;

  return layout({ title: '赛博鸡蛋 · 免费额度情报站', body, user, active: 'home' });
}

/* ---------------- 鸡蛋详情 ---------------- */

function eggPage({ user, egg, related, adminMode }) {
  const { steps, gate } = parseClaim(egg.claim_method);
  const stepsHtml = steps.length
    ? steps.map((s, i) => `<li><span class="step-idx">${String(i + 1).padStart(2, '0')}</span><p>${esc(s)}</p></li>`).join('')
    : `<li><span class="step-idx">01</span><p>${esc(egg.claim_method || '暂无领取路径记录')}</p></li>`;

  const adminBox = adminMode ? `
    <section class="panel admin-actions">
      <h2>管理员操作</h2>
      <div class="admin-row">
        <form action="/admin/eggs/${egg.id}/expire" method="post">
          <input type="hidden" name="back" value="/egg/${egg.id}">
          <button class="btn-ghost btn-sm" type="submit">标记为失效</button>
        </form>
        <form action="/admin/eggs/${egg.id}/restore" method="post">
          <input type="hidden" name="back" value="/egg/${egg.id}">
          <button class="btn-ghost btn-sm" type="submit">恢复上架</button>
        </form>
      </div>
    </section>` : '';

  const body = `
  <article class="detail">
    <a class="back" href="/">← 返回蛋库</a>
    <header class="detail-head">
      <div class="card-top">
        <span class="grade-pill">${esc(egg.grade)}</span>
        <span class="cat-pill">${CATEGORY_ICON[egg.category] || '◇'} ${esc(egg.category)}</span>
        ${statusChip(egg)}
        ${deadlineChip(egg)}
      </div>
      <h1>${esc(egg.vendor)}<span class="detail-title">${esc(egg.title)}</span></h1>
      <p class="detail-desc">${esc(egg.description)}</p>
      <div class="detail-meta">
        <div><span>含金量</span><b>${egg.score} / 100</b></div>
        <div><span>领取截止</span><b>${egg.claim_deadline ? esc(fmtDate(egg.claim_deadline)) : '长期有效'}</b></div>
        <div><span>领取后有效期</span><b>${esc(egg.validity_after_claim || '未知待核')}</b></div>
        <div><span>情报来源</span><b>${esc(egg.source || '社区投稿')}</b></div>
        <div><span>最近核实</span><b>${egg.last_checked_at ? esc(fmtDate(egg.last_checked_at)) : '待核'}</b></div>
        <div><span>当前状态</span><b>${esc(statusText(egg))}</b></div>
      </div>
      ${egg.review_note ? `<p class="review-note">审核备注：${esc(egg.review_note)}</p>` : ''}
    </header>

    <div class="detail-cols">
      <section class="panel">
        <h2>领取路径</h2>
        <ol class="steps">${stepsHtml}</ol>
        ${gate ? `<div class="gate"><span>门槛</span><p>${esc(gate)}</p></div>` : ''}
        ${egg.claim_url
          ? `<a class="btn btn-lg full" href="${esc(egg.claim_url)}" target="_blank" rel="noopener nofollow">前往领取入口 ↗</a>
             <p class="url-hint">${esc(egg.claim_url)}</p>`
          : `<div class="no-url">该蛋暂无公开入口，请按上面的路径自行搜索；发现入口可以在失效报告里告诉我们。</div>`}
      </section>

      <aside class="detail-side">
        <section class="panel">
          <h2>我的进度</h2>
          ${statePanel(egg, user)}
        </section>
        <section class="panel">
          <h2>失效报告</h2>
          ${reportPanel(egg, user)}
        </section>
        ${adminBox}
      </aside>
    </div>

    ${related.length ? `
    <section class="related">
      <h2>同类鸡蛋</h2>
      <div class="egg-grid compact">${related.map((e) => eggCard(e, user)).join('')}</div>
    </section>` : ''}
  </article>`;

  return layout({ title: `${egg.vendor} · ${egg.title} | 赛博鸡蛋`, body, user });
}

/* ---------------- 登录 / 注册 ---------------- */

function authPage({ user, mode, error, next, hint }) {
  const isLogin = mode === 'login';
  const body = `
  <section class="auth">
    <div class="auth-visual" aria-hidden="true">
      <div class="orb small-orb">
        <div class="orb-ring"></div>
        <div class="orb-core"><span>●</span></div>
      </div>
      <p class="auth-quote">“免费的东西不是没有代价，<br>而是代价藏在细则第 3 页。”</p>
      <p class="auth-sign">—— 一位捡蛋人的笔记</p>
    </div>
    <div class="auth-card">
      <p class="kicker">// ${isLogin ? '接入赛博蛋网' : '注册新操作员'}</p>
      <h1>${isLogin ? '欢迎回来' : '加入蛋网'}</h1>
      <p class="muted">${isLogin ? '用用户名和密码登录，继续你的捡蛋进度。' : '只要用户名和密码，不用邮箱，不验证手机。'}</p>
      ${error ? `<div class="flash err"><span>!</span>${esc(error)}</div>` : ''}
      <form method="post" action="${isLogin ? '/login' : '/register'}" class="auth-form">
        <input type="hidden" name="next" value="${esc(next || '/')}">
        <label>
          <span>用户名</span>
          <input type="text" name="username" autocomplete="username" required minlength="3" maxlength="20" placeholder="3-20 位，中英文/数字/下划线">
        </label>
        <label>
          <span>密码</span>
          <input type="password" name="password" autocomplete="${isLogin ? 'current-password' : 'new-password'}" required minlength="${isLogin ? 1 : 8}" placeholder="${isLogin ? '输入密码' : '至少 8 位'}">
        </label>
        ${isLogin ? '' : `<label>
          <span>确认密码</span>
          <input type="password" name="password2" autocomplete="new-password" required minlength="8" placeholder="再输一次">
        </label>`}
        <button class="btn btn-lg full" type="submit">${isLogin ? '登 录' : '创建账号'}</button>
      </form>
      <p class="auth-switch">
        ${isLogin ? '还没有账号？<a href="/register">直接注册</a>' : '已有账号？<a href="/login">去登录</a>'}
      </p>
      ${hint ? `<p class="auth-hint">${hint}</p>` : ''}
    </div>
  </section>`;
  return layout({ title: `${isLogin ? '登录' : '注册'} | 赛博鸡蛋`, body, user });
}

/* ---------------- 我的蛋 ---------------- */

function rowItem(egg, user) {
  return `<a class="row-item" href="/egg/${egg.id}">
    <span class="row-dot ${GRADE_CLASS[egg.grade] || 'silver'}"></span>
    <span class="row-main"><b>${esc(egg.vendor)}</b><small>${esc(egg.title)}</small></span>
    ${deadlineChip(egg)}
    <span class="row-score">${egg.score}</span>
  </a>`;
}

function mePage({ user, claimed, want, reportCount }) {
  const body = `
  <section class="page-head">
    <p class="kicker">// 个人控制台</p>
    <h1>@${esc(user.username)} 的蛋仓</h1>
    <div class="page-stats">
      <div><b>${claimed.length}</b><span>已领取</span></div>
      <div><b>${want.length}</b><span>待领</span></div>
      <div><b>${reportCount}</b><span>失效报告</span></div>
    </div>
  </section>

  <section class="panel list-panel">
    <div class="panel-head">
      <h2>✓ 已领取</h2>
      <span class="count">${claimed.length} 颗</span>
    </div>
    ${claimed.length
      ? `<div class="row-list">${claimed.map((e) => rowItem(e, user)).join('')}</div>`
      : `<div class="empty small"><p>还没标记过已领取的蛋。去蛋库挑一颗，点「已领」。</p><a class="btn btn-sm" href="/">逛蛋库</a></div>`}
  </section>

  <section class="panel list-panel">
    <div class="panel-head">
      <h2>☆ 待领清单</h2>
      <span class="count">${want.length} 颗</span>
    </div>
    ${want.length
      ? `<div class="row-list">${want.map((e) => rowItem(e, user)).join('')}</div>`
      : `<div class="empty small"><p>待领清单是空的。把感兴趣的蛋先存起来，免得忘了截止日期。</p><a class="btn btn-sm" href="/">去挑一颗</a></div>`}
  </section>`;

  return layout({ title: '我的蛋仓 | 赛博鸡蛋', body, user, active: 'me' });
}

/* ---------------- 投稿 ---------------- */

function submitPage({ user, form = {}, error = '' }) {
  const body = `
  <section class="page-head">
    <p class="kicker">// 提交情报</p>
    <h1>投稿一颗鸡蛋</h1>
    <p class="muted">投稿会进入审核队列，管理员通过后上架蛋库。请尽量写清楚入口、步骤和门槛，方便别人一次领到。</p>
  </section>

  ${error ? `<div class="flash err"><span>!</span>${esc(error)}</div>` : ''}

  <form class="panel submit-form" method="post" action="/submit">
    <div class="field-grid">
      <label><span>服务商 / 平台 *</span><input name="vendor" required maxlength="80" value="${esc(form.vendor || '')}" placeholder="例如 阿里云百炼"></label>
      <label><span>鸡蛋标题 *</span><input name="title" required maxlength="160" value="${esc(form.title || '')}" placeholder="例如 129个模型各100万 Token"></label>
      <label><span>分类</span>
        <select name="category">
          ${['API额度', '服务器', 'GPU', '工具', '托管', '代码', '其他']
            .map((c) => `<option value="${c}"${form.category === c ? ' selected' : ''}>${c}</option>`)
            .join('')}
        </select>
      </label>
      <label><span>成色</span>
        <select name="grade">
          ${['金蛋', '银蛋', '铜蛋'].map((g) => `<option value="${g}"${form.grade === g ? ' selected' : ''}>${g}</option>`).join('')}
        </select>
      </label>
      <label><span>含金量评分 (0-100)</span><input name="score" type="number" min="0" max="100" value="${esc(form.score || '75')}"></label>
      <label><span>领取截止日期</span><input name="claim_deadline" type="date" value="${esc(form.claim_deadline || '')}"></label>
      <label><span>领取后有效期</span><input name="validity_after_claim" maxlength="80" value="${esc(form.validity_after_claim || '')}" placeholder="例如 31天 / 每日重置 / 长期"></label>
      <label><span>领取入口 URL</span><input name="claim_url" maxlength="500" value="${esc(form.claim_url || '')}" placeholder="https://..."></label>
    </div>
    <label class="full-field"><span>介绍 *</span>
      <textarea name="description" rows="4" required maxlength="2000" placeholder="这个免费额度是什么？有什么限制？">${esc(form.description || '')}</textarea>
    </label>
    <label class="full-field"><span>领取方法 *</span>
      <textarea name="claim_method" rows="4" required maxlength="2000" placeholder="入口 xxx 注册 → 进入活动页领取 → 建 API Key。门槛：需实名 / 无绑卡">${esc(form.claim_method || '')}</textarea>
    </label>
    <div class="form-foot">
      <p class="muted small">提交后状态为「待审核」，可在蛋库看到自己的投稿标记。</p>
      <button class="btn btn-lg" type="submit">提交审核</button>
    </div>
  </form>`;

  return layout({ title: '投稿一颗鸡蛋 | 赛博鸡蛋', body, user, active: 'submit' });
}

/* ---------------- 管理控制台 ---------------- */

function adminPage({ user, pending, reported, logs, stats }) {
  const pendingHtml = pending.length
    ? pending.map((egg) => `
      <article class="review-item">
        <div class="review-head">
          <div>
            <div class="card-top">
              <span class="grade-pill">${esc(egg.grade)}</span>
              <span class="cat-pill">${CATEGORY_ICON[egg.category] || '◇'} ${esc(egg.category)}</span>
              <span class="chip chip-status warn">待审核</span>
            </div>
            <h3>${esc(egg.vendor)} <span>${esc(egg.title)}</span></h3>
          </div>
          <span class="muted small">#${egg.id} · ${esc(fmtDate(egg.created_at))}</span>
        </div>
        <p class="review-desc">${esc(egg.description)}</p>
        <div class="review-meta">
          <span>评分 ${egg.score}</span>
          <span>截止 ${egg.claim_deadline ? esc(fmtDate(egg.claim_deadline)) : '长期'}</span>
          <span>有效期 ${esc(egg.validity_after_claim || '未填')}</span>
          ${egg.claim_url ? `<a href="${esc(egg.claim_url)}" target="_blank" rel="noopener nofollow">入口 ↗</a>` : '<span>无入口</span>'}
        </div>
        <p class="review-method">${esc(egg.claim_method)}</p>
        <div class="review-actions">
          <form action="/admin/eggs/${egg.id}/approve" method="post" class="inline-form">
            <input name="note" maxlength="240" placeholder="通过备注（可选）">
            <button class="btn btn-sm" type="submit">通过上架</button>
          </form>
          <form action="/admin/eggs/${egg.id}/reject" method="post" class="inline-form">
            <input name="note" maxlength="240" placeholder="拒绝原因" required>
            <button class="btn-ghost btn-sm danger" type="submit">拒绝</button>
          </form>
        </div>
      </article>`).join('')
    : `<div class="empty small"><p>审核队列是空的，投稿会出现在这里。</p></div>`;

  const reportedHtml = reported.length
    ? reported.map((egg) => `
      <div class="report-row">
        <div class="report-row-main">
          <a href="/egg/${egg.id}"><b>${esc(egg.vendor)}</b> <span>${esc(egg.title)}</span></a>
          <div class="card-top">
            ${statusChip(egg)}
            <span class="risk has">⚑ ${egg.fail_votes} 票</span>
          </div>
        </div>
        <div class="report-row-actions">
          <form action="/admin/eggs/${egg.id}/expire" method="post"><button class="btn-ghost btn-sm" type="submit">标记失效</button></form>
          <form action="/admin/eggs/${egg.id}/restore" method="post"><button class="btn-ghost btn-sm" type="submit">恢复上架</button></form>
        </div>
      </div>`).join('')
    : `<div class="empty small"><p>还没有收到失效报告。</p></div>`;

  const logsHtml = logs.length
    ? logs.map((row) => {
      const actionMap = { init: '初始化', submit: '投稿', approve: '通过', reject: '拒绝', expire: '失效', restore: '恢复' };
      return `<li>
        <span class="log-time">${esc(fmtDate(row.created_at))}</span>
        <span class="log-action">${esc(actionMap[row.action] || row.action)}</span>
        <span class="log-text">${row.egg ? esc(`${row.egg.vendor} · ${row.egg.title}`) : '系统'}
          ${row.note ? `<i>${esc(row.note)}</i>` : ''}</span>
      </li>`;
    }).join('')
    : '<li class="muted">暂无记录</li>';

  const body = `
  <section class="page-head">
    <p class="kicker">// 管理员控制台</p>
    <h1>审核与巡检</h1>
    <div class="page-stats">
      <div><b>${stats.pending}</b><span>待审核</span></div>
      <div><b>${stats.total}</b><span>在架鸡蛋</span></div>
      <div><b>${stats.reports}</b><span>失效票</span></div>
      <div><b>${stats.members}</b><span>注册成员</span></div>
    </div>
  </section>

  <section class="panel list-panel">
    <div class="panel-head"><h2>待审核投稿</h2><span class="count">${pending.length} 条</span></div>
    ${pendingHtml}
  </section>

  <section class="panel list-panel">
    <div class="panel-head"><h2>失效申报复核</h2><span class="count">${reported.length} 颗</span></div>
    ${reportedHtml}
  </section>

  <section class="panel list-panel">
    <div class="panel-head"><h2>审核日志</h2></div>
    <ul class="log-list">${logsHtml}</ul>
  </section>`;

  return layout({ title: '管理控制台 | 赛博鸡蛋', body, user, active: 'admin' });
}

/* ---------------- 错误页 ---------------- */

function errorPage({ user, code, message }) {
  const body = `
  <section class="empty tall" style="min-height:52vh">
    <div class="empty-egg" aria-hidden="true"></div>
    <h3>${esc(code)}</h3>
    <p>${esc(message)}</p>
    <a class="btn" href="/">回到蛋库</a>
  </section>`;
  return layout({ title: `${code} | 赛博鸡蛋`, body, user });
}

module.exports = {
  homePage,
  eggPage,
  authPage,
  mePage,
  submitPage,
  adminPage,
  errorPage
};
