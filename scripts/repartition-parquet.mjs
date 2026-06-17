// 把一個 Parquet 重新分割成「適合瀏覽器」的小 row group、必要時切成多個小檔。
// 解決:超大 row group 會讓瀏覽器內 DuckDB 讀一組就撞 4GB；切小後即可在 LedgerView 順利開啟。
//
// 用法:
//   npm run repartition -- <input.parquet> [outDir] \
//        [--rows-per-group 100000] [--file-size 512MB] [--where "金額 > 0"]
//
// 範例:
//   npm run repartition -- big.parquet ./out --rows-per-group 100000 --file-size 256MB
import { mkdirSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';

function parseArgs(argv) {
  const pos = [];
  const opt = { rowsPerGroup: 100000, fileSize: '512MB', where: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--rows-per-group') opt.rowsPerGroup = Number(argv[++i]);
    else if (a === '--file-size') opt.fileSize = argv[++i];
    else if (a === '--where') opt.where = argv[++i];
    else pos.push(a);
  }
  return { input: pos[0], outDir: pos[1], ...opt };
}

const sqlStr = (s) => `'${String(s).replaceAll("'", "''")}'`;

async function rows(conn, sql) {
  const r = await conn.runAndReadAll(sql);
  return r.getRowObjects();
}

async function describeParquet(conn, label, glob) {
  const meta = await rows(
    conn,
    `SELECT sum(num_rows)::BIGINT AS rows, count(*)::BIGINT AS files
       FROM parquet_file_metadata(${sqlStr(glob)})`,
  );
  const rg = await rows(
    conn,
    `SELECT count(*)::BIGINT AS groups, max(row_group_num_rows)::BIGINT AS max_rg
       FROM parquet_metadata(${sqlStr(glob)})`,
  );
  console.log(
    `  ${label}: ${Number(meta[0].rows).toLocaleString()} 列、${Number(meta[0].files)} 檔、` +
      `${Number(rg[0].groups)} 個 row group(最大一組 ${Number(rg[0].max_rg).toLocaleString()} 列)`,
  );
}

async function main() {
  const { input, outDir, rowsPerGroup, fileSize, where } = parseArgs(process.argv.slice(2));
  if (!input) {
    console.error('用法: npm run repartition -- <input.parquet> [outDir] [--rows-per-group N] [--file-size SIZE] [--where "..."]');
    process.exit(1);
  }
  const inPath = resolve(input);
  const out = resolve(outDir || `${basename(input).replace(/\.parquet$/i, '')}_repartitioned`);
  mkdirSync(out, { recursive: true });

  const inst = await DuckDBInstance.create(':memory:');
  const conn = await inst.connect();

  console.log('來源:');
  await describeParquet(conn, '輸入', inPath);

  const whereClause = where ? ` WHERE ${where}` : '';
  console.log(`\n重新分割中(每組 ${rowsPerGroup.toLocaleString()} 列、每檔上限 ${fileSize})…`);
  console.time('  完成');
  await conn.run(
    `COPY (SELECT * FROM read_parquet(${sqlStr(inPath)})${whereClause})
       TO ${sqlStr(out)}
       (FORMAT PARQUET, ROW_GROUP_SIZE ${Math.trunc(rowsPerGroup)}, FILE_SIZE_BYTES ${sqlStr(fileSize)})`,
  );
  console.timeEnd('  完成');

  console.log('\n輸出:');
  await describeParquet(conn, '結果', `${out}/*.parquet`);
  console.log(`\n→ 已輸出到 ${out}/  (把裡面的檔丟進 LedgerView 即可)`);
  conn.closeSync();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
