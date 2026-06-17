import { ROWNUM_COL, type ColumnMeta, type DisplayType } from '../../types/dataset';
import { quoteIdent } from '../sql/ident';
import { enqueue, runQuery } from './queue';

/** 將 DuckDB 型別字串對應到顯示型別。 */
export function duckdbTypeToDisplay(type: string): DisplayType {
  const t = type.toUpperCase();
  if (t === 'BOOLEAN' || t === 'BOOL') return 'boolean';
  if (t === 'DATE') return 'date';
  if (t.startsWith('TIMESTAMP') || t === 'DATETIME') return 'datetime';
  if (
    t.startsWith('DECIMAL') ||
    t.startsWith('NUMERIC') ||
    /^(U?(TINYINT|SMALLINT|INTEGER|INT|BIGINT|HUGEINT))$/.test(t) ||
    t === 'DOUBLE' ||
    t === 'FLOAT' ||
    t === 'REAL'
  ) {
    return 'number';
  }
  // TIME、INTERVAL、UUID、BLOB、VARCHAR 等一律當文字。
  return 'text';
}

interface DescribeRow {
  column_name: string;
  column_type: string;
}

/** DESCRIBE 一張表，回傳欄位 meta。 */
export async function describeTable(tableName: string): Promise<ColumnMeta[]> {
  const table = quoteIdent(tableName);
  const result = await runQuery(`DESCRIBE ${table}`);
  const rows = result.toArray() as unknown as DescribeRow[];
  return rows
    .filter((r) => String(r.column_name) !== ROWNUM_COL) // 內部列號欄不列入使用者欄位
    .map((r) => ({
      name: String(r.column_name),
      duckdbType: String(r.column_type),
      displayType: duckdbTypeToDisplay(String(r.column_type)),
    }));
}

/** 取得一張表的列數。 */
export async function tableRowCount(tableName: string): Promise<number> {
  const table = quoteIdent(tableName);
  const result = await enqueue((conn) =>
    conn.query(`SELECT count(*)::BIGINT AS n FROM ${table}`),
  );
  const n = result.getChild('n')?.get(0);
  return Number(n ?? 0);
}
