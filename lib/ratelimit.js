'use strict';

/**
 * 进程内滑动窗口限流。单实例内存实现，用于阻断暴力登录与批量注册。
 * 多实例部署时各实例独立计数（当前实例数固定为 1，先满足审核要求）。
 */

const buckets = new Map();
let ops = 0;

function purge(now) {
  for (const [key, bucket] of buckets) {
    if (now > bucket.reset) buckets.delete(key);
  }
}

/**
 * @returns {{ok: boolean, retryAfter?: number, remaining?: number}}
 */
function hit(key, limit, windowMs) {
  const now = Date.now();
  ops += 1;
  if (ops % 500 === 0) purge(now);

  const bucket = buckets.get(key);
  if (!bucket || now > bucket.reset) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return { ok: true, remaining: limit - 1 };
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    return { ok: false, retryAfter: Math.max(1, Math.ceil((bucket.reset - now) / 1000)) };
  }
  return { ok: true, remaining: limit - bucket.count };
}

module.exports = { hit };
