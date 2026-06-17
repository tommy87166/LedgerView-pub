import type { ColumnMeta, DatasetMeta } from '../../types/dataset';
import type { FilterModel, SortModel } from '../../types/filters';
import type { SnapshotMeta } from '../../types/snapshot';
import { buildSnapshotQuery } from '../sql/builder';
import { buildWhere } from '../sql/filter-model';
import { quoteIdent } from '../sql/ident';
import { numberLiteral, stringLiteral } from '../sql/literal';
import { enqueue, runQuery } from '../duckdb/queue';
import { describeTable, tableRowCount } from '../duckdb/schema';
import { makeTableName, randomId } from '../util/ids';

/** 快照預覽分頁的固定 id（同一快照只開一個預覽分頁）。 */
export function snapshotPreviewId(snapshotId: string): string {
  return `snapprev_${snapshotId}`;
}

/** 將快照表包成一個（暫時性）資料集，供開成預覽分頁。 */
export async function snapshotToDataset(snap: SnapshotMeta): Promise<DatasetMeta> {
  const columns = await describeTable(snap.tableName);
  return {
    id: snapshotPreviewId(snap.id),
    kind: 'table',
    ephemeral: true,
    tableName: snap.tableName,
    displayName: snap.displayName,
    sourceFile: snap.sourceDisplayName,
    rowCount: snap.rowCount,
    columns,
    importedAt: snap.createdAt,
  };
}

export interface CreateSnapshotInput {
  source: DatasetMeta;
  filterModel: FilterModel;
  sortModel: SortModel;
  displayName: string;
  /** 納入快照的欄位（預設為來源全部）；隱藏欄不傳入即被排除。 */
  visibleColumns?: ColumnMeta[];
}

/** 建立快照：CTAS 將目前篩選＋排序結果具現化，並寫入 _lv_snapshots。 */
export async function createSnapshot(
  input: CreateSnapshotInput,
): Promise<SnapshotMeta> {
  const { source, filterModel, sortModel } = input;
  const visibleColumns = input.visibleColumns ?? source.columns;
  // 未指定名稱時自動命名：來源名_短 UID（事後可在面板改名）。
  const displayName =
    input.displayName.trim() || `${source.displayName}_${randomId().slice(0, 6)}`;
  const tableName = makeTableName('snap');
  // 來源可能是 Parquet 串流模式的 VIEW（無 rowid）→ 傳 source.kind 讓 CTAS 不附加 rowid。
  // 只投影 visibleColumns（隱藏欄不進快照）。
  // 快照本身一律是 base table、且持久化（這也是 session-only Parquet 的持久化出口）。
  const ctas = buildSnapshotQuery(
    tableName,
    source.tableName,
    source.columns,
    filterModel,
    sortModel,
    source.kind,
    visibleColumns,
  );

  await runQuery(ctas);
  let rowCount = 0;
  try {
    rowCount = await tableRowCount(tableName);
    const { desc } = buildWhere(filterModel, source.columns);
    const id = randomId('sn_');
    const createdAt = new Date().toISOString();
    const columnCount = visibleColumns.length;
    await runQuery(
      `INSERT INTO _lv_snapshots
         (id, table_name, display_name, source_table, source_display_name,
          filter_json, sort_json, filter_desc, row_count, column_count, created_at)
       VALUES (
         ${stringLiteral(id)}, ${stringLiteral(tableName)}, ${stringLiteral(displayName)},
         ${stringLiteral(source.tableName)}, ${stringLiteral(source.displayName)},
         ${stringLiteral(JSON.stringify(filterModel))}, ${stringLiteral(JSON.stringify(sortModel))},
         ${stringLiteral(desc)}, ${numberLiteral(rowCount)}, ${numberLiteral(columnCount)},
         ${stringLiteral(createdAt)}
       )`,
    );
    return {
      id,
      tableName,
      displayName,
      sourceTable: source.tableName,
      sourceDisplayName: source.displayName,
      filterModel,
      sortModel,
      filterDesc: desc,
      rowCount,
      columnCount,
      createdAt,
    };
  } catch (err) {
    // 補償：meta 寫入失敗則刪除已建立的快照表。
    await runQuery(`DROP TABLE IF EXISTS ${quoteIdent(tableName)}`);
    throw err;
  }
}

interface SnapshotRow {
  id: string;
  table_name: string;
  display_name: string;
  source_table: string;
  source_display_name: string;
  filter_json: string;
  sort_json: string;
  filter_desc: string;
  row_count: bigint | number;
  column_count: bigint | number;
  created_at: string;
}

function safeParse<T>(json: string, fallback: T): T {
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
}

/** 自 _lv_snapshots 載入所有快照。 */
export async function listSnapshots(): Promise<SnapshotMeta[]> {
  const res = await runQuery(
    `SELECT id, table_name, display_name, source_table, source_display_name,
            filter_json, sort_json, filter_desc, row_count, column_count,
            created_at::VARCHAR AS created_at
     FROM _lv_snapshots ORDER BY created_at DESC`,
  );
  const rows = res.toArray() as unknown as SnapshotRow[];
  return rows.map((r) => ({
    id: String(r.id),
    tableName: String(r.table_name),
    displayName: String(r.display_name),
    sourceTable: String(r.source_table),
    sourceDisplayName: String(r.source_display_name),
    filterModel: safeParse<FilterModel>(r.filter_json, {}),
    sortModel: safeParse<SortModel>(r.sort_json, []),
    filterDesc: String(r.filter_desc ?? ''),
    rowCount: Number(r.row_count),
    columnCount: Number(r.column_count ?? 0),
    createdAt: String(r.created_at),
  }));
}

/** 刪除快照：移除快照表與 meta 列。 */
export async function deleteSnapshot(meta: SnapshotMeta): Promise<void> {
  await enqueue(async (conn) => {
    await conn.query(`DROP TABLE IF EXISTS ${quoteIdent(meta.tableName)}`);
    await conn.query(`DELETE FROM _lv_snapshots WHERE id = ${stringLiteral(meta.id)}`);
  });
}

/** 變更快照顯示名稱（同步更新 _lv_snapshots）。 */
export async function renameSnapshot(id: string, displayName: string): Promise<void> {
  await runQuery(
    `UPDATE _lv_snapshots SET display_name = ${stringLiteral(displayName)} WHERE id = ${stringLiteral(id)}`,
  );
}
