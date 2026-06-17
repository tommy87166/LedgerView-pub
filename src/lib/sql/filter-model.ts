import type { ColumnMeta } from '../../types/dataset';
import type {
  ColumnFilter,
  CombinedFilter,
  FilterModel,
  NumberFilterCondition,
  DateFilterCondition,
  SetFilterCondition,
  SimpleFilterCondition,
  TextFilterCondition,
} from '../../types/filters';
import { quoteIdent } from './ident';
import {
  dateLiteral,
  likeContains,
  likeEndsWith,
  likeEquals,
  likeStartsWith,
  numberLiteral,
  stringLiteral,
} from './literal';

export interface WhereResult {
  /** WHERE 子句（不含 WHERE 關鍵字）；無篩選時為空字串。 */
  sql: string;
  /** 人類可讀描述，用於快照標籤。 */
  desc: string;
}

/** colId → ColumnMeta 查表；查不到即丟錯，從根本杜絕注入面。 */
function resolveColumn(
  colId: string,
  columns: Map<string, ColumnMeta>,
): ColumnMeta {
  const meta = columns.get(colId);
  if (!meta) {
    throw new Error(`未知欄位: ${JSON.stringify(colId)}`);
  }
  return meta;
}

function isCombined(f: ColumnFilter): f is CombinedFilter {
  return (f as CombinedFilter).operator !== undefined &&
    Array.isArray((f as CombinedFilter).conditions);
}

function isSet(f: ColumnFilter): f is SetFilterCondition {
  return (f as SetFilterCondition).filterType === 'set';
}

// ---- 單一條件 → SQL ---------------------------------------------------------

function textConditionSql(col: string, c: TextFilterCondition): string {
  const v = c.filter ?? '';
  switch (c.type) {
    case 'equals':
      return `lower(${col}) = lower(${likeEquals(v)})`;
    case 'notEqual':
      return `(${col} IS NULL OR lower(${col}) <> lower(${likeEquals(v)}))`;
    case 'contains':
      return `${col} ILIKE ${likeContains(v)} ESCAPE '\\'`;
    case 'notContains':
      return `(${col} IS NULL OR ${col} NOT ILIKE ${likeContains(v)} ESCAPE '\\')`;
    case 'startsWith':
      return `${col} ILIKE ${likeStartsWith(v)} ESCAPE '\\'`;
    case 'endsWith':
      return `${col} ILIKE ${likeEndsWith(v)} ESCAPE '\\'`;
    case 'blank':
      return `(${col} IS NULL OR ${col} = '')`;
    case 'notBlank':
      return `(${col} IS NOT NULL AND ${col} <> '')`;
    default:
      throw new Error(`未支援的文字篩選: ${(c as TextFilterCondition).type}`);
  }
}

function numberConditionSql(col: string, c: NumberFilterCondition): string {
  const n = () => numberLiteral(c.filter as number);
  switch (c.type) {
    case 'equals':
      return `${col} = ${n()}`;
    case 'notEqual':
      return `(${col} IS NULL OR ${col} <> ${n()})`;
    case 'greaterThan':
      return `${col} > ${n()}`;
    case 'greaterThanOrEqual':
      return `${col} >= ${n()}`;
    case 'lessThan':
      return `${col} < ${n()}`;
    case 'lessThanOrEqual':
      return `${col} <= ${n()}`;
    case 'inRange': {
      const lo = numberLiteral(c.filter as number);
      const hi = numberLiteral(c.filterTo as number);
      return `${col} BETWEEN ${lo} AND ${hi}`;
    }
    case 'blank':
      return `${col} IS NULL`;
    case 'notBlank':
      return `${col} IS NOT NULL`;
    default:
      throw new Error(`未支援的數字篩選: ${(c as NumberFilterCondition).type}`);
  }
}

function dateConditionSql(col: string, c: DateFilterCondition): string {
  const d = `${col}::DATE`;
  switch (c.type) {
    case 'equals':
      return `${d} = ${dateLiteral(c.dateFrom as string)}`;
    case 'notEqual':
      return `(${col} IS NULL OR ${d} <> ${dateLiteral(c.dateFrom as string)})`;
    case 'greaterThan':
      return `${d} > ${dateLiteral(c.dateFrom as string)}`;
    case 'lessThan':
      return `${d} < ${dateLiteral(c.dateFrom as string)}`;
    case 'inRange':
      return `${d} BETWEEN ${dateLiteral(c.dateFrom as string)} AND ${dateLiteral(c.dateTo as string)}`;
    case 'blank':
      return `${col} IS NULL`;
    case 'notBlank':
      return `${col} IS NOT NULL`;
    default:
      throw new Error(`未支援的日期篩選: ${(c as DateFilterCondition).type}`);
  }
}

function simpleConditionSql(col: string, c: SimpleFilterCondition): string {
  switch (c.filterType) {
    case 'text':
      return textConditionSql(col, c);
    case 'number':
      return numberConditionSql(col, c);
    case 'date':
      return dateConditionSql(col, c);
    default:
      throw new Error(`未支援的篩選型別`);
  }
}

function setConditionSql(col: string, c: SetFilterCondition, isTextLike: boolean): string {
  const parts: string[] = [];
  if (c.values.length > 0) {
    const list = c.values.map((v) => stringLiteral(v)).join(', ');
    parts.push(`${col} IN (${list})`);
  }
  if (c.includeBlanks) {
    parts.push(`${col} IS NULL`);
    // 空字串只對文字欄有意義；boolean 等非文字欄的 `= ''` 為多餘且可能觸發轉型錯誤。
    if (isTextLike) parts.push(`${col} = ''`);
  }
  if (parts.length === 0) {
    // 沒勾任何值 → 不符合任何列。
    return 'FALSE';
  }
  return `(${parts.join(' OR ')})`;
}

// ---- 單欄篩選 → SQL ---------------------------------------------------------

function columnFilterSql(meta: ColumnMeta, f: ColumnFilter): string {
  const col = quoteIdent(meta.name);
  if (isSet(f)) {
    return setConditionSql(col, f, meta.displayType === 'text');
  }
  if (isCombined(f)) {
    const joiner = f.operator === 'OR' ? ' OR ' : ' AND ';
    const clauses = f.conditions.map((c) => simpleConditionSql(col, c));
    return `(${clauses.join(joiner)})`;
  }
  return simpleConditionSql(col, f);
}

// ---- 人類可讀描述 -----------------------------------------------------------

const TEXT_OP_DESC: Record<string, string> = {
  equals: '等於',
  notEqual: '不等於',
  contains: '包含',
  notContains: '不包含',
  startsWith: '開頭為',
  endsWith: '結尾為',
  blank: '為空',
  notBlank: '不為空',
};
const NUM_OP_DESC: Record<string, string> = {
  equals: '=',
  notEqual: '≠',
  greaterThan: '>',
  greaterThanOrEqual: '≥',
  lessThan: '<',
  lessThanOrEqual: '≤',
  inRange: '介於',
  blank: '為空',
  notBlank: '不為空',
};
const DATE_OP_DESC: Record<string, string> = {
  equals: '等於',
  notEqual: '不等於',
  greaterThan: '晚於',
  lessThan: '早於',
  inRange: '介於',
  blank: '為空',
  notBlank: '不為空',
};

function simpleConditionDesc(name: string, c: SimpleFilterCondition): string {
  if (c.filterType === 'text') {
    const op = TEXT_OP_DESC[c.type] ?? c.type;
    if (c.type === 'blank' || c.type === 'notBlank') return `${name} ${op}`;
    return `${name} ${op} '${c.filter ?? ''}'`;
  }
  if (c.filterType === 'number') {
    const op = NUM_OP_DESC[c.type] ?? c.type;
    if (c.type === 'blank' || c.type === 'notBlank') return `${name} ${op}`;
    if (c.type === 'inRange') return `${name} ${op} ${c.filter}~${c.filterTo}`;
    return `${name} ${op} ${c.filter}`;
  }
  const op = DATE_OP_DESC[c.type] ?? c.type;
  if (c.type === 'blank' || c.type === 'notBlank') return `${name} ${op}`;
  if (c.type === 'inRange') return `${name} ${op} ${c.dateFrom}~${c.dateTo}`;
  return `${name} ${op} ${c.dateFrom}`;
}

function columnFilterDesc(meta: ColumnMeta, f: ColumnFilter): string {
  const name = meta.name;
  if (isSet(f)) {
    const n = f.values.length;
    const blanks = f.includeBlanks ? '（含空白）' : '';
    return `${name} 屬於 ${n} 個值${blanks}`;
  }
  if (isCombined(f)) {
    const joiner = f.operator === 'OR' ? ' 或 ' : ' 且 ';
    return '(' + f.conditions.map((c) => simpleConditionDesc(name, c)).join(joiner) + ')';
  }
  return simpleConditionDesc(name, f);
}

// ---- 公開 API ---------------------------------------------------------------

/**
 * 將 AG Grid filterModel 轉成 WHERE 子句與人類可讀描述。
 * @param filterModel AG Grid 送出的 filterModel
 * @param columns 資料表欄位 meta（用於 colId 解析與安全引用）
 */
export function buildWhere(
  filterModel: FilterModel,
  columns: ColumnMeta[],
): WhereResult {
  const byName = new Map(columns.map((c) => [c.name, c]));
  const entries = Object.entries(filterModel ?? {});
  if (entries.length === 0) {
    return { sql: '', desc: '' };
  }
  const clauses: string[] = [];
  const descs: string[] = [];
  for (const [colId, f] of entries) {
    const meta = resolveColumn(colId, byName);
    clauses.push(columnFilterSql(meta, f));
    descs.push(columnFilterDesc(meta, f));
  }
  return {
    sql: clauses.join(' AND '),
    desc: descs.join(' 且 '),
  };
}
