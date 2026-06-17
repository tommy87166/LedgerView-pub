// 開發模式 SQL Log：執行期可開關，於 console 印出每條 SQL（含耗時、列數）。
// 預設關閉、不持久化（重新整理即恢復關閉）。關閉時 hot path 僅一個布林判斷。

let enabled = false;

export function isSqlLogEnabled(): boolean {
  return enabled;
}

export function setSqlLogEnabled(on: boolean): void {
  enabled = on;
}

const TAG = 'background:#FD5108;color:#fff;border-radius:3px;padding:0 5px;font-weight:600';
const META = 'color:#A1A8B3';
const ERR_TAG = 'background:#DC2626;color:#fff;border-radius:3px;padding:0 5px;font-weight:600';
const CODE = 'color:#FD5108;font-weight:600';

/**
 * 記錄一條成功的 SQL。SQL 字串以「額外引數」傳入（非格式字串），避免內含的 % 被
 * console 當成格式指示符解析。
 */
export function logSql(sql: string, ms: number, rows: number): void {
  console.log(`%cSQL%c ${ms.toFixed(1)}ms · ${rows} 列`, TAG, META, '\n' + sql);
}

export function logSqlError(sql: string, ms: number, err: unknown): void {
  console.error(`%cSQL ✕%c ${ms.toFixed(1)}ms`, ERR_TAG, META, '\n' + sql, '\n', err);
}

/** 安裝 console 端 SQL Log 開關並印出提示（取代原 UI 開關）。預設關閉、不持久化。 */
export function installSqlLogConsole(): void {
  const g = globalThis as unknown as { sqlLog?: (on?: boolean) => void };
  g.sqlLog = (on = true) => {
    setSqlLogEnabled(on);
    console.log(`%cSQL Log%c ${on ? '已開啟（顯示每條 SQL 的耗時與列數）' : '已關閉'}`, TAG, META);
  };
  console.log(
    '%cSQL Log%c 開發工具：在 console 執行 %csqlLog()%c 開啟、%csqlLog(false)%c 關閉。預設關閉、不持久化。',
    TAG,
    META,
    CODE,
    META,
    CODE,
    META,
  );
}
