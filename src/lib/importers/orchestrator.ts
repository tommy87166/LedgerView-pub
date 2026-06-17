import type { DatasetMeta } from '../../types/dataset';
import { registerDataset } from '../datasets/service';
import { detectFormat, readHead, type FileFormat } from './detect';
import { importCsv } from './csv';
import { importParquetView } from './parquet';
import {
  XlsxWorkerSession,
  ingestXlsxIpc,
} from './xlsx/client';
import { cleanHeaders, guessHeaderRow, inferColumnType } from './xlsx/header-guess';
import type { ColumnSpec } from './xlsx/protocol';
import { getMessages } from '../../i18n';

export interface ImportHooks {
  onProgress?: (read: number, total: number) => void;
  onInfo?: (msg: string) => void;
}

/** 偵測檔案格式（供 UI 決定是否需要精靈）。 */
export async function detectFileFormat(file: File): Promise<FileFormat> {
  const head = await readHead(file);
  return detectFormat(file.name, head);
}

/**
 * 以預設設定匯入任意支援格式的檔案，回傳已登錄的 DatasetMeta。
 * （進階設定如工作表選擇、標題列、編碼覆寫由匯入精靈提供，會呼叫更底層的函式。）
 */
export async function importAnyFile(
  file: File,
  hooks?: ImportHooks,
): Promise<DatasetMeta> {
  const head = await readHead(file);
  const format = detectFormat(file.name, head);

  switch (format) {
    case 'csv': {
      // 僅支援 UTF-8；非 UTF-8 由 useImportManager 在偵測階段攔下。
      const tableName = await importCsv(file);
      return registerDataset({
        tableName,
        displayName: file.name,
        sourceFile: file.name,
      });
    }
    case 'parquet': {
      // 就地查詢（Parquet 串流模式）：建 VIEW、不具現化。
      // OPFS 模式 → 複製進 OPFS、持久化；記憶體模式 → FileReader session-only。
      const { viewName, fileRef, persisted } = await importParquetView(file);
      return registerDataset({
        tableName: viewName,
        kind: 'view',
        sourceFileRef: fileRef,
        persisted,
        displayName: file.name,
        sourceFile: file.name,
      });
    }
    case 'xlsx':
    case 'xls': {
      return importXlsxDefault(file, hooks);
    }
    default:
      throw new Error(getMessages().import.unsupportedFormat(file.name));
  }
}

/** XLSX/XLS 預設匯入：取第一個非空工作表、猜測標題列、推斷型別。 */
async function importXlsxDefault(
  file: File,
  hooks?: ImportHooks,
): Promise<DatasetMeta> {
  const session = new XlsxWorkerSession();
  try {
    const buffer = await file.arrayBuffer();
    const { sheets, previews } = await session.open(buffer);
    const sheet = sheets.find((s) => s.rows > 0) ?? sheets[0];
    if (!sheet) throw new Error(getMessages().errors.emptyWorkbook);

    const preview = previews[sheet.name] ?? [];
    const headerRowIndex = guessHeaderRow(preview);
    const headerRaw = (preview[headerRowIndex] ?? []) as unknown[];
    const names = cleanHeaders(headerRaw);
    const dataStartIndex = headerRowIndex + 1;

    const columns: ColumnSpec[] = names.map((name, i) => {
      const samples = preview
        .slice(dataStartIndex, dataStartIndex + 30)
        .map((r) => (r as unknown[])[i]);
      return { name, type: inferColumnType(samples), sourceIndex: i };
    });

    hooks?.onProgress?.(10, 100);
    const resp = await session.importSheet(
      sheet.name,
      headerRowIndex,
      dataStartIndex,
      columns,
      (done, total) => hooks?.onProgress?.(done, total),
    );
    const tableName = await ingestXlsxIpc(resp);
    return registerDataset({
      tableName,
      displayName: sheets.length > 1 ? `${file.name}（${sheet.name}）` : file.name,
      sourceFile: file.name,
      sourceSheet: sheet.name,
    });
  } finally {
    session.dispose();
  }
}
