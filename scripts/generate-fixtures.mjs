// 產生測試用明細帳範例檔，涵蓋目前支援的匯入管線：
//   CSV(UTF-8 → CTAS)、Parquet(就地查詢 VIEW，含一個大檔)、XLSX/XLS(SheetJS)。
// 已移除 JSON 與 Big5(非 UTF-8 CSV)——這兩種已不再支援。
// 用法：npm run fixtures（或 npm run fixtures:huge 另產生 ~30 GB 超大 Parquet）
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
import * as XLSX from 'xlsx';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'fixtures');
mkdirSync(outDir, { recursive: true });

const ACCOUNTS = [
  '1101 現金',
  '1111 銀行存款',
  '1314 應收帳款',
  '2201 應付帳款',
  '4101 銷貨收入',
  '5101 銷貨成本',
  '6201 薪資支出',
  '6202 租金支出',
];
const DEPTS = ['台北分公司', '台中分公司', '高雄分公司'];

/** DuckDB 端的明細帳 SELECT（中文欄名）。 */
function ledgerSelect(n) {
  const accts = ACCOUNTS.map((a) => `'${a}'`).join(', ');
  const depts = DEPTS.map((d) => `'${d}'`).join(', ');
  return `
    SELECT
      (i + 1)                                                   AS 序號,
      (DATE '2024-01-01' + CAST((i % 365) AS INTEGER))          AS 傳票日期,
      ([${accts}])[(i % 8) + 1]                                 AS 會計科目,
      ([${depts}])[(i % 3) + 1]                                 AS 部門,
      round((random() - 0.4) * 1000000, 2)                      AS 金額,
      'TXN' || lpad(CAST((i + 1) AS VARCHAR), 8, '0')           AS 傳票號碼,
      CASE WHEN i % 5 = 0 THEN '已過帳' ELSE '待審核' END        AS 狀態,
      '備註說明 ' || CAST((i % 100) AS VARCHAR)                  AS 摘要
    FROM range(${n}) t(i)`;
}

async function generateWithDuckDB() {
  const instance = await DuckDBInstance.create(':memory:');
  const conn = await instance.connect();

  const targets = [
    // [輸出路徑, COPY 選項, 列數]
    [`${outDir}/ledger_500k.csv`, 'FORMAT CSV, HEADER', 500_000],
    [`${outDir}/ledger_500k.parquet`, 'FORMAT PARQUET', 500_000],
    // 大 Parquet：手動驗證「就地查詢」相較 CTAS 的記憶體優勢。
    [`${outDir}/ledger_2m.parquet`, 'FORMAT PARQUET', 2_000_000],
  ];
  for (const [path, opts, n] of targets) {
    await conn.run(`COPY (${ledgerSelect(n)}) TO '${path}' (${opts})`);
    console.log('已產生', path, `(${n.toLocaleString()} 列)`);
  }
  conn.closeSync();
}

/** JS 端產生明細帳列（供 Excel 檔，與 DuckDB 版欄位一致）。 */
function ledgerRows(n, startId = 1) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    const id = startId + i;
    const d = new Date(2024, 0, 1 + (i % 365));
    rows.push([
      id,
      d,
      ACCOUNTS[i % 8],
      DEPTS[i % 3],
      Math.round((Math.random() - 0.4) * 1_000_000 * 100) / 100,
      'TXN' + String(id).padStart(8, '0'),
      i % 5 === 0 ? '已過帳' : '待審核',
      '備註說明 ' + (i % 100),
    ]);
  }
  return rows;
}

const HEADER = ['序號', '傳票日期', '會計科目', '部門', '金額', '傳票號碼', '狀態', '摘要'];

function generateXlsx() {
  const wb = XLSX.utils.book_new();

  // 工作表「明細帳」：前置 3 列（公司名／標題／空列）+ 標題列 + 8 萬資料列。
  const main = [
    ['大型會計師事務所'],
    ['明細分類帳　2024 年度'],
    [],
    HEADER,
    ...ledgerRows(80_000),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(main), '明細帳');

  // 工作表「科目表」：小表。
  const accounts = [['科目代碼', '科目名稱'], ...ACCOUNTS.map((a) => a.split(' '))];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(accounts), '科目表');

  // 空白工作表。
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[]]), '空白表');

  XLSX.writeFile(wb, `${outDir}/ledger_multi.xlsx`);
  console.log('已產生', `${outDir}/ledger_multi.xlsx`);
}

function generateXls() {
  const wb = XLSX.utils.book_new();
  const data = [HEADER, ...ledgerRows(50_000)];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(data), '明細帳');
  XLSX.writeFile(wb, `${outDir}/ledger_50k.xls`, { bookType: 'xls' });
  console.log('已產生', `${outDir}/ledger_50k.xls`);
}

/**
 * 超大檔：單一 Parquet（預設約 30 GB），供手動測試：
 *   - 驗證單檔 > 10 GB 軟上限警告與覆寫流程。
 *   - 驗證瀏覽器端 read_parquet 串流讀超大檔（小 row group）。
 * 列數可用 FIXTURE_HUGE_ROWS 覆寫（預設 2.1e9 ≈ 30 GB；實際大小依壓縮率而定）。
 * 注意：需數分鐘 + ~30 GB 磁碟空間；列順序不保證（preserve_insertion_order=false 以控記憶體）。
 */
async function generateHugeParquet() {
  const rows = Number(process.env.FIXTURE_HUGE_ROWS ?? 2_100_000_000);
  const path = `${outDir}/ledger_30g.parquet`;
  const instance = await DuckDBInstance.create(':memory:');
  const conn = await instance.connect();
  await conn.run('SET preserve_insertion_order=false'); // 串流寫出、控記憶體
  if (process.env.FIXTURE_HUGE_MEM) {
    await conn.run(`SET memory_limit='${process.env.FIXTURE_HUGE_MEM}'`);
  }
  console.warn(
    `⚠️  產生超大檔 ${path}：約 ${rows.toLocaleString()} 列、預估 ~30 GB，可能需數分鐘且需足夠磁碟空間…`,
  );
  console.time('huge-parquet');
  await conn.run(`COPY (${ledgerSelect(rows)}) TO '${path}' (FORMAT PARQUET)`);
  console.timeEnd('huge-parquet');
  console.log('已產生', path, `(${rows.toLocaleString()} 列)`);
  conn.closeSync();
}

const HUGE = process.argv.includes('--huge') || process.env.FIXTURE_HUGE === '1';

async function main() {
  console.time('fixtures');
  if (HUGE) {
    await generateHugeParquet();
  } else {
    await generateWithDuckDB();
    generateXlsx();
    generateXls();
  }
  console.timeEnd('fixtures');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
