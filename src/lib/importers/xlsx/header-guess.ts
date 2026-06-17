import type { AOA, CellType } from './protocol';

function nonEmptyCount(row: unknown[]): number {
  let n = 0;
  for (const c of row) {
    if (c !== null && c !== undefined && String(c).trim() !== '') n++;
  }
  return n;
}

function looksLikeNumber(v: unknown): boolean {
  if (typeof v === 'number') return true;
  if (typeof v === 'string' && v.trim() !== '') {
    return !Number.isNaN(Number(v.replace(/,/g, '')));
  }
  return false;
}

/**
 * 猜測標題列索引。明細帳常在前面有公司名／期間等前置列。
 * 啟發法：在前 20 列中，取「非空欄位數最多、且其下一列數值欄位比例明顯較高」的列；
 * 退而求其次取非空欄位數最多者。
 */
export function guessHeaderRow(aoa: AOA): number {
  const limit = Math.min(aoa.length, 20);
  let bestIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < limit; i++) {
    const row = aoa[i] ?? [];
    const filled = nonEmptyCount(row);
    if (filled === 0) continue;
    const next = aoa[i + 1] ?? [];
    const nextNums = next.filter(looksLikeNumber).length;
    // 下一列出現數字（資料列特徵）加分；標題列本身通常少數字。
    const headerNums = row.filter(looksLikeNumber).length;
    const score = filled * 2 + nextNums - headerNums;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * 清理標題列：轉字串、修剪、空白欄補「欄N」、重複欄名加後綴去重。
 */
export function cleanHeaders(raw: unknown[]): string[] {
  const seen = new Map<string, number>();
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    let name = raw[i] == null ? '' : String(raw[i]).trim();
    if (name === '') name = `欄${i + 1}`;
    if (seen.has(name)) {
      const next = (seen.get(name) ?? 1) + 1;
      seen.set(name, next);
      name = `${name}_${next}`;
    } else {
      seen.set(name, 1);
    }
    out.push(name);
  }
  return out;
}

/**
 * 抽樣推斷每欄型別（供精靈預設值；使用者可覆寫）。
 * 規則：全部可解析為數字 → number；含日期物件 → datetime；否則 text。
 */
export function inferColumnType(samples: unknown[]): CellType {
  let nonEmpty = 0;
  let numeric = 0;
  let dates = 0;
  for (const v of samples) {
    if (v === null || v === undefined || String(v).trim() === '') continue;
    nonEmpty++;
    if (v instanceof Date) dates++;
    else if (looksLikeNumber(v)) numeric++;
  }
  if (nonEmpty === 0) return 'text';
  if (dates / nonEmpty > 0.8) return 'datetime';
  if (numeric / nonEmpty > 0.9) return 'number';
  return 'text';
}
