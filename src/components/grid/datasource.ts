import type { IDatasource, IGetRowsParams } from 'ag-grid-community';
import { ROWNUM_COL, type ColumnMeta, type DatasetMeta } from '../../types/dataset';
import type { FilterModel, SortModel } from '../../types/filters';
import { buildCountQuery, buildPageQuery } from '../../lib/sql/builder';
import { runQuery } from '../../lib/duckdb/queue';

/** 將 Arrow Table 轉成 AG Grid 需要的列物件陣列，並處理 BigInt。 */
function arrowToRows(
  table: import('apache-arrow').Table,
  columns: ColumnMeta[],
): Record<string, unknown>[] {
  const n = table.numRows;
  const vectors = columns.map((c) => table.getChild(c.name));
  const rownumVec = table.getChild(ROWNUM_COL);
  const rows: Record<string, unknown>[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const obj: Record<string, unknown> = {};
    for (let j = 0; j < columns.length; j++) {
      const c = columns[j];
      let v: unknown = vectors[j]?.get(i);
      if (typeof v === 'bigint') {
        // 超出安全整數範圍才退回字串，避免精度遺失。
        v =
          v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER)
            ? Number(v)
            : v.toString();
      }
      obj[c.name] = v ?? null;
    }
    // 列號（固定原始序號，0-based）：rowid / file_row_number 值很小，直接轉 Number。
    const rn = rownumVec?.get(i);
    obj[ROWNUM_COL] = rn == null ? null : Number(rn);
    rows[i] = obj;
  }
  return rows;
}

/**
 * 建立某資料集的 Infinite Row Model datasource。
 * 每次 getRows 將 sort/filter 轉成 SQL 分頁查詢；count 查詢以篩選為 key 快取，
 * 讓捲軸長度穩定。
 */
export function makeDatasource(
  meta: DatasetMeta,
  hooks?: {
    onError?: (msg: string) => void;
    onCount?: (filtered: number) => void;
  },
): IDatasource {
  const countCache = new Map<string, number>();

  return {
    rowCount: undefined,
    async getRows(params: IGetRowsParams) {
      const filterModel = (params.filterModel ?? {}) as FilterModel;
      const sortModel = (params.sortModel ?? []) as SortModel;
      const filterKey = JSON.stringify(filterModel);

      try {
        // 1) 總筆數（依篩選 key 快取）。
        let total = countCache.get(filterKey);
        if (total === undefined) {
          const countRes = await runQuery(
            buildCountQuery(meta.tableName, meta.columns, filterModel),
          );
          total = Number(countRes.getChild('n')?.get(0) ?? 0);
          countCache.set(filterKey, total);
        }
        // 每次都回報目前筆數：清除篩選回到已快取的 {} key 時也要更新（否則「篩選後」殘留）。
        hooks?.onCount?.(total);

        // 2) 區塊資料。
        const pageRes = await runQuery(
          buildPageQuery({
            tableName: meta.tableName,
            columns: meta.columns,
            filterModel,
            sortModel,
            startRow: params.startRow,
            endRow: params.endRow,
            kind: meta.kind,
          }),
        );
        const rows = arrowToRows(pageRes, meta.columns);

        // 已知精確總數 → 直接回報 lastRow，捲軸長度穩定。
        const lastRow =
          params.startRow + rows.length >= total ? total : undefined;
        params.successCallback(rows, lastRow);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        hooks?.onError?.(msg);
        params.failCallback();
      }
    },
  };
}
