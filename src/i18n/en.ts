// English locale. Mirrors the structure of the canonical zh-TW locale.
import type { GridLocale, Messages } from './zh-TW';

export const GRID_EN: GridLocale = {
  // Number / text / date filters
  equals: 'Equals',
  notEqual: 'Not equal',
  blank: 'Blank',
  notBlank: 'Not blank',
  empty: 'Choose one',
  lessThan: 'Less than',
  greaterThan: 'Greater than',
  lessThanOrEqual: 'Less than or equal',
  greaterThanOrEqual: 'Greater than or equal',
  inRange: 'In range',
  inRangeStart: 'From',
  inRangeEnd: 'To',
  contains: 'Contains',
  notContains: 'Not contains',
  startsWith: 'Starts with',
  endsWith: 'Ends with',
  before: 'Before',
  after: 'After',

  // Filter panel
  andCondition: 'AND',
  orCondition: 'OR',
  applyFilter: 'Apply',
  resetFilter: 'Reset',
  clearFilter: 'Clear',
  cancelFilter: 'Cancel',
  filterOoo: 'Filter…',
  searchOoo: 'Search…',
  selectAll: '(Select all)',
  noMatches: 'No matches',

  // Column menu
  pinColumn: 'Pin column',
  pinLeft: 'Pin left',
  pinRight: 'Pin right',
  noPin: 'No pin',
  autosizeThisColumn: 'Autosize this column',
  autosizeAllColumns: 'Autosize all columns',
  resetColumns: 'Reset columns',

  // General
  loadingOoo: 'Loading…',
  noRowsToShow: 'No rows to show',
  page: 'Page',
  to: 'to',
  of: 'of',
  totalRows: 'Total rows',
  totalAndFilteredRows: 'Rows',
};

export const MESSAGES_EN: Messages = {
  appName: 'LedgerView',
  langName: 'English',

  common: {
    close: 'Close',
    cancel: 'Cancel',
    none: '(none)',
    blank: '(blank)',
  },

  lang: {
    label: 'Language',
    switchTooltip: 'Switch interface language (繁體中文 / English)',
  },

  app: {
    initializing: 'Initializing database engine…',
    dbInitFailed: 'Database initialization failed:',
    reopenFailed: (name: string) => `Failed to reopen "${name}". Please re-import the Parquet file.`,
  },

  topbar: {
    openFile: 'Open file',
    openFileTooltip: 'CSV ≤ 1GB ｜ XLSX / XLS ≤ 100MB ｜ Parquet ≤ 10GB',
    persistentBadge: 'Disk mode (progress saved)',
    persistentBadgeAvail: (avail: string) => `Disk mode [${avail} free] (progress saved)`,
    persistentAvailTooltip:
      'Estimated free OPFS space. Importing a Parquet copies it into OPFS; files larger than this are blocked. Private/incognito windows have a much smaller quota.',
    memoryBadge: 'Memory mode (progress not saved)',
    importing: 'Importing…',
    createSnapshot: 'Snapshot',
    createSnapshotTooltip: 'Create a snapshot from the current filters and sorting',
    columns: 'Columns',
    columnsTooltip: 'Show / hide columns (this tab only)',
    rowHeight: 'Row height',
    rowHeightTooltip: 'Adjust row height (global)',
    manageSnapshot: 'Snapshots',
    manageSnapshotTooltip: 'Open / close snapshot manager',
    changelog: 'Changelog',
    changelogTooltip: 'View changelog',
  },

  changelog: {
    title: 'Changelog',
  },

  tabs: {
    unsaved: 'Unsaved',
    snapshot: 'Snapshot',
    snapshotPreview: 'Snapshot preview',
  },

  empty: {
    hint: 'No file opened yet. Click "Open file" to import CSV, XLSX, XLS or Parquet.',
    formats: 'Formats',
    csv: 'UTF-8 only, up to 1 GB per file',
    xlsx: 'Up to 100 MB per file',
    parquet: 'Up to 10 GB per file',
  },

  status: {
    clearAll: 'Clear filters & sorting',
    clearAllTooltip: 'Clear all column filters and sorting at once',
    rows: 'Rows',
    filteredRows: 'Filtered',
    aggColumn: 'Aggregate column:',
    sum: 'Sum',
    avg: 'Avg',
    count: 'Count',
    columnCount: (n: number) => `${n} columns`,
  },

  snapshot: {
    paneTitle: 'Snapshots',
    resizeTooltip: 'Drag to resize',
    closeTooltip: 'Close snapshot panel',
    emptyLine1: 'No snapshots yet.',
    emptyLine2: (createLabel: string) =>
      `Open a file, apply filters and sorting, then click "${createLabel}" in the toolbar to create one.`,
    sourcePrefix: 'Source: ',
    noFilter: 'No filter',
    rows: (n: string) => `${n} rows`,
    openPreviewTooltip: 'Click to open as a preview tab',
    copy: 'Copy to clipboard',
    rename: 'Rename',
    delete: 'Delete',
    downloadXlsx: 'Download XLSX',
    downloadCsv: 'Download CSV',
    downloadParquet: 'Download Parquet',
    created: (name: string, rows: string) => `Created snapshot "${name}" (${rows} rows)`,
    createFailed: (msg: string) => `Failed to create snapshot: ${msg}`,
    openFailed: (msg: string) => `Failed to open snapshot: ${msg}`,
    copied: 'Copied to clipboard (paste into Excel)',
    copyFailed: (msg: string) => `Copy failed: ${msg}`,
    downloadFailed: (msg: string) => `Download failed: ${msg}`,
    deleteConfirm: (name: string) => `Delete snapshot "${name}"?`,
    deleteFailed: (msg: string) => `Delete failed: ${msg}`,
    renameFailed: (msg: string) => `Rename failed: ${msg}`,
    dataTooLarge: 'Data too large',
    copyTooLarge: (cells: string) =>
      `Data too large (about ${cells} cells); please download instead.`,
    copyWarn: 'This is a large amount of data; pasting into Excel may be slow. Copy anyway?',
  },

  dataset: {
    closeConfirm: (name: string) =>
      `Close and delete "${name}"? This removes the table from the database.`,
    closed: (name: string) => `Closed "${name}"`,
    closeFailed: (msg: string) => `Close failed: ${msg}`,
  },

  toast: {
    dismiss: 'Click to dismiss',
  },

  columns: {
    title: 'Show columns',
    showAll: 'Show all',
    hideAll: 'Hide all',
  },

  cellMenu: {
    copyValue: 'Copy value',
    filterBy: (colId: string) => `Filter "${colId}" by this value`,
    copyArray: 'Copy as distinct array',
  },

  rowHeight: {
    title: 'Row height',
    compact: 'Compact',
    standard: 'Standard',
    relaxed: 'Relaxed',
    wide: 'Wide',
  },

  grid: {
    queryFailed: (msg: string) => `Query failed: ${msg}`,
    copied: 'Copied',
    copyFailed: 'Copy failed',
    copiedArray: (n: number) => `Copied ${n} values as a distinct array`,
    copyArrayFailed: 'Failed to copy array',
    cantFilterNumber: 'This value cannot be filtered as a number',
  },

  filter: {
    modeList: 'List',
    modeText: 'Text condition',
    modeArray: 'Copied array',
    backToList: '← Back to list',
    switchTo: (label: string) => `Switch to ${label}`,
    arrayLoadedPre: 'Loaded from clipboard, selected ',
    arrayLoadedPost: ' value(s) (click "Apply" to run an OR filter).',
    arrayFormatError: 'Clipboard format mismatch, expected {"selected":[...]}',
    arrayReadError:
      'Could not read or parse the clipboard (use right-click "Copy as distinct array" first)',
    arrayReading: 'Reading clipboard…',
    reread: 'Re-read clipboard',
    noSecondCondition: '(no second condition)',
    selectToggle: 'Select / deselect the items below',
    selectedCount: (n: number) => `(${n} selected)`,
    truncated: (limit: number) =>
      `Too many values; only the first ${limit} are loaded (search applies to these only).`,
  },

  wizard: {
    typeText: 'Text',
    typeNumber: 'Number',
    typeDate: 'Date',
    typeDatetime: 'Date & time',
    typeBoolean: 'Boolean',
    title: (filename: string) => `Import Excel: ${filename}`,
    reading: 'Reading workbook…',
    sheet: 'Sheets',
    headerRow: 'Header row',
    rowN: (n: number) => `Row ${n}`,
    headerRowHint: 'You can also click a data row below to set it as the header row.',
    columnType: 'Column types',
    importingPct: (pct: number) => `Importing ${pct}%`,
    importing: 'Importing…',
    importNSheets: (n: number) => `Import ${n} sheet(s)`,
  },

  import: {
    importedSaved: (name: string, n: string) =>
      `Imported and saved "${name}" (${n} rows; Parquet streaming query, stored in OPFS)`,
    openedHandleUnsupported: (msg: string, name: string, n: string) =>
      `${msg} Opened "${name}" (${n} rows); take a snapshot to keep a subset.`,
    openedMemory: (name: string, n: string) =>
      `Opened "${name}" in memory mode (${n} rows; not saved, must reopen after reload; take a snapshot to keep a subset)`,
    imported: (name: string, n: string) => `Imported "${name}" (${n} rows)`,
    unsupportedFormat: (name: string) =>
      `Unsupported file format: ${name} (only CSV, Parquet, XLSX, XLS are supported)`,
    oversizeConfirm: (name: string, size: string, limit: string) =>
      `"${name}" is ${size}, exceeding the recommended limit of ${limit}. Import may be slow or fail. Continue anyway?`,
    skipped: (name: string) => `Skipped "${name}"`,
    csvImportFailed: (name: string) =>
      `Failed to import "${name}" (may contain non-UTF-8 content; please re-save as UTF-8)`,
    csvNonUtf8: (name: string) =>
      `"${name}" appears to use a non-UTF-8 encoding (possibly Big5). Please re-save as "CSV UTF-8" in Excel before importing.`,
    parquetFailed: (name: string, detail: string) => `Failed to import "${name}": ${detail}`,
    parquetInvalid: 'Please make sure it is a valid Parquet file',
    processFailed: (name: string, msg: string) => `Failed to process "${name}": ${msg}`,
    canceled: 'Import canceled',
    failed: (msg: string) => `Import failed: ${msg}`,
  },

  activity: {
    query: 'Querying',
    importing: 'Importing',
  },

  errors: {
    wasmLoadFailed: (status: string, url: string) => `Failed to load DuckDB wasm: ${status} ${url}`,
    opfsInsufficient: (need: string, avail: string) =>
      `Insufficient OPFS space: need ${need}, about ${avail} available.`,
    opfsHandleUnsupported:
      'This browser cannot register an OPFS handle into the DuckDB worker (e.g. Safari); Parquet falls back to memory mode (not saved).',
    emptyWorkbook: 'No usable sheet in the workbook',
    xlsxRowLimit: (rows: string) =>
      `${rows} rows exceed the Excel single-sheet limit (1,048,576 rows); please use CSV or Parquet instead.`,
    xlsxParseFailed:
      'The browser could not parse this Excel file (it may be too large or too complex). Convert it to Parquet with `npm run to-parquet -- <file>` and open that instead.',
    noWorkbook: 'Workbook not opened yet',
    sheetNotFound: (name: string) => `Sheet not found: ${name}`,
    xlsxWorkerError: (detail: string) => `XLSX worker error: ${detail}`,
  },
};
