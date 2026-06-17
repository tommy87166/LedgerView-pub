import { describe, expect, it } from 'vitest';
import { cleanHeaders, guessHeaderRow, inferColumnType } from './header-guess';

describe('guessHeaderRow', () => {
  it('跳過公司名／標題等前置列，選中真正的標題列', () => {
    const aoa = [
      ['大型會計師事務所'],
      ['明細分類帳 2024 年度'],
      [],
      ['序號', '傳票日期', '會計科目', '部門', '金額'],
      [1, '2024-01-01', '現金', '台北', 1000],
      [2, '2024-01-02', '銀行存款', '台中', 2000],
    ];
    expect(guessHeaderRow(aoa)).toBe(3);
  });

  it('第一列即標題的單純情況', () => {
    const aoa = [
      ['id', 'name', 'amount'],
      [1, 'cash', 100],
      [2, 'bank', 200],
    ];
    expect(guessHeaderRow(aoa)).toBe(0);
  });
});

describe('cleanHeaders', () => {
  it('空欄補「欄N」、重複加後綴', () => {
    expect(cleanHeaders(['科目', '', '金額', '金額', null])).toEqual([
      '科目',
      '欄2',
      '金額',
      '金額_2',
      '欄5',
    ]);
  });
  it('修剪空白', () => {
    expect(cleanHeaders(['  科目  ', ' 金額'])).toEqual(['科目', '金額']);
  });
});

describe('inferColumnType', () => {
  it('全數字 → number', () => {
    expect(inferColumnType([1, 2, 3, '4', '5,000'])).toBe('number');
  });
  it('日期物件 → datetime', () => {
    expect(inferColumnType([new Date(), new Date(), new Date()])).toBe('datetime');
  });
  it('文字 → text', () => {
    expect(inferColumnType(['現金', '銀行存款', '應收帳款'])).toBe('text');
  });
  it('空樣本 → text', () => {
    expect(inferColumnType([null, '', undefined])).toBe('text');
  });
});
