import type * as arrow from 'apache-arrow';
import type { AsyncDuckDBConnection } from '@duckdb/duckdb-wasm';
import { getDuckDB } from './db';
import { isSqlLogEnabled, logSql, logSqlError } from './debug';
import { beginActivity, endActivity } from './activity';
import { getMessages } from '../../i18n';

let connPromise: Promise<AsyncDuckDBConnection> | null = null;

async function getConn(): Promise<AsyncDuckDBConnection> {
  return (connPromise ??= getDuckDB()
    .then(({ db }) => db.connect())
    .then(withSqlLogging));
}

/**
 * 在單一 connection 的 query 外包一層：開發模式開啟時印出 SQL + 耗時 + 列數。
 * 所有 SQL 都經此 connection（runQuery 與直接 enqueue conn.query），故一處即攔截全部。
 * 關閉時直接呼叫原始 query（單一布林判斷，無效能影響）。
 */
function withSqlLogging(conn: AsyncDuckDBConnection): AsyncDuckDBConnection {
  const orig = conn.query.bind(conn);
  conn.query = (async (sql: string) => {
    if (!isSqlLogEnabled()) return orig(sql);
    const t0 = performance.now();
    try {
      const res = await orig(sql);
      logSql(sql, performance.now() - t0, res.numRows);
      return res;
    } catch (err) {
      logSqlError(sql, performance.now() - t0, err);
      throw err;
    }
  }) as typeof conn.query;
  return conn;
}

// DuckDB-WASM 底層是單一 worker 執行緒，多連線不會真正平行。以 promise 鏈把所有
// 操作序列化，可保證 AG Grid 區塊查詢的回傳順序，並讓取消邏輯單純。
let tail: Promise<unknown> = Promise.resolve();

/** 將一個使用 connection 的工作排入序列佇列。 */
export function enqueue<T>(
  fn: (conn: AsyncDuckDBConnection) => Promise<T>,
): Promise<T> {
  const run = tail.then(async () => {
    const conn = await getConn();
    return fn(conn);
  });
  // 無論成功失敗都讓佇列繼續前進。
  tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** 便捷：執行一段 SQL 並回傳 Arrow Table。執行期間登記 activity（供 UI 顯示「查詢中 Xs」）。 */
export function runQuery(sql: string): Promise<arrow.Table> {
  return enqueue(async (conn) => {
    beginActivity(getMessages().activity.query);
    try {
      return await conn.query(sql);
    } finally {
      endActivity();
    }
  });
}
