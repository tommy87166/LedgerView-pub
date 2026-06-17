/**
 * 安全引用 SQL 識別字（欄名／表名）。
 * 明細帳欄名常含中文、空白、特殊字元，必須以雙引號包裹並將內部雙引號加倍。
 *
 * 注意：呼叫端應只傳入「來自 DESCRIBE 結果」的欄名，不可直接信任使用者輸入字串。
 */
export function quoteIdent(name: string): string {
  if (typeof name !== 'string' || name.length === 0) {
    throw new Error(`非法識別字: ${JSON.stringify(name)}`);
  }
  // DuckDB 識別字不允許含 NUL 字元。
  if (name.includes('\u0000')) {
    throw new Error('識別字不可包含 NUL 字元');
  }
  return '"' + name.replaceAll('"', '""') + '"';
}
