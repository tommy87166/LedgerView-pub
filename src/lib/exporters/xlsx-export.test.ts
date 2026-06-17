import { describe, it, expect } from 'vitest';
import { msToDateText } from './xlsx-export';

// msToDateText 把 DuckDB DATE/TIMESTAMP 經 Arrow 取回的 epoch 毫秒轉成 ISO 文字。
// 關鍵：以 UTC 取回「牆上時鐘」，輸出不受執行環境時區影響。
// 下列毫秒值取自實際匯出截圖（1767139200000 等），對齊真實行為。
describe('msToDateText', () => {
  it('純日期：epoch 毫秒 → YYYY-MM-DD', () => {
    // 1767139200000 = 2025-12-31 00:00:00 UTC
    expect(msToDateText(1767139200000, false)).toBe('2025-12-31');
  });

  it('日期時間：epoch 毫秒 → YYYY-MM-DD HH:MM:SS', () => {
    // 1767184200000 = 2025-12-31 12:30:00 UTC
    expect(msToDateText(1767184200000, true)).toBe('2025-12-31 12:30:00');
  });

  it('跨日界線以 UTC 計算，不受本地時區位移', () => {
    // 1767225600000 = 2026-01-01 00:00:00 UTC
    expect(msToDateText(1767225600000, false)).toBe('2026-01-01');
    expect(msToDateText(1767225600000, true)).toBe('2026-01-01 00:00:00');
  });
});
