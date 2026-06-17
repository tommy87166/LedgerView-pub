import type { SnapshotMeta } from '../../types/snapshot';
import { exportTsvText } from './duckdb-copy';
import { getMessages } from '../../i18n';

const HARD_CELL_LIMIT = 2_000_000;
const WARN_CELL_LIMIT = 200_000;

export interface ClipboardCheck {
  ok: boolean;
  needsConfirm: boolean;
  reason?: string;
  cells: number;
}

/** 複製前的大小檢查（以列數×欄數估算）。 */
export function checkClipboardSize(snap: SnapshotMeta): ClipboardCheck {
  const cells = snap.rowCount * Math.max(1, snap.columnCount);
  const m = getMessages();
  if (cells > HARD_CELL_LIMIT) {
    return {
      ok: false,
      needsConfirm: false,
      cells,
      reason: m.snapshot.copyTooLarge(cells.toLocaleString()),
    };
  }
  if (cells > WARN_CELL_LIMIT) {
    return {
      ok: true,
      needsConfirm: true,
      cells,
      reason: m.snapshot.copyWarn,
    };
  }
  return { ok: true, needsConfirm: false, cells };
}

/**
 * 將快照複製為 TSV 到剪貼簿。
 * 注意：呼叫需在使用者手勢鏈內。我們先取好字串再 writeText，避免長任務後失去手勢權限。
 */
export async function copySnapshotTsv(snap: SnapshotMeta): Promise<void> {
  const tsv = await exportTsvText(snap.tableName);
  await navigator.clipboard.writeText(tsv);
}

/** 複製單一儲存格的值到剪貼簿（右鍵選單用；需在使用者手勢鏈內）。 */
export async function copyCellValue(value: unknown): Promise<void> {
  await navigator.clipboard.writeText(value == null ? '' : String(value));
}

/** 複製任意文字到剪貼簿（需在使用者手勢鏈內；長任務後可能失去手勢權限，先取好字串再呼叫）。 */
export async function copyText(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}
