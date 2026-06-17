import { ROWNUM_COL, type ColumnMeta } from '../../types/dataset';
import type { FilterModel, SortModel } from '../../types/filters';
import { buildWhere } from './filter-model';
import { quoteIdent } from './ident';
import { likeContains } from './literal';
import { buildOrderBy } from './sort-model';

function nonNegInt(n: number): number {
  const v = Math.trunc(n);
  if (!Number.isFinite(v) || v < 0) {
    throw new Error(`非法整數: ${JSON.stringify(n)}`);
  }
  return v;
}

function whereSuffix(filterModel: FilterModel, columns: ColumnMeta[]): string {
  const { sql } = buildWhere(filterModel, columns);
  return sql ? ` WHERE ${sql}` : '';
}

export interface PageQueryArgs {
  tableName: string;
  columns: ColumnMeta[];
  filterModel: FilterModel;
  sortModel: SortModel;
  startRow: number;
  endRow: number;
  /** 來源種類；'view'（Parquet 串流模式）無 rowid，分頁不附加 rowid 決勝鍵。預設 'table'。 */
  kind?: 'table' | 'view';
}

/**
 * 為 DATE/TIMESTAMP 欄位在 SELECT 端轉成 ISO 字串，避免 Arrow→JS 的時區陷阱；
 * 篩選與排序仍打在原始欄位上。其餘欄位原樣輸出。
 */
function selectList(columns: ColumnMeta[]): string {
  return columns
    .map((c) => {
      const col = quoteIdent(c.name);
      if (c.displayType === 'date') {
        // 先 CAST 再格式化：strftime 沒有 TIMESTAMP WITH TIME ZONE / TIME 等型別的 overload。
        return `strftime(CAST(${col} AS DATE), '%Y-%m-%d') AS ${col}`;
      }
      if (c.displayType === 'datetime') {
        return `strftime(CAST(${col} AS TIMESTAMP), '%Y-%m-%d %H:%M:%S') AS ${col}`;
      }
      return col;
    })
    .join(', ');
}

/** 分頁資料查詢：SELECT ... WHERE ... ORDER BY ... LIMIT ... OFFSET ... */
export function buildPageQuery(args: PageQueryArgs): string {
  const { tableName, columns, filterModel, sortModel, startRow, endRow } = args;
  const start = nonNegInt(startRow);
  const end = nonNegInt(endRow);
  const limit = Math.max(0, end - start);
  const table = quoteIdent(tableName);
  const where = whereSuffix(filterModel, columns);
  const kind = args.kind ?? 'table';
  const orderBy = buildOrderBy(sortModel, columns, kind === 'table');
  const orderClause = orderBy ? ` ORDER BY ${orderBy}` : '';
  // 列號（固定原始序號）：table 用內建 rowid；view 用 read_parquet 帶出的 __rownum__ 欄。
  const rownum =
    kind === 'table' ? `rowid AS ${quoteIdent(ROWNUM_COL)}` : quoteIdent(ROWNUM_COL);
  return (
    `SELECT ${rownum}, ${selectList(columns)} FROM ${table}${where}` +
    `${orderClause} LIMIT ${limit} OFFSET ${start}`
  );
}

/** 總筆數查詢（套用相同篩選）。 */
export function buildCountQuery(
  tableName: string,
  columns: ColumnMeta[],
  filterModel: FilterModel,
): string {
  const table = quoteIdent(tableName);
  const where = whereSuffix(filterModel, columns);
  return `SELECT count(*)::BIGINT AS n FROM ${table}${where}`;
}

/**
 * 快照建立查詢（CTAS）：將目前篩選＋排序的結果具現化成新表。
 * @param sourceKind 來源種類；'view'（Parquet 串流模式）無 rowid，不附加 rowid 決勝鍵。
 */
export function buildSnapshotQuery(
  snapshotTable: string,
  sourceTable: string,
  columns: ColumnMeta[],
  filterModel: FilterModel,
  sortModel: SortModel,
  sourceKind: 'table' | 'view' = 'table',
  selectColumns?: ColumnMeta[],
): string {
  const src = quoteIdent(sourceTable);
  const dst = quoteIdent(snapshotTable);
  const where = whereSuffix(filterModel, columns);
  const orderBy = buildOrderBy(sortModel, columns, sourceKind === 'table');
  const orderClause = orderBy ? ` ORDER BY ${orderBy}` : '';
  // 只投影可見欄位（隱藏欄不進快照），原樣輸出以保留型別（不像分頁查詢做 strftime）；
  // WHERE/ORDER BY 仍用完整 columns，讓對隱藏欄的篩選/排序仍能解析。
  const projection = (selectColumns ?? columns).map((c) => quoteIdent(c.name)).join(', ');
  return `CREATE TABLE ${dst} AS SELECT ${projection} FROM ${src}${where}${orderClause}`;
}

/** 數值欄彙總查詢（套用相同篩選）：SUM / AVG / 非空筆數。 */
export function buildAggregateQuery(
  tableName: string,
  columns: ColumnMeta[],
  filterModel: FilterModel,
  targetColumn: ColumnMeta,
): string {
  const table = quoteIdent(tableName);
  const col = quoteIdent(targetColumn.name);
  const where = whereSuffix(filterModel, columns);
  return (
    `SELECT sum(${col})::DOUBLE AS s, avg(${col})::DOUBLE AS a, count(${col})::BIGINT AS c` +
    ` FROM ${table}${where}`
  );
}

/**
 * DISTINCT 值查詢（供自訂勾選篩選器、「複製成不重複陣列」）。
 * 套用「其他欄」的篩選以實現 Excel 連動語意；可選 search 子字串過濾。
 * limit 省略時不加 LIMIT（完整去重）。
 */
export function buildDistinctQuery(
  tableName: string,
  columns: ColumnMeta[],
  targetColumn: ColumnMeta,
  otherFilters: FilterModel,
  search: string | undefined,
  limit?: number,
): string {
  const table = quoteIdent(tableName);
  const col = quoteIdent(targetColumn.name);
  const { sql } = buildWhere(otherFilters, columns);
  const conds: string[] = [];
  if (sql) conds.push(sql);
  if (search && search.length > 0) {
    // search 來自使用者輸入，但 likeContains 已做萬用字元跳脫。
    conds.push(`${col}::VARCHAR ILIKE ${likeContains(search)} ESCAPE '\\'`);
  }
  const where = conds.length > 0 ? ` WHERE ${conds.join(' AND ')}` : '';
  const limitClause = limit === undefined ? '' : ` LIMIT ${nonNegInt(limit)}`;
  return (
    `SELECT DISTINCT ${col}::VARCHAR AS v FROM ${table}${where}` +
    ` ORDER BY 1${limitClause}`
  );
}
