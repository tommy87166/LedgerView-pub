// 將 DuckDB 的 wasm 壓成 gzip 放進 public/duckdb/，讓單檔 < Cloudflare Pages 的 25 MiB 上限。
// 執行期由 src/lib/duckdb/db.ts 以 DecompressionStream('gzip') 解壓後實例化。
// 在 npm 的 prebuild / predev 自動執行；產生物 gitignore，每次由 pinned 版本重新產生。
import { gzipSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const distSrc = join(root, 'node_modules', '@duckdb', 'duckdb-wasm', 'dist');
const outDir = join(root, 'public', 'duckdb');

// 用 fs 直接讀版本（package exports 不開放 ./package.json 子路徑）。
const version = JSON.parse(
  readFileSync(join(root, 'node_modules', '@duckdb', 'duckdb-wasm', 'package.json'), 'utf8'),
).version;

mkdirSync(outDir, { recursive: true });

const files = ['duckdb-eh.wasm', 'duckdb-mvp.wasm'];
for (const name of files) {
  const src = readFileSync(join(distSrc, name));
  const gz = gzipSync(src, { level: 9 });
  writeFileSync(join(outDir, `${name}.gz`), gz);
  const mib = (n) => (n / 1024 / 1024).toFixed(1);
  console.log(`  ${name}: ${mib(src.length)} MiB → ${mib(gz.length)} MiB (gz)`);
}
console.log(`已產生 public/duckdb/*.wasm.gz（duckdb-wasm ${version}）`);
