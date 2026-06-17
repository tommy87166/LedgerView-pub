import type { SnapshotMeta } from '../../types/snapshot';
import { exportCsv, exportParquet } from './duckdb-copy';
import { exportXlsx } from './xlsx-export';
import { downloadBlob, timestampedName } from './download';
import { makeZip, type ZipEntry } from './zip';

export type ExportFormat = 'csv' | 'xlsx' | 'parquet';

const EXT: Record<ExportFormat, string> = {
  csv: 'csv',
  xlsx: 'xlsx',
  parquet: 'parquet',
};

async function snapshotToBlob(snap: SnapshotMeta, format: ExportFormat): Promise<Blob> {
  switch (format) {
    case 'csv':
      return exportCsv(snap.tableName);
    case 'parquet':
      return exportParquet(snap.tableName);
    case 'xlsx':
      return exportXlsx(snap.tableName, snap.rowCount, snap.displayName);
  }
}

/** 下載單一快照為指定格式。 */
export async function downloadSnapshot(
  snap: SnapshotMeta,
  format: ExportFormat,
): Promise<void> {
  const blob = await snapshotToBlob(snap, format);
  downloadBlob(blob, timestampedName(snap.displayName, EXT[format]));
}

/** 批次下載多個快照，打包成單一 ZIP。 */
export async function downloadSnapshotsZip(
  snaps: SnapshotMeta[],
  format: ExportFormat,
): Promise<void> {
  const entries: ZipEntry[] = [];
  const used = new Set<string>();
  for (const snap of snaps) {
    const blob = await snapshotToBlob(snap, format);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let name = timestampedName(snap.displayName, EXT[format]);
    // 避免 ZIP 內檔名衝突。
    let n = 1;
    while (used.has(name)) name = timestampedName(`${snap.displayName}_${++n}`, EXT[format]);
    used.add(name);
    entries.push({ name, bytes });
  }
  const zipBlob = await makeZip(entries);
  downloadBlob(zipBlob, timestampedName('snapshots', 'zip'));
}
