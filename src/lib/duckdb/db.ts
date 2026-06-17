import * as duckdb from '@duckdb/duckdb-wasm';
import { MANUAL_BUNDLES } from './bundles';
import { requestPersistentStorage } from '../opfs/files';
import { getMessages } from '../../i18n';

export interface DuckDBHandle {
  db: duckdb.AsyncDuckDB;
  /** 是否成功以 OPFS 持久化開啟（false = in-memory fallback）。 */
  persistent: boolean;
}

const OPFS_PATH = 'opfs://ledgerview.db';

let handlePromise: Promise<DuckDBHandle> | null = null;

/** 解壓 gzip 後的 ReadableStream 為位元組（抽出便於單測，不含 fetch）。 */
export async function gunzipStream(
  stream: ReadableStream<Uint8Array>,
): Promise<ArrayBuffer> {
  // DecompressionStream 與 pipeThrough 在 TS DOM 型別上有 BufferSource/Uint8Array 落差，
  // 以 ReadableWritablePair 轉型橋接（執行期行為正確）。
  const transform = new DecompressionStream('gzip') as unknown as ReadableWritablePair<
    Uint8Array,
    Uint8Array
  >;
  const decompressed = stream.pipeThrough(transform);
  return new Response(decompressed).arrayBuffer();
}

/** 將位元組包成單塊 ReadableStream（供 maybeGunzip 解壓用）。 */
function streamFromBytes(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

/**
 * 視需要解壓：位元組以 gzip magic（1f 8b）開頭才解壓，否則原樣回傳。
 * 容忍會對 .gz 自動加上 `Content-Encoding: gzip` 的伺服器（如 Vite dev server）——
 * 那種情況瀏覽器 fetch 時已透明解壓，拿到的已是 wasm（magic 00 61 73 6d），不可再解一次，
 * 否則 DecompressionStream 會丟「Failed to Decode Data.」。
 */
export async function maybeGunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (!isGzip) return bytes;
  return new Uint8Array(await gunzipStream(streamFromBytes(bytes)));
}

/**
 * 下載 gzip 壓縮的 wasm、（視需要）解壓後包成 application/wasm 的 blob URL。
 * 用於繞過 Cloudflare Pages 單檔 25MiB 上限：wasm 以 .wasm.gz 儲存（<25MiB），
 * 執行期再交給 DuckDB 實例化。以 magic bytes 偵測是否需解壓，dev/prod 皆適用
 * （見 maybeGunzip：伺服器若已透明解壓 .gz 也不會出錯）。
 */
export async function gunzipToWasmBlobUrl(gzUrl: string): Promise<string> {
  const res = await fetch(gzUrl);
  if (!res.ok) {
    throw new Error(getMessages().errors.wasmLoadFailed(String(res.status), gzUrl));
  }
  const raw = new Uint8Array(await res.arrayBuffer());
  const wasm = await maybeGunzip(raw);
  // 以 new Uint8Array(...) 包裝滿足 BlobPart 型別（同 exporters/duckdb-copy.ts 的慣例）。
  return URL.createObjectURL(new Blob([new Uint8Array(wasm)], { type: 'application/wasm' }));
}

async function instantiate(): Promise<DuckDBHandle> {
  // 請求持久化（豁免儲存壓力下的自動驅逐）；不影響配額。
  const granted = await requestPersistentStorage();
  console.info(
    `OPFS 持久化請求：${granted ? '已授予（persisted）' : '未授予（best-effort，可能被驅逐）'}`,
  );

  const bundle = await duckdb.selectBundle(MANUAL_BUNDLES);
  const worker = new Worker(bundle.mainWorker!);
  const logger = new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING);
  const db = new duckdb.AsyncDuckDB(logger, worker);

  // mainModule 為 gzip 壓縮的 wasm URL，先解壓成 blob URL 再實例化。
  const wasmUrl = await gunzipToWasmBlobUrl(bundle.mainModule);
  try {
    await db.instantiate(wasmUrl, bundle.pthreadWorker);
  } finally {
    // instantiate 完成後 worker 已取得模組，可釋放 blob URL。
    URL.revokeObjectURL(wasmUrl);
  }

  let persistent = false;
  try {
    await db.open({
      path: OPFS_PATH,
      accessMode: duckdb.DuckDBAccessMode.READ_WRITE,
    });
    persistent = true;
  } catch (err) {
    // Safari/Firefox 無 OPFS、第二個分頁已鎖定、或站台資料被清除 → 退回 in-memory。
    console.warn('OPFS 開啟失敗，改用記憶體模式:', err);
    await db.open({ path: ':memory:' });
    persistent = false;
  }

  await loadParquetExtension(db);
  await bootstrapMetaTables(db, persistent);
  return { db, persistent };
}

/**
 * 從「同源」載入 parquet 擴充（read_parquet 需要）。
 *
 * duckdb-wasm 1.32.0（DuckDB 核心 v1.4.3）並未把 parquet reader 靜態編進 wasm，而是首次
 * 綁定 read_parquet 時自 https://extensions.duckdb.org 自動下載。那是對外連線，會被嚴格 CSP
 * （connect-src 'self'）擋下、且不符事務所「不對外連線」需求，失敗時更會冒出
 * 「function signature mismatch」。
 *
 * 解法：把擴充自架在本網域（scripts/prepare-duckdb-extensions.mjs 下載進 public/duckdb/extensions/），
 * 將 custom_extension_repository 指向同源後 INSTALL/LOAD；並關閉 auto-install/auto-load，
 * 確保 DuckDB 永不主動連 extensions.duckdb.org（與 CSP 形成雙重保險，可完全離線）。
 */
async function loadParquetExtension(db: duckdb.AsyncDuckDB): Promise<void> {
  // 同源的擴充庫位址；DuckDB 會自行接上 /v<核心版本>/<平台>/parquet.duckdb_extension.wasm。
  const repo = new URL(`${import.meta.env.BASE_URL}duckdb/extensions`, location.origin).href;
  const conn = await db.connect();
  try {
    // 防外連：任何情況都不主動向公開擴充庫安裝/載入。
    await conn.query(`SET autoinstall_known_extensions=false`);
    await conn.query(`SET autoload_known_extensions=false`);
    await conn.query(`SET custom_extension_repository='${repo.replaceAll("'", "''")}'`);
    await conn.query(`INSTALL parquet`);
    await conn.query(`LOAD parquet`);
  } catch (err) {
    // 擴充未備妥（如建置環境連不到擴充庫）時不讓整個 App 掛掉：CSV／XLSX 仍可用，
    // 開啟 Parquet 才會明確失敗。提示如何補上。
    console.warn(
      'parquet 擴充載入失敗：Parquet 將無法開啟。請在可連 extensions.duckdb.org 的環境執行 ' +
        '`npm run prepare:ext` 把擴充放進 public/duckdb/extensions/ 後重新部署。',
      err,
    );
  } finally {
    await conn.close();
  }
}

/** 建立 LedgerView 的中繼資料表（隨 OPFS 持久化）。 */
async function bootstrapMetaTables(
  db: duckdb.AsyncDuckDB,
  persistent: boolean,
): Promise<void> {
  const conn = await db.connect();
  try {
    if (persistent) {
      // DuckDB-WASM/OPFS 預設等 WAL 累積才落盤；強制每次寫入交易後 checkpoint，
      // 否則分頁卸載時未併入主檔的資料會在重新整理後消失（磁盤模式卻沒資料）。
      await conn.query(`SET checkpoint_threshold = '0KB'`);
    }
    await conn.query(`
      CREATE TABLE IF NOT EXISTS _lv_datasets(
        id VARCHAR PRIMARY KEY,
        table_name VARCHAR,
        display_name VARCHAR,
        source_file VARCHAR,
        source_sheet VARCHAR,
        row_count BIGINT,
        columns_json VARCHAR,
        imported_at TIMESTAMP DEFAULT now(),
        kind VARCHAR DEFAULT 'table',
        source_file_ref VARCHAR
      );
    `);
    // 既有 DB 的欄位遷移（kind / source_file_ref 為 Parquet OPFS view 持久化所需）。
    for (const col of ["kind VARCHAR DEFAULT 'table'", 'source_file_ref VARCHAR']) {
      try {
        await conn.query(`ALTER TABLE _lv_datasets ADD COLUMN IF NOT EXISTS ${col}`);
      } catch {
        /* 舊版 DuckDB 無 IF NOT EXISTS 或欄位已存在則忽略 */
      }
    }
    await conn.query(`
      CREATE TABLE IF NOT EXISTS _lv_snapshots(
        id VARCHAR PRIMARY KEY,
        table_name VARCHAR,
        display_name VARCHAR,
        source_table VARCHAR,
        source_display_name VARCHAR,
        filter_json VARCHAR,
        sort_json VARCHAR,
        filter_desc VARCHAR,
        row_count BIGINT,
        column_count BIGINT,
        created_at TIMESTAMP DEFAULT now()
      );
    `);
  } finally {
    await conn.close();
  }
}

/** 取得（並惰性初始化）DuckDB 單例。 */
export function getDuckDB(): Promise<DuckDBHandle> {
  return (handlePromise ??= instantiate());
}
