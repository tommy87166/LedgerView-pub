import * as duckdb from '@duckdb/duckdb-wasm';
// worker 檔 < 1MB，維持 ?url 由 Vite 打包；wasm 太大（>25MiB）不能進 dist，改走
// public/duckdb/*.wasm.gz（由 scripts/prepare-duckdb-wasm.mjs 產生），執行期解壓。
import mvp_worker from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url';
import eh_worker from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url';

// 與 package.json 的 @duckdb/duckdb-wasm pin 同步；升級時一併更新（用於快取破壞）。
const DUCKDB_WASM_VERSION = '1.32.0';

// 以 BASE_URL 組路徑，支援部署在子路徑。
const base = import.meta.env.BASE_URL;
const wasmUrl = (name: string) =>
  `${base}duckdb/${name}.wasm.gz?v=${DUCKDB_WASM_VERSION}`;

// 只用非 COI 的 mvp/eh bundle：不需 SharedArrayBuffer，故不需 COOP/COEP header，
// 可部署為純靜態網站。mainModule 指向 gzip 壓縮的 wasm（執行期由 db.ts 解壓）。
export const MANUAL_BUNDLES: duckdb.DuckDBBundles = {
  mvp: { mainModule: wasmUrl('duckdb-mvp'), mainWorker: mvp_worker },
  eh: { mainModule: wasmUrl('duckdb-eh'), mainWorker: eh_worker },
};
