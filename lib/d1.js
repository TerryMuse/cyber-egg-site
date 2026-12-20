'use strict';

/**
 * Cloudflare D1 的 SQL over HTTPS 客户端。
 * 仅依赖全局 fetch（Node 18+ 内置），不引入任何内置/第三方数据库驱动。
 *
 * 环境变量：
 *   D1_ACCOUNT_ID / D1_DATABASE_ID / D1_API_TOKEN  必填
 *   D1_ENDPOINT  可选，覆盖 API 根地址（默认 https://api.cloudflare.com/client/v4），
 *                本地 mock 测试可指向 http://127.0.0.1:8788
 */

const DEFAULT_ENDPOINT = 'https://api.cloudflare.com/client/v4';

function config() {
  const account = String(process.env.D1_ACCOUNT_ID || '').trim();
  const database = String(process.env.D1_DATABASE_ID || '').trim();
  const token = String(process.env.D1_API_TOKEN || '').trim();
  const base = String(process.env.D1_ENDPOINT || '').trim().replace(/\/+$/, '') || DEFAULT_ENDPOINT;
  return { account, database, token, base };
}

function configured() {
  const { account, database, token } = config();
  return Boolean(account && database && token);
}

/** 与真实 API 一致的路径：{base}/accounts/{account}/d1/database/{database}/query */
function endpoint() {
  const { account, database, base } = config();
  return `${base}/accounts/${encodeURIComponent(account)}/d1/database/${encodeURIComponent(database)}/query`;
}

/**
 * 执行一条 SQL，返回 { results, meta }。
 * D1 响应形如 { success: true, result: [{ results: [...], meta: {...} }] }
 */
async function queryMeta(sql, params = []) {
  const { token } = config();
  const res = await fetch(endpoint(), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ sql, params: Array.isArray(params) ? params : [] })
  });

  const text = await res.text();
  let payload = null;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = null;
  }

  if (!res.ok || !payload || payload.success !== true) {
    const first = payload && Array.isArray(payload.errors) ? payload.errors[0] : null;
    const detail = first && first.message ? `code=${first.code} message=${first.message}` : `status=${res.status} body=${String(text).slice(0, 200)}`;
    const err = new Error(`d1 query failed: ${detail}`);
    if (first) err.code = first.code;
    err.status = res.status;
    throw err;
  }

  const block = Array.isArray(payload.result) ? payload.result[0] : null;
  return {
    results: block && Array.isArray(block.results) ? block.results : [],
    meta: (block && block.meta) || {}
  };
}

/** 只返回行数组，方便 SELECT。 */
async function query(sql, params = []) {
  const { results } = await queryMeta(sql, params);
  return results;
}

/** 逐条顺序执行，返回各自的 { results, meta }。 */
async function batch(statements) {
  const out = [];
  for (const statement of statements || []) {
    out.push(await queryMeta(statement.sql, statement.params || []));
  }
  return out;
}

module.exports = { configured, endpoint, query, queryMeta, batch };
