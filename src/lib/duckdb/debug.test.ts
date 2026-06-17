import { afterEach, describe, expect, it, vi } from 'vitest';
import { isSqlLogEnabled, logSql, logSqlError, setSqlLogEnabled } from './debug';

afterEach(() => {
  setSqlLogEnabled(false);
  vi.restoreAllMocks();
});

describe('SQL log debug flag', () => {
  it('預設關閉，可開關', () => {
    expect(isSqlLogEnabled()).toBe(false);
    setSqlLogEnabled(true);
    expect(isSqlLogEnabled()).toBe(true);
    setSqlLogEnabled(false);
    expect(isSqlLogEnabled()).toBe(false);
  });

  it('logSql 把 SQL 當「額外引數」傳入（避免內含 % 被當格式符）', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const sql = "SELECT * FROM t WHERE 科目 ILIKE '%銀行%' ESCAPE '\\'";
    logSql(sql, 12.34, 200);
    expect(spy).toHaveBeenCalledTimes(1);
    // SQL 必須是其中一個獨立引數（原樣、未被當格式字串解析）。
    expect(spy.mock.calls[0]).toContain('\n' + sql);
    // 格式字串本身不含 SQL。
    expect(String(spy.mock.calls[0][0])).not.toContain('銀行');
  });

  it('logSqlError 走 console.error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logSqlError('SELECT 1', 5, new Error('boom'));
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
