import * as XLSX from 'xlsx';
import { DataType } from 'apache-arrow';
import { quoteIdent } from '../sql/ident';
import { runQuery } from '../duckdb/queue';
import { getMessages } from '../../i18n';

const XLSX_ROW_LIMIT = 1_048_576;

const pad2 = (n: number): string => (n < 10 ? `0${n}` : String(n));

/**
 * 將 DuckDB DATE/TIMESTAMP 取回的「epoch 毫秒」格式化成 ISO 文字。
 * DuckDB 的 tz-naive 日期/時間經 Arrow 後，毫秒值等同「把牆上時鐘當 UTC」，
 * 故以 getUTC* 取回原始牆上時間，避免使用者瀏覽器時區（如 +08:00）造成位移。
 * 秒採截斷（與畫面查詢 builder.ts 的 strftime '%S' 一致）。
 */
export function msToDateText(ms: number, withTime: boolean): string {
  const d = new Date(Math.round(ms));
  const date = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  return withTime
    ? `${date} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`
    : date;
}

/**
 * 將一張表匯出為 XLSX Blob（以 SheetJS 在主執行緒寫出）。
 * 超過 Excel 單表列數上限則擋下，建議改用 CSV。
 */
export async function exportXlsx(
  tableName: string,
  rowCount: number,
  sheetName = '明細帳',
): Promise<Blob> {
  if (rowCount + 1 > XLSX_ROW_LIMIT) {
    throw new Error(getMessages().errors.xlsxRowLimit(rowCount.toLocaleString()));
  }
  const table = quoteIdent(tableName);
  const result = await runQuery(`SELECT * FROM ${table}`);
  const schemaFields = result.schema.fields;
  const names = schemaFields.map((f) => f.name);
  // DATE/TIMESTAMP 經 Arrow 的 .get() 會回傳 epoch 毫秒數字；若原樣寫入 XLSX 會變成一長串
  // 數字（如 1767139200000）。比照畫面查詢（builder.ts 的 strftime）轉成日期文字輸出。
  const dateKind = schemaFields.map((f) =>
    DataType.isDate(f.type) ? 'date' : DataType.isTimestamp(f.type) ? 'datetime' : '',
  );

  const aoa: unknown[][] = [names];
  const vectors = names.map((name) => result.getChild(name));
  const n = result.numRows;
  for (let i = 0; i < n; i++) {
    const row: unknown[] = new Array(names.length);
    for (let j = 0; j < names.length; j++) {
      let v: unknown = vectors[j]?.get(i);
      if (v != null && dateKind[j]) {
        const ms = v instanceof Date ? v.getTime() : Number(v);
        v = msToDateText(ms, dateKind[j] === 'datetime');
      } else if (typeof v === 'bigint') {
        v =
          v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER)
            ? Number(v)
            : v.toString();
      }
      row[j] = v ?? null;
    }
    aoa[i + 1] = row;
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
