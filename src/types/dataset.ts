// 顯示型別：驅動 AG Grid 要掛哪種篩選器、以及數值格式化。
export type DisplayType = 'text' | 'number' | 'date' | 'datetime' | 'boolean';

/**
 * 列號欄的內部欄名（「固定原始序號」）：table 用 rowid、Parquet view 用 read_parquet
 * 的 file_row_number，皆以此名投影。describeTable 會把它從使用者欄位清單剔除。
 */
export const ROWNUM_COL = '__rownum__';

export interface ColumnMeta {
  /** DuckDB 表中的真實欄名（DESCRIBE 取得，用於安全引用）。 */
  name: string;
  /** DuckDB 原始型別字串，如 'VARCHAR'、'BIGINT'、'TIMESTAMP'。 */
  duckdbType: string;
  /** 推導出的顯示型別。 */
  displayType: DisplayType;
}

export interface DatasetMeta {
  /** 內部識別碼（亦為 store 的 key）。 */
  id: string;
  /**
   * 資料來源種類：
   * - 'table'：具現化的 base table（CSV/XLSX），有 rowid、持久化於 OPFS。
   * - 'view'：read_parquet 的 VIEW（Parquet 串流模式），無 rowid、session-only 不持久化。
   */
  kind: 'table' | 'view';
  /** DuckDB 中的資料表／檢視名稱，如 't_xxxx'。 */
  tableName: string;
  /** view 來源所註冊的虛擬檔名（供關閉時 dropFile；僅 kind==='view'）。 */
  sourceFileRef?: string;
  /**
   * 是否持久化（重開瀏覽器仍在）。
   * table 一律 true；Parquet view：OPFS 模式 true、FileReader session-only false。
   */
  persisted?: boolean;
  /** 給使用者看的名稱（檔名或檔名＋工作表）。 */
  displayName: string;
  /** 來源檔名。 */
  sourceFile: string;
  /** 來源工作表名稱（僅 XLSX/XLS）。 */
  sourceSheet?: string;
  /** 列數。 */
  rowCount: number;
  /** 欄位中繼資料。 */
  columns: ColumnMeta[];
  /** 匯入時間（ISO 字串）。 */
  importedAt: string;
  /**
   * 暫時性分頁（如快照預覽）：關閉時只從清單移除，不 DROP 底層資料表、不確認對話框。
   * 底層快照表由 _lv_snapshots 擁有、獨立持久化。
   */
  ephemeral?: boolean;
  /**
   * 此分頁隱藏的欄名（每分頁獨立）。**只在本次工作階段有效，不寫入 _lv_datasets。**
   * 影響欄位顯示，以及「建立快照時排除隱藏欄」。
   */
  hiddenColumns?: string[];
}
