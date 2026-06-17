// 繁體中文語系（canonical）：定義 Messages / GridLocale 型別形狀，英文語系須對齊此結構。
// AG Grid localeText（覆蓋常用的篩選、選單、狀態字串）。
export const GRID_ZH_TW = {
  // 數字 / 文字 / 日期篩選器
  equals: '等於',
  notEqual: '不等於',
  blank: '空白',
  notBlank: '非空白',
  empty: '請選擇',
  lessThan: '小於',
  greaterThan: '大於',
  lessThanOrEqual: '小於或等於',
  greaterThanOrEqual: '大於或等於',
  inRange: '介於',
  inRangeStart: '從',
  inRangeEnd: '到',
  contains: '包含',
  notContains: '不包含',
  startsWith: '開頭為',
  endsWith: '結尾為',
  before: '早於',
  after: '晚於',

  // 篩選器面板
  andCondition: '且 (AND)',
  orCondition: '或 (OR)',
  applyFilter: '套用',
  resetFilter: '重設',
  clearFilter: '清除',
  cancelFilter: '取消',
  filterOoo: '篩選…',
  searchOoo: '搜尋…',
  selectAll: '(全選)',
  noMatches: '沒有符合項目',

  // 欄位選單
  pinColumn: '釘選欄位',
  pinLeft: '釘選到左側',
  pinRight: '釘選到右側',
  noPin: '取消釘選',
  autosizeThisColumn: '自動調整此欄寬',
  autosizeAllColumns: '自動調整所有欄寬',
  resetColumns: '重設欄位',

  // 一般
  loadingOoo: '載入中…',
  noRowsToShow: '沒有資料',
  page: '頁',
  to: '至',
  of: '／',
  totalRows: '總列數',
  totalAndFilteredRows: '列數',
};

// 應用層字串。
export const MESSAGES_ZH_TW = {
  appName: 'LedgerView',
  langName: '繁體中文',

  common: {
    close: '關閉',
    cancel: '取消',
    none: '（無）',
    blank: '(空白)',
  },

  lang: {
    label: '語言',
    switchTooltip: '切換介面語言（繁體中文 / English）',
  },

  app: {
    initializing: '正在初始化資料庫引擎…',
    dbInitFailed: '資料庫初始化失敗：',
    reopenFailed: (name: string) => `「${name}」重新開啟失敗，請重新匯入該 Parquet。`,
  },

  topbar: {
    openFile: '開啟檔案',
    openFileTooltip: 'CSV ≤ 1GB ｜ XLSX / XLS ≤ 100MB ｜ Parquet ≤ 10GB',
    persistentBadge: '磁盤模式（保存進度）',
    persistentBadgeAvail: (avail: string) => `磁盤模式［可用 ${avail}］（保存進度）`,
    persistentAvailTooltip:
      'OPFS 可用空間（估算值）。匯入 Parquet 會複製進 OPFS，超過此空間會被擋下；無痕視窗配額會大幅縮減。',
    memoryBadge: '記憶體模式（不保存進度）',
    importing: '匯入中…',
    createSnapshot: '快照',
    createSnapshotTooltip: '以目前的篩選與排序建立快照',
    columns: '欄位',
    columnsTooltip: '顯示／隱藏欄位（僅此分頁）',
    rowHeight: '行距',
    rowHeightTooltip: '調整列高（行距，全域）',
    manageSnapshot: '快照管理',
    manageSnapshotTooltip: '開啟／關閉快照管理',
    changelog: 'Changelog',
    changelogTooltip: '檢視更新紀錄',
  },

  changelog: {
    title: '更新紀錄',
  },

  tabs: {
    unsaved: '未保存',
    snapshot: '快照',
    snapshotPreview: '快照預覽',
  },

  empty: {
    hint: '尚未開啟任何檔案，點選「開啟檔案」匯入 CSV、XLSX、XLS 或 Parquet。',
    formats: '格式',
    csv: '限 UTF-8 編碼，單檔 ≤ 1 GB',
    xlsx: '單檔 ≤ 100 MB',
    parquet: '單檔 ≤ 10 GB',
  },

  status: {
    clearAll: '清除篩選與排序',
    clearAllTooltip: '一鍵清除所有欄位的篩選與排序',
    rows: '列',
    filteredRows: '篩選後',
    aggColumn: '彙總欄位：',
    sum: '合計',
    avg: '平均',
    count: '筆數',
    columnCount: (n: number) => `${n} 欄`,
  },

  snapshot: {
    paneTitle: '快照管理',
    resizeTooltip: '拖曳調整寬度',
    closeTooltip: '關閉快照面板',
    emptyLine1: '尚無快照。',
    emptyLine2: (createLabel: string) =>
      `開啟檔案、套用篩選與排序後，點工具列的「${createLabel}」即可建立。`,
    sourcePrefix: '來源：',
    noFilter: '無篩選',
    rows: (n: string) => `${n} 列`,
    openPreviewTooltip: '點選以預覽分頁開啟',
    copy: '複製到剪貼簿',
    rename: '重新命名',
    delete: '刪除',
    downloadXlsx: '下載 XLSX',
    downloadCsv: '下載 CSV',
    downloadParquet: '下載 Parquet',
    created: (name: string, rows: string) => `已建立快照「${name}」（${rows} 列）`,
    createFailed: (msg: string) => `建立快照失敗：${msg}`,
    openFailed: (msg: string) => `開啟快照失敗：${msg}`,
    copied: '已複製到剪貼簿（可貼到 Excel）',
    copyFailed: (msg: string) => `複製失敗：${msg}`,
    downloadFailed: (msg: string) => `下載失敗：${msg}`,
    deleteConfirm: (name: string) => `刪除快照「${name}」？`,
    deleteFailed: (msg: string) => `刪除失敗：${msg}`,
    renameFailed: (msg: string) => `改名失敗：${msg}`,
    dataTooLarge: '資料量過大',
    copyTooLarge: (cells: string) => `資料量過大（約 ${cells} 格），請改用下載。`,
    copyWarn: '資料量較大，貼到 Excel 可能較慢，仍要複製嗎？',
  },

  dataset: {
    closeConfirm: (name: string) => `確定要關閉並刪除「${name}」？此操作會從資料庫移除該表。`,
    closed: (name: string) => `已關閉「${name}」`,
    closeFailed: (msg: string) => `關閉失敗：${msg}`,
  },

  toast: {
    dismiss: '點擊關閉',
  },

  columns: {
    title: '顯示欄位',
    showAll: '全顯示',
    hideAll: '全隱藏',
  },

  cellMenu: {
    copyValue: '複製值',
    filterBy: (colId: string) => `以此值篩選「${colId}」`,
    copyArray: '複製成不重複陣列',
  },

  rowHeight: {
    title: '行距',
    compact: '緊湊',
    standard: '標準',
    relaxed: '寬鬆',
    wide: '特寬',
  },

  grid: {
    queryFailed: (msg: string) => `查詢失敗：${msg}`,
    copied: '已複製',
    copyFailed: '複製失敗',
    copiedArray: (n: number) => `已複製 ${n} 個值為不重複陣列`,
    copyArrayFailed: '複製陣列失敗',
    cantFilterNumber: '此值無法以數字篩選',
  },

  filter: {
    modeList: '清單',
    modeText: '文字條件',
    modeArray: '已複製的陣列',
    backToList: '← 回到清單',
    switchTo: (label: string) => `改用${label}`,
    arrayLoadedPre: '已從剪貼簿讀取，已選取 ',
    arrayLoadedPost: ' 個值（按「套用」執行 OR 篩選）。',
    arrayFormatError: '剪貼簿格式不符，需為 {"selected":[...]}',
    arrayReadError: '無法讀取剪貼簿或解析失敗（請先用右鍵「複製成陣列」）',
    arrayReading: '讀取剪貼簿中…',
    reread: '重新讀取剪貼簿',
    noSecondCondition: '（不加第二條件）',
    selectToggle: '全選／取消以下項目',
    selectedCount: (n: number) => `（已選 ${n} 個）`,
    truncated: (limit: number) => `值過多，僅載入前 ${limit} 個（搜尋僅及於這些）。`,
  },

  wizard: {
    typeText: '文字',
    typeNumber: '數字',
    typeDate: '日期',
    typeDatetime: '日期時間',
    typeBoolean: '布林',
    title: (filename: string) => `匯入 Excel：${filename}`,
    reading: '正在讀取工作簿…',
    sheet: '工作表',
    headerRow: '標題列',
    rowN: (n: number) => `第 ${n} 列`,
    headerRowHint: '點選下方資料列也可設定標題列。',
    columnType: '欄位型別',
    importingPct: (pct: number) => `匯入中 ${pct}%`,
    importing: '匯入中…',
    importNSheets: (n: number) => `匯入 ${n} 個工作表`,
  },

  import: {
    importedSaved: (name: string, n: string) =>
      `已匯入並保存「${name}」（${n} 列；Parquet 串流查詢，已存入 OPFS）`,
    openedHandleUnsupported: (msg: string, name: string, n: string) =>
      `${msg} 已開啟「${name}」（${n} 列），可拍快照保留子集。`,
    openedMemory: (name: string, n: string) =>
      `已以記憶體模式開啟「${name}」（${n} 列；不保存，重開需重新開啟，可拍快照保留子集）`,
    imported: (name: string, n: string) => `已匯入「${name}」（${n} 列）`,
    unsupportedFormat: (name: string) =>
      `不支援的檔案格式：${name}（僅支援 CSV、Parquet、XLSX、XLS）`,
    oversizeConfirm: (name: string, size: string, limit: string) =>
      `「${name}」大小 ${size} 超過建議上限 ${limit}，匯入可能很慢或失敗，仍要繼續嗎？`,
    skipped: (name: string) => `已略過「${name}」`,
    csvImportFailed: (name: string) =>
      `匯入「${name}」失敗（可能含非 UTF-8 內容，請另存為 UTF-8）`,
    csvNonUtf8: (name: string) =>
      `「${name}」偵測到非 UTF-8 編碼（可能是 Big5），請先在 Excel 另存為「CSV UTF-8」再匯入。`,
    parquetFailed: (name: string, detail: string) => `匯入「${name}」失敗：${detail}`,
    parquetInvalid: '請確認是有效的 Parquet 檔',
    processFailed: (name: string, msg: string) => `處理「${name}」失敗：${msg}`,
    canceled: '已取消匯入',
    failed: (msg: string) => `匯入失敗：${msg}`,
  },

  activity: {
    query: '查詢中',
    importing: '匯入中',
  },

  errors: {
    wasmLoadFailed: (status: string, url: string) => `載入 DuckDB wasm 失敗: ${status} ${url}`,
    opfsInsufficient: (need: string, avail: string) =>
      `OPFS 空間不足：需要 ${need}，可用約 ${avail}。`,
    opfsHandleUnsupported:
      '此瀏覽器無法將 OPFS handle 註冊進 DuckDB worker（如 Safari），Parquet 改用記憶體模式（不保存）。',
    emptyWorkbook: '工作簿中沒有可用的工作表',
    xlsxRowLimit: (rows: string) =>
      `資料 ${rows} 列超過 Excel 單一工作表上限（1,048,576 列），請改用 CSV 或 Parquet。`,
    xlsxParseFailed:
      '瀏覽器無法解析此 Excel（可能過大或結構複雜）。請改用 `npm run to-parquet -- <檔案>` 轉成 Parquet 後再開啟。',
    noWorkbook: '尚未開啟工作簿',
    sheetNotFound: (name: string) => `找不到工作表: ${name}`,
    xlsxWorkerError: (detail: string) => `XLSX worker 錯誤: ${detail}`,
  },
};

export type Messages = typeof MESSAGES_ZH_TW;
export type GridLocale = typeof GRID_ZH_TW;
