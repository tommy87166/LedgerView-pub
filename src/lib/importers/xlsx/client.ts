import { quoteIdent } from '../../sql/ident';
import { enqueue, runQuery } from '../../duckdb/queue';
import { makeTableName } from '../../util/ids';
import type {
  ColumnSpec,
  ErrorResp,
  ImportedResp,
  SheetsResp,
  WorkerResponse,
} from './protocol';
import { getMessages } from '../../../i18n';

/** 將 worker 回傳的錯誤碼對照成目前語言的訊息；未知碼退回原始 message。 */
function localizeWorkerError(msg: ErrorResp): string {
  const m = getMessages();
  switch (msg.code) {
    case 'xlsxParseFailed':
      return m.errors.xlsxParseFailed;
    case 'noWorkbook':
      return m.errors.noWorkbook;
    case 'sheetNotFound':
      return m.errors.sheetNotFound(msg.arg ?? '');
    default:
      return msg.message;
  }
}

interface Pending {
  resolve: (resp: WorkerResponse) => void;
  reject: (err: Error) => void;
  onProgress?: (done: number, total: number) => void;
}

/** 一個 XLSX/XLS 解析工作階段；持有 worker 與已解析的工作簿。 */
export class XlsxWorkerSession {
  private worker: Worker;
  private nextId = 1;
  private pending = new Map<number, Pending>();

  constructor() {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const msg = e.data;
      const p = this.pending.get(msg.id);
      if (!p) return;
      if (msg.type === 'progress') {
        p.onProgress?.(msg.done, msg.total);
        return;
      }
      this.pending.delete(msg.id);
      if (msg.type === 'error') p.reject(new Error(localizeWorkerError(msg)));
      else p.resolve(msg);
    };
    this.worker.onerror = (e) => {
      const err = new Error(getMessages().errors.xlsxWorkerError(e.message));
      for (const [, p] of this.pending) p.reject(err);
      this.pending.clear();
    };
  }

  private send(
    msg: { type: string; id: number; [k: string]: unknown },
    transfer: Transferable[],
    onProgress?: (done: number, total: number) => void,
  ): Promise<WorkerResponse> {
    return new Promise((resolve, reject) => {
      this.pending.set(msg.id, { resolve, reject, onProgress });
      this.worker.postMessage(msg, transfer);
    });
  }

  /** 開啟工作簿，回傳工作表清單與預覽。buffer 會被轉移（呼叫端不可再用）。 */
  async open(buffer: ArrayBuffer, previewRows = 50): Promise<SheetsResp> {
    const id = this.nextId++;
    const resp = await this.send({ type: 'open', id, buffer, previewRows }, [buffer]);
    return resp as SheetsResp;
  }

  /** 匯入指定工作表，回傳 Arrow IPC。 */
  async importSheet(
    sheetName: string,
    headerRowIndex: number,
    dataStartIndex: number,
    columns: ColumnSpec[],
    onProgress?: (done: number, total: number) => void,
  ): Promise<ImportedResp> {
    const id = this.nextId++;
    const resp = await this.send(
      { type: 'import', id, sheetName, headerRowIndex, dataStartIndex, columns },
      [],
      onProgress,
    );
    return resp as ImportedResp;
  }

  dispose(): void {
    this.worker.terminate();
    this.pending.clear();
  }
}

/**
 * 將 worker 產生的 Arrow IPC 匯入 DuckDB。
 * 先插入暫存表，再以 TRY_CAST 將 date/datetime 字串欄轉成正確型別，最後 DROP 暫存表。
 * @returns 最終資料表名稱
 */
export async function ingestXlsxIpc(resp: ImportedResp): Promise<string> {
  const tempName = makeTableName('imp');
  const temp = quoteIdent(tempName);
  await enqueue((conn) =>
    conn.insertArrowFromIPCStream(resp.ipc, { name: tempName, create: true }),
  );

  const finalName = makeTableName();
  const final = quoteIdent(finalName);
  const exprs = resp.columns.map((c) => {
    const id = quoteIdent(c.name);
    if (c.type === 'date') return `TRY_CAST(${id} AS DATE) AS ${id}`;
    if (c.type === 'datetime') return `TRY_CAST(${id} AS TIMESTAMP) AS ${id}`;
    return id;
  });
  await runQuery(`CREATE TABLE ${final} AS SELECT ${exprs.join(', ')} FROM ${temp}`);
  await runQuery(`DROP TABLE IF EXISTS ${temp}`);
  return finalName;
}
