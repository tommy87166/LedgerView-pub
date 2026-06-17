import { stringLiteral } from '../sql/literal';
import { quoteIdent } from '../sql/ident';
import { runQuery } from '../duckdb/queue';
import { dropFile, registerFile } from './register';
import { makeTableName } from '../util/ids';

// 僅支援 UTF-8 CSV：以 BROWSER_FILEREADER 延遲讀取 → CTAS 具現化成 table。
// 非 UTF-8（如 Big5）在 useImportManager 偵測階段即拒絕，請使用者另存為 UTF-8。

function readCsvCall(virtualName: string): string {
  const path = stringLiteral(virtualName);
  // auto_detect 處理標題與分隔符；全表掃描以正確推斷型別（金額欄常在後段才出現大數）。
  return `read_csv(${path}, auto_detect = true, all_varchar = false, sample_size = -1)`;
}

/**
 * 匯入 UTF-8 CSV 到一張新 table。
 * @returns 建立的資料表名稱
 */
export async function importCsv(file: File): Promise<string> {
  const virtualName = `${makeTableName('csv')}.csv`;
  let registered = false;
  try {
    await registerFile(virtualName, file);
    registered = true;
    const tableName = makeTableName();
    const table = quoteIdent(tableName);
    await runQuery(`CREATE TABLE ${table} AS SELECT * FROM ${readCsvCall(virtualName)}`);
    return tableName;
  } finally {
    if (registered) await dropFile(virtualName);
  }
}
