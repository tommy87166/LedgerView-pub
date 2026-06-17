import type { FileFormat } from './detect';

const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

/**
 * 各格式的「建議檔案大小上限」（軟警告門檻；超過時提示但仍可繼續）。
 * - CSV：走 CTAS 具現化，受 wasm 記憶體限制（記憶體模式瀏覽器約 1–1.5GB）。
 * - XLSX/XLS：SheetJS 全解析，峰值為檔案數倍，OOM 風險高。
 * - Parquet：就地查詢（串流模式），不具現化 → 門檻可高；大檔僅極端操作（大排序/高基數 DISTINCT）才吃力。
 */
export const FORMAT_LIMITS: Partial<Record<FileFormat, number>> = {
  csv: 1 * GB,
  xlsx: 100 * MB,
  xls: 100 * MB,
  parquet: 10 * GB,
};

/** 顯示用的人類可讀大小。 */
export function humanSize(bytes: number): string {
  if (bytes >= GB) return `${(bytes / GB).toFixed(bytes >= 10 * GB ? 0 : 1)} GB`;
  if (bytes >= MB) return `${Math.round(bytes / MB)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

/** 取得某格式的上限（無設定則回 undefined，代表不警告）。 */
export function limitFor(format: FileFormat): number | undefined {
  return FORMAT_LIMITS[format];
}
