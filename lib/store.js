'use strict';

/**
 * 数据层门面：配置了 D1 就用 SQL 实现，否则回退到进程内内存实现。
 * 对外每个方法都是 async（内存实现本身是同步的，这里统一包装成 Promise），
 * 因此 server.js 一律 await 调用即可。
 */

const memory = require('./store-memory');

const METHODS = [
  'getSecret',
  'todayISO',
  'daysUntil',
  'findUserByUsername',
  'findUserById',
  'createUser',
  'ensureAdmin',
  'getEgg',
  'listEggs',
  'categoryFacets',
  'stats',
  'setEggState',
  'userStates',
  'reportFail',
  'withdrawReport',
  'hasReported',
  'submitEgg',
  'reviewEgg',
  'pendingEggs',
  'reportedEggs',
  'reviewLog',
  'activities',
  'failReasons',
  'userById',
  'decorate'
];

let impl = memory;
let current = 'memory';

function d1Configured() {
  return Boolean(
    String(process.env.D1_ACCOUNT_ID || '').trim() &&
      String(process.env.D1_DATABASE_ID || '').trim() &&
      String(process.env.D1_API_TOKEN || '').trim()
  );
}

function mode() {
  return current;
}

async function init() {
  if (d1Configured()) {
    const sql = require('./store-sql');
    try {
      await sql.ping();
      await sql.init();
      impl = sql;
      current = 'd1';
      return current;
    } catch (err) {
      const reason = err && err.message ? err.message : String(err);
      console.warn(`[cyber-egg] datastore=d1 unreachable ${reason} fallback=memory`);
      impl = memory;
      current = 'memory';
    }
  } else {
    impl = memory;
    current = 'memory';
  }
  await memory.init();
  return current;
}

const api = { init, mode, CATEGORIES: memory.CATEGORIES, GRADES: memory.GRADES };

for (const name of METHODS) {
  api[name] = async (...args) => impl[name](...args);
}

module.exports = api;
