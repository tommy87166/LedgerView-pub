import {
  Bool,
  Float64,
  Table,
  Utf8,
  makeData,
  makeVector,
  type Data,
  type Vector,
  tableToIPC,
} from 'apache-arrow';
import type { AOA, ColumnSpec } from './protocol';

function toNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const n = Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
}

function toBool(v: unknown): boolean | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'boolean') return v;
  const s = String(v).trim().toLowerCase();
  if (s === 'true' || s === '1' || s === '是' || s === 'y' || s === 'yes') return true;
  if (s === 'false' || s === '0' || s === '否' || s === 'n' || s === 'no') return false;
  return null;
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** Date → 'YYYY-MM-DD'（以本地時間，對齊使用者在 Excel 看到的日期）。 */
function dateToISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function dateToISODateTime(d: Date): string {
  return (
    `${dateToISODate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  );
}

/**
 * 四捨五入到最近的整秒。Excel 以浮點數天序號存日期時間，部分值（尤以拖曳填滿累加而成者）
 * 會落在整數秒「下方」，SheetJS 轉回 Date 時向下取整成 15:29:59.999；若直接以 getSeconds()
 * 截斷會輸出 15:29:59（Excel 自己是四捨五入顯示 15:30）。先四捨五入到整秒即與 Excel 一致，
 * 並順帶修正純日期欄 23:59:59.999 被算成前一天的問題。
 */
function roundToSec(d: Date): Date {
  return new Date(Math.round(d.getTime() / 1000) * 1000);
}

function toDateString(v: unknown, withTime: boolean): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) {
    const d = roundToSec(v);
    return withTime ? dateToISODateTime(d) : dateToISODate(d);
  }
  // 字串原樣交給 DuckDB TRY_CAST 判斷。
  return String(v).trim() || null;
}

function toText(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v);
  return s;
}

// Arrow validity / Bool 緩衝皆為 LSB-first 位元圖：第 i 位在 byte (i>>3) 的第 (i&7) 位。
function bitmapBytes(n: number): number {
  return (n + 7) >> 3;
}

const textEncoder = new TextEncoder();

/**
 * 以 apache-arrow 的低階 makeData 直接組出欄位 Data（自備 validity 位元圖與資料緩衝），
 * 不走 Builder。Builder 會以 `new Function` 動態編譯 isValid()，在嚴格 CSP（無 'unsafe-eval'）
 * 下會被擋（"Evaluating a string as JavaScript violates ... CSP"）；直接組 Data 完全避開。
 */
function makeFloat64Data(values: (number | null)[]): Data<Float64> {
  const n = values.length;
  const data = new Float64Array(n);
  const nullBitmap = new Uint8Array(bitmapBytes(n));
  let nullCount = 0;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (v === null) {
      nullCount++;
      continue;
    }
    data[i] = v;
    nullBitmap[i >> 3] |= 1 << (i & 7);
  }
  return makeData({ type: new Float64(), length: n, nullCount, nullBitmap, data });
}

function makeBoolData(values: (boolean | null)[]): Data<Bool> {
  const n = values.length;
  const data = new Uint8Array(bitmapBytes(n));
  const nullBitmap = new Uint8Array(bitmapBytes(n));
  let nullCount = 0;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (v === null) {
      nullCount++;
      continue;
    }
    nullBitmap[i >> 3] |= 1 << (i & 7);
    if (v) data[i >> 3] |= 1 << (i & 7);
  }
  return makeData({ type: new Bool(), length: n, nullCount, nullBitmap, data });
}

function makeUtf8Data(values: (string | null)[]): Data<Utf8> {
  const n = values.length;
  const nullBitmap = new Uint8Array(bitmapBytes(n));
  const valueOffsets = new Int32Array(n + 1);
  const chunks: Uint8Array[] = [];
  let offset = 0;
  let nullCount = 0;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (v === null) {
      nullCount++;
      valueOffsets[i + 1] = offset;
      continue;
    }
    const bytes = textEncoder.encode(v);
    chunks.push(bytes);
    offset += bytes.length;
    valueOffsets[i + 1] = offset;
    nullBitmap[i >> 3] |= 1 << (i & 7);
  }
  const data = new Uint8Array(offset);
  let p = 0;
  for (const c of chunks) {
    data.set(c, p);
    p += c.length;
  }
  return makeData({ type: new Utf8(), length: n, nullCount, nullBitmap, valueOffsets, data });
}

/**
 * 將資料列 AOA 依欄位規格建成 Arrow Table，序列化為 IPC stream 位元組。
 * 只用 Float64 / Bool / Utf8 三型；date/datetime 以字串輸出，由 DuckDB 端 TRY_CAST 轉型。
 */
export function buildIpc(
  columns: ColumnSpec[],
  rows: AOA,
): { ipc: Uint8Array; rowCount: number } {
  const vectors: Record<string, Vector> = {};
  for (const col of columns) {
    const src = col.sourceIndex;
    let vector: Vector;
    switch (col.type) {
      case 'number':
        vector = makeVector(makeFloat64Data(rows.map((r) => toNumber(r[src]))));
        break;
      case 'boolean':
        vector = makeVector(makeBoolData(rows.map((r) => toBool(r[src]))));
        break;
      case 'date':
        vector = makeVector(makeUtf8Data(rows.map((r) => toDateString(r[src], false))));
        break;
      case 'datetime':
        vector = makeVector(makeUtf8Data(rows.map((r) => toDateString(r[src], true))));
        break;
      default:
        vector = makeVector(makeUtf8Data(rows.map((r) => toText(r[src]))));
        break;
    }
    vectors[col.name] = vector;
  }
  const table = new Table(vectors);
  return { ipc: tableToIPC(table, 'stream'), rowCount: rows.length };
}
