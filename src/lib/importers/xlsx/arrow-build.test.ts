import { describe, it, expect } from 'vitest';
import { tableFromIPC } from 'apache-arrow';
import { buildIpc } from './arrow-build';
import type { ColumnSpec } from './protocol';

// buildIpc 改用 apache-arrow 低階 makeData 直接組 Data，避開 Builder 的 `new Function`
// 動態編譯（嚴格 CSP 無 'unsafe-eval' 時會被擋）。此處以 tableFromIPC 反序列化驗證
// 各型別與 null 的語意正確、round-trip 無誤。
describe('buildIpc', () => {
  const columns: ColumnSpec[] = [
    { name: '金額', type: 'number', sourceIndex: 0 },
    { name: '已沖銷', type: 'boolean', sourceIndex: 1 },
    { name: '日期', type: 'date', sourceIndex: 2 },
    { name: '摘要', type: 'text', sourceIndex: 3 },
  ];

  it('round-trips 各型別與 null', () => {
    const rows = [
      [1234.5, true, new Date(2026, 0, 15), '應收帳款'],
      ['', 'false', '', ''], // 空字串：數字/布林/日期 → null；文字 → ''
      [-7, '是', '2025-12-31', '備註：含,逗號'],
      [null, null, null, null],
    ];
    const { ipc, rowCount } = buildIpc(columns, rows);
    expect(rowCount).toBe(4);

    const table = tableFromIPC(ipc);
    expect(table.numRows).toBe(4);

    const amount = table.getChild('金額')!;
    expect(amount.get(0)).toBeCloseTo(1234.5);
    expect(amount.get(1)).toBeNull();
    expect(amount.get(2)).toBe(-7);
    expect(amount.get(3)).toBeNull();

    const cleared = table.getChild('已沖銷')!;
    expect(cleared.get(0)).toBe(true);
    expect(cleared.get(1)).toBe(false);
    expect(cleared.get(2)).toBe(true); // '是'
    expect(cleared.get(3)).toBeNull();

    const date = table.getChild('日期')!;
    expect(date.get(0)).toBe('2026-01-15');
    expect(date.get(1)).toBeNull();
    expect(date.get(2)).toBe('2025-12-31');
    expect(date.get(3)).toBeNull();

    const memo = table.getChild('摘要')!;
    expect(memo.get(0)).toBe('應收帳款');
    expect(memo.get(1)).toBe('');
    expect(memo.get(2)).toBe('備註：含,逗號');
    expect(memo.get(3)).toBeNull();
  });

  it('處理空列（0 列）', () => {
    const { ipc, rowCount } = buildIpc(columns, []);
    expect(rowCount).toBe(0);
    const table = tableFromIPC(ipc);
    expect(table.numRows).toBe(0);
    expect(table.schema.fields.map((f) => f.name)).toEqual(['金額', '已沖銷', '日期', '摘要']);
  });

  it('全為 null 的欄位', () => {
    const cols: ColumnSpec[] = [{ name: 'x', type: 'number', sourceIndex: 0 }];
    const { ipc } = buildIpc(cols, [[null], [null]]);
    const table = tableFromIPC(ipc);
    const x = table.getChild('x')!;
    expect(x.get(0)).toBeNull();
    expect(x.get(1)).toBeNull();
    expect(x.nullCount).toBe(2);
  });

  it('日期時間：sub-second 進位到整秒（Excel 浮點序號修正）', () => {
    const cols: ColumnSpec[] = [{ name: 't', type: 'datetime', sourceIndex: 0 }];
    // SheetJS 把浮點序號轉回 Date 時向下取整成 15:29:59.999；應四捨五入回 15:30:00。
    const { ipc } = buildIpc(cols, [[new Date(2025, 11, 31, 15, 29, 59, 999)]]);
    const table = tableFromIPC(ipc);
    expect(table.getChild('t')!.get(0)).toBe('2025-12-31 15:30:00');
  });

  it('純日期：23:59:59.999 進位到隔天（不會少一天）', () => {
    const cols: ColumnSpec[] = [{ name: 'd', type: 'date', sourceIndex: 0 }];
    const { ipc } = buildIpc(cols, [[new Date(2025, 11, 31, 23, 59, 59, 999)]]);
    const table = tableFromIPC(ipc);
    expect(table.getChild('d')!.get(0)).toBe('2026-01-01');
  });
});
