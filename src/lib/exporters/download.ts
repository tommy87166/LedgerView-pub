import { sanitizeFileName } from '../util/ids';

/** 觸發瀏覽器下載一個 Blob。 */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // 延遲釋放，確保下載已開始。
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** 產生帶時間戳的匯出檔名：{name}_{yyyyMMdd_HHmm}.{ext} */
export function timestampedName(name: string, ext: string): string {
  const d = new Date();
  const stamp =
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_` +
    `${pad(d.getHours())}${pad(d.getMinutes())}`;
  return `${sanitizeFileName(name)}_${stamp}.${ext}`;
}
