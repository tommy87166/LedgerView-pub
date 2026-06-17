// SheetJS worker 與主執行緒之間的訊息協定。

export type CellType = 'number' | 'date' | 'datetime' | 'text' | 'boolean';

export type AOA = unknown[][];

export interface SheetInfo {
  name: string;
  rows: number;
  cols: number;
}

export interface ColumnSpec {
  name: string;
  type: CellType;
  /** 原始工作表中的欄索引（0-based）。 */
  sourceIndex: number;
}

// ---- 主執行緒 → worker ----

export interface OpenReq {
  type: 'open';
  id: number;
  buffer: ArrayBuffer;
  /** 預覽列數。 */
  previewRows: number;
}

export interface ImportReq {
  type: 'import';
  id: number;
  sheetName: string;
  /** 標題列索引（0-based）。 */
  headerRowIndex: number;
  /** 資料起始列索引（0-based）。 */
  dataStartIndex: number;
  columns: ColumnSpec[];
}

export type WorkerRequest = OpenReq | ImportReq;

// ---- worker → 主執行緒 ----

export interface SheetsResp {
  type: 'sheets';
  id: number;
  sheets: SheetInfo[];
  /** 每個工作表的前 N 列預覽（原樣 AOA）。 */
  previews: Record<string, AOA>;
}

export interface ImportedResp {
  type: 'imported';
  id: number;
  /** Arrow IPC stream 位元組（number/boolean/text 三型；日期以字串輸出後由 DuckDB 轉型）。 */
  ipc: Uint8Array;
  columns: { name: string; type: CellType }[];
  rowCount: number;
}

export interface ProgressResp {
  type: 'progress';
  id: number;
  done: number;
  total: number;
}

export interface ErrorResp {
  type: 'error';
  id: number;
  /** 原始訊息（非預期或未知錯誤的後備字串）。 */
  message: string;
  /** 已知、可在主執行緒在地化的錯誤碼。 */
  code?: WorkerErrorCode;
  /** 選用參數（如工作表名稱）。 */
  arg?: string;
}

/** worker 可丟出的已知錯誤碼（由 client 在主執行緒對照成在地化訊息）。 */
export type WorkerErrorCode = 'xlsxParseFailed' | 'noWorkbook' | 'sheetNotFound';

export type WorkerResponse = SheetsResp | ImportedResp | ProgressResp | ErrorResp;
