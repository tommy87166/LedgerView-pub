// 以真實 DuckDB 引擎（@duckdb/node-api）驗證 SQL builder 產生的查詢能正確執行。
// 這涵蓋瀏覽器版無法用單元測試覆蓋的「SQL 語意正確性」風險。
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DuckDBInstance, type DuckDBConnection } from '@duckdb/node-api';
import type { ColumnMeta } from '../../types/dataset';
import type { FilterModel } from '../../types/filters';
import {
  buildCountQuery,
  buildDistinctQuery,
  buildPageQuery,
  buildSnapshotQuery,
} from './builder';

const cols: ColumnMeta[] = [
  { name: '科目', duckdbType: 'VARCHAR', displayType: 'text' },
  { name: '金額', duckdbType: 'BIGINT', displayType: 'number' },
  { name: '傳票日期', duckdbType: 'DATE', displayType: 'date' },
  { name: '已對帳', duckdbType: 'BOOLEAN', displayType: 'boolean' },
];

let conn: DuckDBConnection;

beforeAll(async () => {
  const inst = await DuckDBInstance.create(':memory:');
  conn = await inst.connect();
  await conn.run(`
    CREATE TABLE t (科目 VARCHAR, 金額 BIGINT, 傳票日期 DATE, 已對帳 BOOLEAN);
    INSERT INTO t VALUES
      ('現金',        1000, DATE '2024-01-05', true),
      ('銀行存款',   50000, DATE '2024-02-10', false),
      ('銀行存款',  120000, DATE '2024-03-15', true),
      ('應收帳款',   30000, DATE '2024-01-20', NULL),
      ('銷貨收入',  999999, DATE '2024-06-30', false),
      (NULL,            0, DATE '2024-01-01', NULL),
      ('現金',        2500, DATE '2024-05-05', true);
  `);
});

afterAll(() => {
  conn?.closeSync();
});

async function rows(sql: string): Promise<Record<string, unknown>[]> {
  const reader = await conn.runAndReadAll(sql);
  return reader.getRowObjects() as Record<string, unknown>[];
}

async function count(fm: FilterModel): Promise<number> {
  const r = await rows(buildCountQuery('t', cols, fm));
  return Number(r[0].n);
}

describe('SQL builder × 真實 DuckDB', () => {
  it('contains 文字篩選（ILIKE）', async () => {
    expect(await count({ 科目: { filterType: 'text', type: 'contains', filter: '銀行' } })).toBe(2);
  });

  it('contains 注入字串不會破壞查詢且無誤命中', async () => {
    expect(
      await count({ 科目: { filterType: 'text', type: 'contains', filter: "' OR '1'='1" } }),
    ).toBe(0);
  });

  it('數字 greaterThan', async () => {
    expect(await count({ 金額: { filterType: 'number', type: 'greaterThan', filter: 30000 } })).toBe(
      3,
    );
  });

  it('數字 inRange 含端點（BETWEEN 含 1000 與 50000）', async () => {
    // 命中 1000、2500、30000、50000 共 4 列，驗證端點包含。
    expect(
      await count({
        金額: { filterType: 'number', type: 'inRange', filter: 1000, filterTo: 50000 },
      }),
    ).toBe(4);
  });

  it('日期 inRange 以 ::DATE 比較', async () => {
    expect(
      await count({
        傳票日期: {
          filterType: 'date',
          type: 'inRange',
          dateFrom: '2024-01-01',
          dateTo: '2024-01-31',
        },
      }),
    ).toBe(3);
  });

  it('複合 AND 條件', async () => {
    const fm: FilterModel = {
      金額: {
        filterType: 'number',
        operator: 'AND',
        conditions: [
          { filterType: 'number', type: 'greaterThan', filter: 1000 },
          { filterType: 'number', type: 'lessThanOrEqual', filter: 120000 },
        ],
      },
    };
    // >1000 且 ≤120000：命中 2500、30000、50000、120000 共 4 列。
    expect(await count(fm)).toBe(4);
  });

  it('複合 OR 文字條件（開頭為 OR 結尾為）', async () => {
    const fm: FilterModel = {
      科目: {
        filterType: 'text',
        operator: 'OR',
        conditions: [
          { filterType: 'text', type: 'startsWith', filter: '銀' },
          { filterType: 'text', type: 'endsWith', filter: '入' },
        ],
      },
    };
    // 開頭「銀」：銀行存款×2；結尾「入」：銷貨收入×1 → OR 共 3 列。
    expect(await count(fm)).toBe(3);
  });

  it('set 勾選篩選（含空白）', async () => {
    expect(
      await count({
        科目: { filterType: 'set', values: ['現金'], includeBlanks: true },
      }),
    ).toBe(3); // 2 現金 + 1 NULL
  });

  it('blank 文字篩選命中 NULL', async () => {
    expect(await count({ 科目: { filterType: 'text', type: 'blank' } })).toBe(1);
  });

  it('boolean set 勾選 true（清單模式）', async () => {
    expect(
      await count({
        已對帳: { filterType: 'set', values: ['true'], includeBlanks: false },
      }),
    ).toBe(3);
  });

  it('boolean set 只勾「(空白)」命中 NULL，且不含 = \'\' 轉型錯誤', async () => {
    const fm: FilterModel = {
      已對帳: { filterType: 'set', values: [], includeBlanks: true },
    };
    // 非文字欄的空白條件只應產生 IS NULL（不得有 = ''）。
    expect(buildCountQuery('t', cols, fm)).not.toContain("= ''");
    expect(await count(fm)).toBe(2);
  });

  it('boolean set 勾 false ＋（空白）命中 false 與 NULL', async () => {
    expect(
      await count({
        已對帳: { filterType: 'set', values: ['false'], includeBlanks: true },
      }),
    ).toBe(4); // 2 false + 2 NULL
  });

  it('分頁查詢：ORDER BY 金額 DESC，日期輸出為字串', async () => {
    const sql = buildPageQuery({
      tableName: 't',
      columns: cols,
      filterModel: {},
      sortModel: [{ colId: '金額', sort: 'desc' }],
      startRow: 0,
      endRow: 3,
    });
    const r = await rows(sql);
    expect(r.map((x) => Number(x['金額']))).toEqual([999999, 120000, 50000]);
    // 日期欄經 strftime 成 YYYY-MM-DD 字串。
    expect(r[0]['傳票日期']).toBe('2024-06-30');
  });

  it('分頁 LIMIT/OFFSET 與 rowid 決勝鍵不重不漏', async () => {
    const all: number[] = [];
    for (let start = 0; start < 7; start += 2) {
      const sql = buildPageQuery({
        tableName: 't',
        columns: cols,
        filterModel: {},
        sortModel: [{ colId: '科目', sort: 'asc' }],
        startRow: start,
        endRow: start + 2,
      });
      const r = await rows(sql);
      all.push(...r.map((x) => Number(x['金額'])));
    }
    // 七列全數取得且唯一。
    expect(all.length).toBe(7);
    expect(new Set(all).size).toBe(7);
  });

  it('分頁含固定原始序號 __rownum__（= rowid，篩選後不重編）', async () => {
    const full = await rows(
      buildPageQuery({ tableName: 't', columns: cols, filterModel: {}, sortModel: [], startRow: 0, endRow: 10 }),
    );
    // 無排序的 table 仍以 rowid 排序 → __rownum__ 即原始插入序 0..6。
    expect(full.map((x) => Number(x['__rownum__']))).toEqual([0, 1, 2, 3, 4, 5, 6]);
    // 篩選「銀行存款」（原始第 2、3 列）→ __rownum__ 保持 1、2，不重編成 0、1。
    const filtered = await rows(
      buildPageQuery({
        tableName: 't',
        columns: cols,
        filterModel: { 科目: { filterType: 'text', type: 'contains', filter: '銀行' } },
        sortModel: [],
        startRow: 0,
        endRow: 10,
      }),
    );
    expect(filtered.map((x) => Number(x['__rownum__']))).toEqual([1, 2]);
  });

  it('快照 CTAS 具現化目前篩選結果', async () => {
    const ctas = buildSnapshotQuery(
      'snap_test',
      't',
      cols,
      { 科目: { filterType: 'text', type: 'contains', filter: '銀行' } },
      [{ colId: '金額', sort: 'asc' }],
    );
    await conn.run(ctas);
    const r = await rows('SELECT 金額 FROM snap_test ORDER BY 金額');
    expect(r.map((x) => Number(x['金額']))).toEqual([50000, 120000]);
  });

  it('DISTINCT 查詢尊重其他欄篩選（Excel 連動語意）', async () => {
    const sql = buildDistinctQuery(
      't',
      cols,
      cols[0], // 科目
      { 金額: { filterType: 'number', type: 'greaterThan', filter: 40000 } },
      undefined,
      1000,
    );
    const r = await rows(sql);
    const values = r.map((x) => x['v']).sort();
    expect(values).toEqual(['銀行存款', '銷貨收入']);
  });
});

// Parquet 就地查詢（串流模式）：對 read_parquet 的 VIEW 跑 view 模式 SQL，
// 驗證分頁/篩選/count/快照正確，且不因缺少 rowid 而報錯。
describe('Parquet 就地查詢（VIEW，無 rowid）× 真實 DuckDB', () => {
  const pqPath = join(tmpdir(), `lv_test_${Date.now()}.parquet`);

  beforeAll(async () => {
    await conn.run(`COPY (SELECT * FROM t) TO '${pqPath}' (FORMAT PARQUET)`);
    // 與 createParquetView 一致：帶出 file_row_number 作固定原始序號 __rownum__。
    await conn.run(
      `CREATE VIEW v AS SELECT * RENAME (file_row_number AS "__rownum__") FROM read_parquet('${pqPath}', file_row_number=true)`,
    );
  });

  afterAll(() => {
    try {
      rmSync(pqPath, { force: true });
    } catch {
      /* ignore */
    }
  });

  async function vrows(sql: string): Promise<Record<string, unknown>[]> {
    const reader = await conn.runAndReadAll(sql);
    return reader.getRowObjects() as Record<string, unknown>[];
  }

  it('count(*) 在 VIEW 上正確（讀 parquet metadata）', async () => {
    const r = await vrows(buildCountQuery('v', cols, {}));
    expect(Number(r[0].n)).toBe(7);
  });

  it('view 模式分頁查詢（無 rowid）可執行且排序正確', async () => {
    const sql = buildPageQuery({
      tableName: 'v',
      columns: cols,
      filterModel: { 科目: { filterType: 'text', type: 'contains', filter: '銀行' } },
      sortModel: [{ colId: '金額', sort: 'desc' }],
      startRow: 0,
      endRow: 10,
      kind: 'view',
    });
    expect(sql).not.toContain('rowid');
    const r = await vrows(sql);
    expect(r.map((x) => Number(x['金額']))).toEqual([120000, 50000]);
  });

  it('view 模式無排序分頁（整段 ORDER BY 省略）可執行', async () => {
    const sql = buildPageQuery({
      tableName: 'v',
      columns: cols,
      filterModel: {},
      sortModel: [],
      startRow: 0,
      endRow: 3,
      kind: 'view',
    });
    const r = await vrows(sql);
    expect(r.length).toBe(3);
  });

  it('view 模式：__rownum__（file_row_number）固定原始序號、篩選後不重編', async () => {
    const full = await vrows(
      buildPageQuery({ tableName: 'v', columns: cols, filterModel: {}, sortModel: [], startRow: 0, endRow: 10, kind: 'view' }),
    );
    expect(full.map((x) => Number(x['__rownum__']))).toEqual([0, 1, 2, 3, 4, 5, 6]);
    const filtered = await vrows(
      buildPageQuery({
        tableName: 'v',
        columns: cols,
        filterModel: { 科目: { filterType: 'text', type: 'contains', filter: '銀行' } },
        sortModel: [],
        startRow: 0,
        endRow: 10,
        kind: 'view',
      }),
    );
    expect(filtered.map((x) => Number(x['__rownum__']))).toEqual([1, 2]);
  });

  it('view 來源建立快照（CTAS 不含 rowid）→ 具現化成 table', async () => {
    const ctas = buildSnapshotQuery(
      'snap_from_view',
      'v',
      cols,
      { 科目: { filterType: 'text', type: 'contains', filter: '銀行' } },
      [{ colId: '金額', sort: 'asc' }],
      'view',
    );
    expect(ctas).not.toContain('rowid');
    await conn.run(ctas);
    const r = await vrows('SELECT 金額 FROM snap_from_view ORDER BY 金額');
    expect(r.map((x) => Number(x['金額']))).toEqual([50000, 120000]);
  });
});
