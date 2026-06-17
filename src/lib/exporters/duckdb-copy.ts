import { getDuckDB } from '../duckdb/db';
import { quoteIdent } from '../sql/ident';
import { stringLiteral } from '../sql/literal';
import { enqueue } from '../duckdb/queue';
import { makeTableName } from '../util/ids';

const UTF8_BOM = new Uint8Array([0xef, 0xbb, 0xbf]);

/** 以 DuckDB COPY 將一張表輸出成位元組（CSV / Parquet / TSV）。 */
async function copyTableToBuffer(
  tableName: string,
  virtualFile: string,
  copyOptions: string,
): Promise<Uint8Array> {
  const { db } = await getDuckDB();
  const table = quoteIdent(tableName);
  await enqueue((conn) =>
    conn.query(
      `COPY (SELECT * FROM ${table}) TO ${stringLiteral(virtualFile)} (${copyOptions})`,
    ),
  );
  try {
    return await db.copyFileToBuffer(virtualFile);
  } finally {
    await db.dropFile(virtualFile);
  }
}

/** 匯出為 CSV（含 UTF-8 BOM，Excel 直接開啟不亂碼）。 */
export async function exportCsv(tableName: string): Promise<Blob> {
  const vf = `${makeTableName('out')}.csv`;
  const bytes = await copyTableToBuffer(tableName, vf, 'FORMAT CSV, HEADER');
  return new Blob([UTF8_BOM, new Uint8Array(bytes)], { type: 'text/csv;charset=utf-8' });
}

/** 匯出為 Parquet。 */
export async function exportParquet(tableName: string): Promise<Blob> {
  const vf = `${makeTableName('out')}.parquet`;
  const bytes = await copyTableToBuffer(tableName, vf, 'FORMAT PARQUET');
  return new Blob([new Uint8Array(bytes)], { type: 'application/vnd.apache.parquet' });
}

/** 取得 TSV 文字（供剪貼簿）。 */
export async function exportTsvText(tableName: string): Promise<string> {
  const vf = `${makeTableName('out')}.tsv`;
  const bytes = await copyTableToBuffer(
    tableName,
    vf,
    `FORMAT CSV, DELIMITER '\t', HEADER`,
  );
  return new TextDecoder('utf-8').decode(bytes);
}
