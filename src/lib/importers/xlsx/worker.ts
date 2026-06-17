/// <reference lib="webworker" />
import * as XLSX from 'xlsx';
import { buildIpc } from './arrow-build';
import type {
  AOA,
  ImportReq,
  OpenReq,
  SheetInfo,
  WorkerErrorCode,
  WorkerRequest,
  WorkerResponse,
} from './protocol';

let workbook: XLSX.WorkBook | null = null;

function post(msg: WorkerResponse, transfer?: Transferable[]): void {
  (self as DedicatedWorkerGlobalScope).postMessage(msg, transfer ?? []);
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * 丟出帶有「錯誤碼」的 Error，供主執行緒（client.ts）在地化。
 * worker 不引入 i18n，保持為純運算層；訊息只當作後備字串。
 */
function codedError(code: WorkerErrorCode, arg?: string): Error {
  const err = new Error(code) as Error & { code: WorkerErrorCode; arg?: string };
  err.code = code;
  err.arg = arg;
  return err;
}

function handleOpen(msg: OpenReq): void {
  // dense 模式為大型工作表必要（官方：sparse 大表會弄掛瀏覽器）。cellDates 讓日期成 Date。
  workbook = XLSX.read(new Uint8Array(msg.buffer), {
    dense: true,
    cellDates: true,
    raw: false,
  });

  const sheets: SheetInfo[] = [];
  const previews: Record<string, AOA> = {};
  let anyParsed = false;
  for (const name of workbook.SheetNames) {
    const ws = workbook.Sheets[name];
    if (ws) anyParsed = true;
    const ref = ws?.['!ref'];
    if (!ref) {
      sheets.push({ name, rows: 0, cols: 0 });
      previews[name] = [];
      continue;
    }
    const range = XLSX.utils.decode_range(ref);
    const totalRows = range.e.r - range.s.r + 1;
    const totalCols = range.e.c - range.s.c + 1;
    sheets.push({ name, rows: totalRows, cols: totalCols });

    // 只取前 previewRows 列做預覽，避免轉換整張大表。
    const previewRange = {
      s: { r: range.s.r, c: range.s.c },
      e: { r: Math.min(range.e.r, range.s.r + msg.previewRows - 1), c: range.e.c },
    };
    previews[name] = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      range: previewRange,
      defval: null,
      blankrows: true,
      raw: true,
    });
  }
  // 有工作表名稱、卻一個都沒被 SheetJS 解析出來 → 解析失敗（常見於超大／結構複雜的 .xlsx，
  // 例如數十萬列、sheet XML 達數百 MB）。給可行動的提示，而非靜默顯示 0×0 空精靈。
  if (workbook.SheetNames.length > 0 && !anyParsed) {
    throw codedError('xlsxParseFailed');
  }
  post({ type: 'sheets', id: msg.id, sheets, previews });
}

function handleImport(msg: ImportReq): void {
  if (!workbook) throw codedError('noWorkbook');
  const ws = workbook.Sheets[msg.sheetName];
  if (!ws) throw codedError('sheetNotFound', msg.sheetName);

  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: null,
    blankrows: true,
    raw: true,
  });
  post({ type: 'progress', id: msg.id, done: 50, total: 100 });

  const dataRows = aoa.slice(msg.dataStartIndex);
  const { ipc, rowCount } = buildIpc(msg.columns, dataRows);

  post(
    {
      type: 'imported',
      id: msg.id,
      ipc,
      columns: msg.columns.map((c) => ({ name: c.name, type: c.type })),
      rowCount,
    },
    [ipc.buffer],
  );
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  try {
    if (msg.type === 'open') handleOpen(msg);
    else if (msg.type === 'import') handleImport(msg);
  } catch (err) {
    const { code, arg } = (err ?? {}) as { code?: WorkerErrorCode; arg?: string };
    post({ type: 'error', id: msg.id, message: errMsg(err), code, arg });
  }
};
