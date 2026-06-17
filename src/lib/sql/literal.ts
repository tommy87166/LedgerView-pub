/**
 * 安全產生 SQL 字面值。所有篩選值都必須經過這裡，不可字串拼接。
 */

/** 字串字面值：單引號加倍。 */
export function stringLiteral(value: string): string {
  return "'" + String(value).replaceAll("'", "''") + "'";
}

/** 數字字面值：驗證有限數值後輸出。 */
export function numberLiteral(value: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`非法數字字面值: ${JSON.stringify(value)}`);
  }
  return String(value);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/;

/**
 * 日期字面值。AG Grid 日期 filter 送出的字串形如 'YYYY-MM-DD HH:mm:ss'。
 * 嚴格驗證格式後，回傳 DATE '...' 字面值（只取日期粒度）。
 */
export function dateLiteral(value: string): string {
  const v = String(value).trim();
  if (DATE_RE.test(v)) {
    return `DATE ${stringLiteral(v)}`;
  }
  if (DATETIME_RE.test(v)) {
    return `DATE ${stringLiteral(v.slice(0, 10))}`;
  }
  throw new Error(`非法日期字面值: ${JSON.stringify(value)}`);
}

/**
 * LIKE / ILIKE 樣式跳脫：使用者輸入中的 % _ \ 需跳脫，避免被當成萬用字元。
 * 搭配 SQL 端的 ESCAPE '\' 使用。
 */
export function escapeLikePattern(value: string): string {
  return String(value)
    .replaceAll('\\', '\\\\')
    .replaceAll('%', '\\%')
    .replaceAll('_', '\\_');
}

/** 產生 contains 用的 ILIKE 樣式字面值：%pattern%（已含跳脫）。 */
export function likeContains(value: string): string {
  return stringLiteral('%' + escapeLikePattern(value) + '%');
}

export function likeStartsWith(value: string): string {
  return stringLiteral(escapeLikePattern(value) + '%');
}

export function likeEndsWith(value: string): string {
  return stringLiteral('%' + escapeLikePattern(value));
}

export function likeEquals(value: string): string {
  return stringLiteral(escapeLikePattern(value));
}
