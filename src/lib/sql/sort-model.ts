import type { ColumnMeta } from '../../types/dataset';
import type { SortModel } from '../../types/filters';
import { quoteIdent } from './ident';

/**
 * 將 AG Grid sortModel 轉成 ORDER BY 子句。
 *
 * @param appendRowid base table 傳 true：附加 rowid 作分頁決勝鍵（排序鍵不唯一時各區塊才不
 *   重複漏列）。read_parquet 的 VIEW 沒有 rowid，須傳 false；此時無排序會回空字串（呼叫端
 *   據此省略整段 ORDER BY，走檔案掃描序）。
 */
export function buildOrderBy(
  sortModel: SortModel,
  columns: ColumnMeta[],
  appendRowid = true,
): string {
  const byName = new Map(columns.map((c) => [c.name, c]));
  const parts: string[] = [];
  for (const item of sortModel ?? []) {
    const meta = byName.get(item.colId);
    if (!meta) {
      throw new Error(`未知排序欄位: ${JSON.stringify(item.colId)}`);
    }
    const dir = item.sort === 'desc' ? 'DESC' : 'ASC';
    parts.push(`${quoteIdent(meta.name)} ${dir} NULLS LAST`);
  }
  if (appendRowid) parts.push('rowid ASC');
  return parts.join(', ');
}
