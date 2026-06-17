// 自架 DuckDB 擴充：把 parquet（read_parquet 用）擴充下載進 public/duckdb/extensions/，
// 讓執行期能從「同源」載入，而非預設的第三方 https://extensions.duckdb.org。
// 這樣才能在嚴格 CSP（connect-src 'self'）與完全離線/內網環境下開啟 Parquet，且不對外連線。
//
// 執行期由 src/lib/duckdb/db.ts 以 `SET custom_extension_repository='<同源>/duckdb/extensions'`
// + `INSTALL parquet; LOAD parquet;` 載入。DuckDB 會自行接上 `/v<核心版本>/<平台>/<名稱>.duckdb_extension.wasm`，
// 故此處的目錄結構必須與 extensions.duckdb.org 一致。
//
// 供應鏈安全：每個擴充都以「固定的 SHA256」驗證（見 EXPECTED_SHA256）。下載或既有檔的雜湊
// 與固定值不符即視為失敗並刪除——避免擴充被竄改或版本漂移悄悄混入正式產物。
//
// 在 npm 的 prebuild / predev 自動執行；產生物 gitignore（public/duckdb/）。
// 下載需可連 extensions.duckdb.org（一次性）；連不到時印出提示但不讓建置失敗。
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import https from 'node:https';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const outRoot = join(root, 'public', 'duckdb', 'extensions');

// DuckDB「核心」版本（非 @duckdb/duckdb-wasm 的 npm 版號）。擴充 URL 走此版本：
// extensions.duckdb.org/v<核心版本>/<平台>/<名稱>.duckdb_extension.wasm
// 升級 @duckdb/duckdb-wasm 時務必同步更新（可在瀏覽器 console 執行 `SELECT version()` 取得，
// 或看載入失敗時 console 印出的 extensions.duckdb.org URL）；同時更新下方 EXPECTED_SHA256。
const DUCKDB_VERSION = 'v1.4.3';

// 兩個 wasm 平台都備：selectBundle 多會選 eh，少數舊瀏覽器走 mvp。
const PLATFORMS = ['wasm_eh', 'wasm_mvp'];
const EXTENSIONS = ['parquet'];

const BASE = 'https://extensions.duckdb.org';

// 固定雜湊（key = `<版本>/<平台>/<擴充>`，value = 小寫 hex 的 sha256）。
// 升級版本或新增擴充時更新此表：先把對應值設為 ''，跑一次本腳本，它會印出實際雜湊；
// 確認來源無誤後把印出的值貼回這裡固定。值為 '' = 尚未固定（會放行但標示「未驗證」）。
const EXPECTED_SHA256 = {
  'v1.4.3/wasm_eh/parquet': '22765c8f7dc741cda2b571a66ac7bb355295d7d69a6c37e5315b265672984f55',
  'v1.4.3/wasm_mvp/parquet': '0785c6c95d003eff4faa7b3b4b660f02c9c92f6d68d135ddf330d42e3a650600',
};

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

/** 下載 URL 的「原始位元組」寫入 dest（不做透明解壓——擴充本身是 gzip 壓縮的 payload，
 *  由 DuckDB 載入時自行解壓）。處理單次 301/302 轉址。 */
function download(url, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        const { statusCode, headers } = res;
        if (statusCode === 301 || statusCode === 302) {
          res.resume();
          if (redirects > 3 || !headers.location) {
            reject(new Error(`過多轉址：${url}`));
            return;
          }
          resolve(download(new URL(headers.location, url).href, dest, redirects + 1));
          return;
        }
        if (statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${statusCode}：${url}`));
          return;
        }
        const file = createWriteStream(dest);
        res.pipe(file);
        file.on('finish', () => file.close(() => resolve()));
        file.on('error', reject);
      })
      .on('error', reject);
  });
}

/** 驗證雜湊。回傳 'ok' | 'unpinned'（未固定，已印出）| 'mismatch'。mismatch 時刪檔。 */
function verify(key, path) {
  const actual = sha256File(path);
  const expected = EXPECTED_SHA256[key];
  if (!expected) {
    console.warn(`  ⚠ ${key} 尚未固定 SHA256，請將以下值填入 EXPECTED_SHA256：\n      ${actual}`);
    return 'unpinned';
  }
  if (actual !== expected) {
    rmSync(path, { force: true });
    console.error(`  ✗ ${key} SHA256 不符！\n      預期 ${expected}\n      實得 ${actual}（已刪除）`);
    return 'mismatch';
  }
  return 'ok';
}

let pinnedOk = 0;
let unpinned = 0;
let mismatch = 0;
let netFailed = 0;

for (const ext of EXTENSIONS) {
  for (const platform of PLATFORMS) {
    const key = `${DUCKDB_VERSION}/${platform}/${ext}`;
    const dir = join(outRoot, DUCKDB_VERSION, platform);
    const dest = join(dir, `${ext}.duckdb_extension.wasm`);

    // 既有檔也要驗證（避免快取了被竄改/錯版的檔）。雜湊符合就不重抓。
    if (existsSync(dest) && statSync(dest).size > 0) {
      const r = verify(key, dest);
      if (r === 'ok') pinnedOk++;
      else if (r === 'unpinned') unpinned++;
      // mismatch：落到下方重新下載
      if (r !== 'mismatch') continue;
    }

    mkdirSync(dir, { recursive: true });
    const url = `${BASE}/${key.replace(`/${ext}`, '')}/${ext}.duckdb_extension.wasm`;
    try {
      await download(url, dest);
      const r = verify(key, dest);
      if (r === 'ok') {
        console.log(`  ✓ ${ext} (${platform})`);
        pinnedOk++;
      } else if (r === 'unpinned') {
        unpinned++;
      } else {
        mismatch++;
      }
    } catch (err) {
      netFailed++;
      console.warn(`  ✗ 無法下載 ${ext} (${platform})：${err.message}`);
    }
  }
}

// SHA256 不符屬安全事件：直接讓建置失敗（不可放行被竄改/錯版的擴充）。
if (mismatch > 0) {
  console.error(`\n[duckdb-extensions] 有 ${mismatch} 個擴充 SHA256 驗證失敗，已中止。`);
  process.exit(1);
}
if (netFailed > 0) {
  console.warn(
    `\n[duckdb-extensions] 有 ${netFailed} 個擴充未取得。建置會繼續，但在此環境下 Parquet 將無法開啟。\n` +
      `請在「可連 ${BASE}」的環境執行一次 \`npm run prepare:ext\`，把擴充放進 public/duckdb/extensions/，再部署。`,
  );
}
if (unpinned > 0) {
  console.warn(
    `\n[duckdb-extensions] 有 ${unpinned} 個擴充尚未固定 SHA256（見上方印出的值）。為求供應鏈安全，請填入 EXPECTED_SHA256 後再部署。`,
  );
}
if (mismatch === 0 && netFailed === 0 && unpinned === 0) {
  console.log(`已備妥並驗證 DuckDB 擴充（${DUCKDB_VERSION}）：${EXTENSIONS.join(', ')} × ${PLATFORMS.join(', ')}`);
}
