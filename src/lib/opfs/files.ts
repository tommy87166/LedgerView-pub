// OPFS 檔案工具:把大型 Parquet 複製進 OPFS,讓 DuckDB 以 sync access handle 隨機讀(快很多),
// 並隨 OPFS 持久化(重開瀏覽器仍在)。

const PARQUET_DIR = 'parquets';

async function getDir(create: boolean): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(PARQUET_DIR, { create });
}

/** 串流複製 File 進 OPFS,逐塊回報已寫位元組(供進度條)。 */
export async function copyFileToOpfs(
  file: File,
  name: string,
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const dir = await getDir(true);
  const handle = await dir.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  const total = file.size;
  let done = 0;
  const reader = file.stream().getReader();
  try {
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      await writable.write(value);
      done += value.byteLength;
      onProgress?.(done, total);
    }
    await writable.close();
  } catch (err) {
    try {
      await writable.abort();
    } catch {
      /* ignore */
    }
    throw err;
  }
}

/** 取得 OPFS parquet 檔的 handle（供 registerFileHandle / 重新註冊；不存在則 throw）。 */
export async function getOpfsParquetHandle(name: string): Promise<FileSystemFileHandle> {
  const dir = await getDir(false);
  return dir.getFileHandle(name, { create: false });
}

/** 刪除 OPFS parquet 檔（釋放空間）。 */
export async function removeOpfsFile(name: string): Promise<void> {
  try {
    const dir = await getDir(false);
    await dir.removeEntry(name);
  } catch {
    /* 不存在則忽略 */
  }
}

/** 估算 OPFS 可用空間（bytes）。 */
export async function estimateAvailable(): Promise<number> {
  if (navigator.storage?.estimate) {
    const e = await navigator.storage.estimate();
    return Math.max(0, (e.quota ?? 0) - (e.usage ?? 0));
  }
  return Number.POSITIVE_INFINITY; // 無法估算則不擋
}

/** 向瀏覽器請求持久化儲存（豁免自動驅逐）。回傳是否為 persisted。best-effort、不增加配額。 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted?.()) return true; // 已是 persisted
    return await navigator.storage.persist(); // 請求（部分瀏覽器可能跳提示）
  } catch {
    return false;
  }
}
