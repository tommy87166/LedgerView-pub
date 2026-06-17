import { describe, expect, it } from 'vitest';
import { humanSize, limitFor } from './limits';

describe('limits', () => {
  it('各格式門檻', () => {
    expect(limitFor('csv')).toBe(1024 * 1024 * 1024);
    expect(limitFor('xlsx')).toBe(100 * 1024 * 1024);
    expect(limitFor('xls')).toBe(100 * 1024 * 1024);
    expect(limitFor('parquet')).toBe(10 * 1024 * 1024 * 1024);
    expect(limitFor('unknown')).toBeUndefined();
  });

  it('humanSize 格式化', () => {
    expect(humanSize(500 * 1024 * 1024)).toBe('500 MB');
    expect(humanSize(1024 * 1024 * 1024)).toBe('1.0 GB');
    expect(humanSize(10 * 1024 * 1024 * 1024)).toBe('10 GB');
    expect(humanSize(2048)).toBe('2 KB');
  });
});
