'use strict';

(function () {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stack = document.createElement('div');
  stack.className = 'toast-stack';
  document.body.appendChild(stack);

  function toast(message, isError) {
    const el = document.createElement('div');
    el.className = `toast${isError ? ' err' : ''}`;
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .25s ease, transform .25s ease';
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      setTimeout(() => el.remove(), 260);
    }, 2400);
  }

  /* ---------- 卡片入场 ---------- */

  const cards = Array.from(document.querySelectorAll('.egg-card'));
  if ('IntersectionObserver' in window && !reduced) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -30px 0px' });
    cards.forEach((card, index) => {
      card.style.transitionDelay = `${Math.min(index, 12) * 32}ms`;
      io.observe(card);
    });
    setTimeout(() => cards.forEach((card) => card.classList.add('in')), 1600);
  } else {
    cards.forEach((card) => card.classList.add('in'));
  }

  /* ---------- 截止倒计时实时刷新 ---------- */

  function daysLeft(iso) {
    if (!iso) return null;
    const target = new Date(`${iso}T23:59:59+08:00`).getTime();
    if (Number.isNaN(target)) return null;
    return Math.ceil((target - Date.now()) / 86400000);
  }

  function refreshDeadlines() {
    document.querySelectorAll('[data-deadline]').forEach((el) => {
      const iso = el.getAttribute('data-deadline');
      if (!iso) return;
      const left = daysLeft(iso);
      if (left === null) return;
      el.classList.remove('tone-hot', 'tone-warm', 'tone-calm', 'tone-dead');
      if (left < 0) {
        el.textContent = '已截止';
        el.classList.add('tone-dead');
      } else if (left === 0) {
        el.textContent = '今天截止';
        el.classList.add('tone-hot');
      } else if (left <= 3) {
        el.textContent = `剩 ${left} 天`;
        el.classList.add('tone-hot');
      } else if (left <= 7) {
        el.textContent = `剩 ${left} 天`;
        el.classList.add('tone-warm');
      } else {
        el.textContent = `剩 ${left} 天`;
        el.classList.add('tone-calm');
      }
    });
  }

  refreshDeadlines();
  setInterval(refreshDeadlines, 60000);

  /* ---------- 已领 / 待领 ---------- */

  function syncStateForm(form, state) {
    form.querySelectorAll('button[name="state"]').forEach((btn) => {
      if (btn.classList.contains('state-clear')) return;
      btn.classList.toggle('is-on', btn.value === state);
    });
    const clear = form.querySelector('.state-clear');
    if (state && !clear) {
      const btn = document.createElement('button');
      btn.type = 'submit';
      btn.name = 'state';
      btn.value = 'none';
      btn.className = 'state-clear';
      btn.textContent = '清除我的记录';
      form.appendChild(btn);
    } else if (!state && clear) {
      clear.remove();
    }
  }

  document.querySelectorAll('form.js-state').forEach((form) => {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = event.submitter;
      const state = button ? button.value : 'claimed';
      const match = form.getAttribute('action').match(/\/eggs\/(\d+)\/state/);
      if (!match) return;
      try {
        const response = await fetch(`/api/eggs/${match[1]}/state`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ state })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.ok) {
          toast(data.error || '操作没有成功，请重试', true);
          return;
        }
        syncStateForm(form, data.state);
        if (data.state === 'claimed') toast('已记入「已领取」');
        else if (data.state === 'want') toast('已加入待领清单');
        else toast('记录已清除');
      } catch {
        toast('网络抖了一下，请稍后再试', true);
      }
    });
  });

  /* ---------- 失效报告 ---------- */

  document.querySelectorAll('form.report-form').forEach((form) => {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const match = form.getAttribute('action').match(/\/eggs\/(\d+)\/report/);
      if (!match) return;
      const field = form.querySelector('textarea[name="reason"]');
      const reason = field ? field.value : '';
      try {
        const response = await fetch(`/api/eggs/${match[1]}/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ reason })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.ok) {
          toast(data.error || '报告提交失败', true);
          return;
        }
        toast(`报告已提交，当前 ${data.count} 票`);
        setTimeout(() => window.location.reload(), 700);
      } catch {
        toast('网络抖了一下，请稍后再试', true);
      }
    });
  });

  /* ---------- 快捷键：/ 聚焦搜索 ---------- */

  const search = document.querySelector('input[type="search"][name="q"]');
  if (search) {
    document.addEventListener('keydown', (event) => {
      if (event.key === '/' && document.activeElement !== search) {
        const tag = document.activeElement ? document.activeElement.tagName : '';
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
        event.preventDefault();
        search.focus();
      }
    });
  }
})();
