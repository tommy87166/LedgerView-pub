import * as duckdb from '@duckdb/duckdb-wasm';
import { getDuckDB } from '../duckdb/db';

/**
 * 以 BROWSER_FILEREADER 協定註冊本地 File：DuckDB 會延遲分塊讀取，不會把整個檔案
 * 複製進 WASM 記憶體。適用 UTF-8 的 CSV/JSON 與 Parquet。
 */
export async function registerFile(name: string, file: File): Promise<void> {
  const { db } = await getDuckDB();
  await db.registerFileHandle(
    name,
    file,
    duckdb.DuckDBDataProtocol.BROWSER_FILEREADER,
    true,
  );
}

/** 以記憶體緩衝註冊（轉碼後的內容；會佔記憶體，僅在無 OPFS 時使用）。 */
export async function registerBuffer(name: string, buffer: Uint8Array): Promise<void> {
  const { db } = await getDuckDB();
  await db.registerFileBuffer(name, buffer);
}

/**
 * 以 BROWSER_FSACCESS 協定註冊 OPFS 檔案 handle：DuckDB 以 sync access handle 做
 * 高效隨機讀（適合 Parquet 在大檔裡到處 seek）。
 */
export async function registerOpfsFile(
  name: string,
  handle: FileSystemFileHandle,
): Promise<void> {
  const { db } = await getDuckDB();
  await db.registerFileHandle(
    name,
    handle,
    duckdb.DuckDBDataProtocol.BROWSER_FSACCESS,
    true,
  );
}

/** 解除註冊（釋放資源）。 */
export async function dropFile(name: string): Promise<void> {
  const { db } = await getDuckDB();
  try {
    await db.dropFile(name);
  } catch {
    // 已不存在則忽略。
  }
}
