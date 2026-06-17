import type { DatasetMeta } from '../../types/dataset';
import { registerDataset } from '../datasets/service';
import {
  XlsxWorkerSession,
  ingestXlsxIpc,
} from './xlsx/client';
import { cleanHeaders, inferColumnType } from './xlsx/header-guess';
import type { AOA, ColumnSpec, SheetInfo } from './xlsx/protocol';

/** 由 preview AOA + 標題列索引推導欄位規格（型別預設用抽樣推斷）。 */
export function deriveColumnSpecs(
  preview: AOA,
  headerRowIndex: number,
): ColumnSpec[] {
  const headerRaw = (preview[headerRowIndex] ?? []) as unknown[];
  const names = cleanHeaders(headerRaw);
  const dataStart = headerRowIndex + 1;
  return names.map((name, i) => {
    const samples = preview
      .slice(dataStart, dataStart + 30)
      .map((r) => (r as unknown[])[i]);
    return { name, type: inferColumnType(samples), sourceIndex: i };
  });
}

export interface XlsxSheetPlan {
  sheetName: string;
  headerRowIndex: number;
  columns: ColumnSpec[];
}

/** 以精靈設定匯入單一工作表，並登錄為資料集。 */
export async function importXlsxSheetConfigured(
  session: XlsxWorkerSession,
  file: File,
  sheetCount: number,
  plan: XlsxSheetPlan,
  onProgress?: (done: number, total: number) => void,
): Promise<DatasetMeta> {
  const resp = await session.importSheet(
    plan.sheetName,
    plan.headerRowIndex,
    plan.headerRowIndex + 1,
    plan.columns,
    onProgress,
  );
  const tableName = await ingestXlsxIpc(resp);
  return registerDataset({
    tableName,
    displayName: sheetCount > 1 ? `${file.name}（${plan.sheetName}）` : file.name,
    sourceFile: file.name,
    sourceSheet: plan.sheetName,
  });
}

export type { SheetInfo };
