import type { ColumnMeta, DatasetMeta } from '../../types/dataset';
import { describeTable, tableRowCount } from '../duckdb/schema';
import { quoteIdent } from '../sql/ident';
import { numberLiteral, stringLiteral } from '../sql/literal';
import { enqueue, runQuery } from '../duckdb/queue';
import { dropFile } from '../importers/register';
import { reopenOpfsParquetView } from '../importers/parquet';
import { removeOpfsFile } from '../opfs/files';
import { randomId } from '../util/ids';

export interface RegisterDatasetInput {
  tableName: string;
  displayName: string;
  sourceFile: string;
  sourceSheet?: string;
  /** 預設 'table'；Parquet 串流模式為 'view'。 */
  kind?: 'table' | 'view';
  /** view 來源所註冊的虛擬檔名（供關閉時 dropFile / 重新開啟時重註冊）。 */
  sourceFileRef?: string;
  /** view 是否持久化（OPFS 模式 true；FileReader session-only false）。table 一律 true。 */
  persisted?: boolean;
}

function nullableStr(v: string | undefined): string {
  return v == null ? 'NULL' : stringLiteral(v);
}

/**
 * 將一張已建立的 DuckDB 表／view 登錄為資料集。
 * 持久化者（table、或 OPFS 模式的 Parquet view）寫入 _lv_datasets；
 * session-only 的 FileReader view 不寫入（重開不還原）。
 */
export async function registerDataset(
  input: RegisterDatasetInput,
): Promise<DatasetMeta> {
  const kind = input.kind ?? 'table';
  const persisted = kind === 'table' ? true : input.persisted ?? false;
  const columns = await describeTable(input.tableName);
  const rowCount = await tableRowCount(input.tableName);
  const id = randomId('ds_');
  const importedAt = new Date().toISOString();
  const columnsJson = JSON.stringify(columns);

  if (persisted) {
    await runQuery(
      `INSERT INTO _lv_datasets
         (id, table_name, display_name, source_file, source_sheet, row_count, columns_json,
          imported_at, kind, source_file_ref)
       VALUES (
         ${stringLiteral(id)}, ${stringLiteral(input.tableName)}, ${stringLiteral(input.displayName)},
         ${stringLiteral(input.sourceFile)}, ${nullableStr(input.sourceSheet)},
         ${numberLiteral(rowCount)}, ${stringLiteral(columnsJson)}, ${stringLiteral(importedAt)},
         ${stringLiteral(kind)}, ${nullableStr(input.sourceFileRef)}
       )`,
    );
  }

  return {
    id,
    kind,
    tableName: input.tableName,
    sourceFileRef: input.sourceFileRef,
    persisted,
    displayName: input.displayName,
    sourceFile: input.sourceFile,
    sourceSheet: input.sourceSheet,
    rowCount,
    columns,
    importedAt,
  };
}

interface DatasetRow {
  id: string;
  table_name: string;
  display_name: string;
  source_file: string;
  source_sheet: string | null;
  row_count: bigint | number;
  columns_json: string;
  imported_at: string;
  kind: string | null;
  source_file_ref: string | null;
}

/** 自 _lv_datasets 載入所有持久化的資料集（含 OPFS Parquet view）。 */
export async function listDatasets(): Promise<DatasetMeta[]> {
  const res = await runQuery(
    `SELECT id, table_name, display_name, source_file, source_sheet,
            row_count, columns_json, imported_at::VARCHAR AS imported_at,
            kind, source_file_ref
     FROM _lv_datasets ORDER BY imported_at`,
  );
  const rows = res.toArray() as unknown as DatasetRow[];
  const out: DatasetMeta[] = [];
  for (const r of rows) {
    let columns: ColumnMeta[] = [];
    try {
      columns = JSON.parse(r.columns_json) as ColumnMeta[];
    } catch {
      columns = [];
    }
    out.push({
      id: String(r.id),
      kind: r.kind === 'view' ? 'view' : 'table',
      tableName: String(r.table_name),
      sourceFileRef: r.source_file_ref ? String(r.source_file_ref) : undefined,
      persisted: true, // 能進到 _lv_datasets 的都是持久化的。
      displayName: String(r.display_name),
      sourceFile: String(r.source_file),
      sourceSheet: r.source_sheet ? String(r.source_sheet) : undefined,
      rowCount: Number(r.row_count),
      columns,
      importedAt: String(r.imported_at),
    });
  }
  return out;
}

/**
 * App 啟動還原：載入持久化資料集，並對 Parquet view 重新註冊 OPFS 檔 + 重建 view。
 * reload 重讀失敗（duckdb-wasm OPFS bug）的歸入 failed，由呼叫端提示、不崩潰。
 */
export async function restoreDatasets(): Promise<{
  ok: DatasetMeta[];
  failed: DatasetMeta[];
}> {
  const all = await listDatasets();
  const ok: DatasetMeta[] = [];
  const failed: DatasetMeta[] = [];
  for (const ds of all) {
    if (ds.kind === 'view' && ds.sourceFileRef) {
      try {
        await reopenOpfsParquetView(ds.tableName, ds.sourceFileRef);
        ok.push(ds);
      } catch (err) {
        console.warn('還原 Parquet view 失敗', ds.displayName, err);
        failed.push(ds);
      }
    } else {
      ok.push(ds);
    }
  }
  return { ok, failed };
}

/** 刪除資料集。table → DROP TABLE；Parquet view → DROP VIEW + 解除註冊（持久化者另刪 OPFS 檔與 meta）。 */
export async function deleteDataset(meta: DatasetMeta): Promise<void> {
  if (meta.kind === 'view') {
    await enqueue((conn) => conn.query(`DROP VIEW IF EXISTS ${quoteIdent(meta.tableName)}`));
    if (meta.sourceFileRef) await dropFile(meta.sourceFileRef);
    if (meta.persisted) {
      if (meta.sourceFileRef) await removeOpfsFile(meta.sourceFileRef);
      await runQuery(`DELETE FROM _lv_datasets WHERE id = ${stringLiteral(meta.id)}`);
    }
    return;
  }
  await enqueue(async (conn) => {
    await conn.query(`DROP TABLE IF EXISTS ${quoteIdent(meta.tableName)}`);
    await conn.query(`DELETE FROM _lv_datasets WHERE id = ${stringLiteral(meta.id)}`);
  });
}
