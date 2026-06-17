// 把 SQLite 資料庫或大型 Excel 轉成「適合瀏覽器」的 Parquet（小 row group）。
// 為什麼：瀏覽器內 SheetJS 無法解析超大 .xlsx（數十萬列會 0×0）；超大資料也適合先轉
// Parquet 再用 LedgerView 就地查詢。桌面端 DuckDB（@duckdb/node-api）離線即可讀
// SQLite（sqlite 擴充）與 Excel（excel 擴充）。
//
// 用法：
//   npm run to-parquet -- <input.sqlite|.xlsx> [outDir] [--typed] [--row-group-size 100000]
//
// 範例：
//   npm run to-parquet -- fixtures/ledger.sqlite
//   npm run to-parquet -- "fixtures/明細分類帳_2025.xlsx" ./out
import { mkdirSync } from 'node:fs';
import { resolve, basename, dirname, extname, join } from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';

function parseArgs(argv) {
  const pos = [];
  const opt = { typed: false, rowGroupSize: 100000 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--typed') opt.typed = true;
    else if (a === '--row-group-size') opt.rowGroupSize = Number(argv[++i]);
    else pos.push(a);
  }
  return { input: pos[0], outDir: pos[1], ...opt };
}

const sqlStr = (s) => `'${String(s).replaceAll("'", "''")}'`;
const qId = (s) => `"${String(s).replaceAll('"', '""')}"`;

async function rows(conn, sql) {
  const r = await conn.runAndReadAll(sql);
  return r.getRowObjects();
}

/** SQLite → 每個資料表一個 Parquet。 */
async function convertSqlite(conn, inPath, out, rgs) {
  await conn.run('INSTALL sqlite');
  await conn.run('LOAD sqlite');
  await conn.run(`ATTACH ${sqlStr(inPath)} AS src (TYPE SQLITE)`);
  const tables = await rows(
    conn,
    `SELECT name FROM sqlite_master WHERE type='table' ORDER BY name`,
  );
  if (!tables.length) throw new Error('SQLite 中找不到任何資料表');
  console.log(`找到 ${tables.length} 個資料表。`);
  for (const { name } of tables) {
    const outPath = join(out, `${name}.parquet`);
    console.time(`  ${name}`);
    await conn.run(
      `COPY (SELECT * FROM src.${qId(name)}) TO ${sqlStr(outPath)} ` +
        `(FORMAT PARQUET, ROW_GROUP_SIZE ${rgs})`,
    );
    const cnt = await rows(conn, `SELECT count(*)::BIGINT AS n FROM src.${qId(name)}`);
    console.timeEnd(`  ${name}`);
    console.log(`  已產生 ${outPath}（${Number(cnt[0].n).toLocaleString()} 列）`);
  }
}

/** Excel(.xlsx/.xls) → 單一 Parquet。預設 all_varchar（避開髒資料型別錯）；--typed 改自動型別。 */
async function convertExcel(conn, inPath, out, rgs, typed) {
  await conn.run('INSTALL excel');
  await conn.run('LOAD excel');
  const base = basename(inPath).replace(/\.(xlsx|xls)$/i, '');
  const outPath = join(out, `${base}.parquet`);
  const read = (allVarchar) =>
    `read_xlsx(${sqlStr(inPath)}${allVarchar ? ', all_varchar=true' : ''})`;
  const copyTo = (src) =>
    `COPY (SELECT * FROM ${src}) TO ${sqlStr(outPath)} (FORMAT PARQUET, ROW_GROUP_SIZE ${rgs})`;

  console.log(
    typed
      ? '以自動型別推斷讀取（失敗會自動退回 all_varchar）…'
      : '以 all_varchar 讀取（全部欄位當文字，避開髒資料型別錯；乾淨檔可加 --typed）…',
  );
  console.time('  完成');
  try {
    await conn.run(copyTo(read(!typed)));
  } catch (err) {
    if (!typed) throw err;
    console.warn('  型別推斷失敗，改用 all_varchar 重試：', err.message);
    await conn.run(copyTo(read(true)));
  }
  console.timeEnd('  完成');
  const cnt = await rows(conn, `SELECT count(*)::BIGINT AS n FROM read_parquet(${sqlStr(outPath)})`);
  console.log(`  已產生 ${outPath}（${Number(cnt[0].n).toLocaleString()} 列）`);
}

async function main() {
  const { input, outDir, typed, rowGroupSize } = parseArgs(process.argv.slice(2));
  if (!input) {
    console.error(
      '用法: npm run to-parquet -- <input.sqlite|.xlsx> [outDir] [--typed] [--row-group-size N]',
    );
    process.exit(1);
  }
  const inPath = resolve(input);
  const out = resolve(outDir || dirname(inPath));
  mkdirSync(out, { recursive: true });
  const rgs = Math.max(1, Math.trunc(rowGroupSize));
  const ext = extname(inPath).toLowerCase();

  const inst = await DuckDBInstance.create(':memory:');
  const conn = await inst.connect();
  try {
    console.log(`來源: ${inPath}`);
    if (ext === '.sqlite' || ext === '.db' || ext === '.sqlite3') {
      await convertSqlite(conn, inPath, out, rgs);
    } else if (ext === '.xlsx' || ext === '.xls') {
      await convertExcel(conn, inPath, out, rgs, typed);
    } else {
      throw new Error(`不支援的副檔名：${ext}（支援 .sqlite/.db/.sqlite3、.xlsx/.xls）`);
    }
    console.log(`\n→ 已輸出到 ${out}/  (把產出的 .parquet 丟進 LedgerView 即可)`);
  } finally {
    conn.closeSync();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
