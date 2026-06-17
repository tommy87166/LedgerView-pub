// 更新紀錄（Changelog）。最新版本放最前面；CURRENT_VERSION 取第一筆。
export interface ChangelogEntry {
  version: string;
  date: string; // YYYY-MM-DD
  changes: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.8.0',
    date: '2026-06-15',
    changes: [
      '資安加固：加入嚴格 Content-Security-Policy（HTTP header + meta 雙保險），從程式層強制封鎖對外連線。',
      'connect-src 僅允許同源與本地 blob/data，即使遭注入也無法以 fetch／WebSocket／<img>／外部 CSS 把資料送出，客戶明細帳不外流。',
      '一併加入 X-Content-Type-Options、Referrer-Policy、Permissions-Policy、COOP 等安全標頭。',
      'XLSX 匯入改以 apache-arrow 低階 API 直接組 Arrow 資料，避開 Builder 的動態 new Function 編譯，使其在嚴格 CSP 下也能正常匯入。',
      'Parquet 擴充改為自架同源載入（不再向 extensions.duckdb.org 下載），並關閉 DuckDB 的 auto-install／auto-load，使 Parquet 在嚴格 CSP 與完全離線環境下也能開啟、全程不對外連線。',
      '修正含時間的 Excel 欄位匯入後偶爾少 1 秒（如 15:30 變 15:29:59）：Excel 浮點序號改四捨五入到整秒，與 Excel 顯示一致。',
      '修正匯出 XLSX 時日期／日期時間欄位變成一長串數字（如 1767139200000）：改輸出為與畫面一致的日期文字。',
    ],
  },
  {
    version: '0.7.0',
    date: '2026-06-14',
    changes: [
      '工具列新增「行距」：可調整表格列高（緊湊／標準／寬鬆／特寬），設定會記住（localStorage），重開仍套用。',
      '文字欄篩選器改版：清單模式採「挑選要顯示的值」（預設全部不選），上方以「全選／取消以下項目（已選 N 個）」操作。',
      '新增「文字」模式（包含／等於／開頭為…等運算子，可用 且／或 串兩條件）；輸入後按「套用」才篩選（不按 Enter）。',
      '新增「陣列」模式：搭配右鍵新增的「複製成不重複陣列」（僅文字欄、完整去重不設上限），可把某欄的值複製成 {selected:[…]}，於另一欄貼上做 OR 篩選。',
      '三種模式皆按「套用」才正式篩選；「清除」一律為清除整欄篩選並顯示全部。',
      '右鍵「以此值篩選」文字欄改為「等於該值」（與數字／日期一致）。',
      '修正：清除篩選後「篩選後筆數」殘留；數字篩選器圖示與輸入文字重疊；清單 checkbox 被撐寬等版面問題。',
    ],
  },
  {
    version: '0.6.0',
    date: '2026-06-14',
    changes: [
      '表格最左側固定「列號」欄（原始序號，篩選後不變、無法隱藏）。',
      '每個分頁可自訂顯示／隱藏欄位；隱藏的欄位不會納入該分頁建立的快照。',
      '儲存格按右鍵：可複製值，或以該值快速篩選該欄。',
      '修正含時區的日期時間欄（如 +0800、Z）查詢失敗的問題。',
      '修正磁盤模式下重新整理後資料可能消失：寫入即落盤，並向瀏覽器請求持久化儲存。',
      'Safari 改善：無法以 OPFS 開啟 Parquet 時自動改用記憶體模式（不再匯入失敗），分頁標示「未保存」。',
      '磁盤模式徽章顯示 OPFS 可用空間；SQL Log 開關移至瀏覽器 console（執行 sqlLog() 開啟）。',
      '新增 npm run to-parquet：把 SQLite 或超大 Excel 轉成瀏覽器可開的 Parquet；超大 Excel 無法解析時顯示明確提示。',
    ],
  },
  {
    version: '0.5.0',
    date: '2026-06-13',
    changes: [
      '工具列加入「Changelog」按鈕，可隨時檢視更新紀錄。',
      '畫面寬度縮小時，工具列按鈕自動收合為僅顯示圖示。',
      '修正空狀態的 Parquet 說明文案，正確反映磁盤模式會存入 OPFS 並保存進度。',
      '「正在初始化資料庫引擎」載入畫面改為置中顯示。',
    ],
  },
  {
    version: '0.4.0',
    date: '2026-06-12',
    changes: [
      'Parquet 改用 OPFS：磁盤模式下串流複製進 OPFS、以隨機讀讀取並持久化，重開瀏覽器仍在。',
      '加入匯入與查詢的進度顯示（複製進度百分比、長查詢計時）。',
      '新增超大 Parquet 重新分割 CLI（npm run repartition）：把 row group 切小、依大小切多檔，讓瀏覽器讀得動。',
    ],
  },
  {
    version: '0.3.0',
    date: '2026-06-11',
    changes: [
      '新增開發模式 SQL Log 開關，可在瀏覽器 console 檢視執行的 SQL（含耗時與列數）。',
      '快照管理改為獨立面板、可拖曳調整寬度，未開啟檔案時也能檢視與管理。',
      '狀態列新增「一鍵清除所有篩選與排序」。',
      '點選快照可開成預覽分頁。',
    ],
  },
  {
    version: '0.2.0',
    date: '2026-06-10',
    changes: [
      '匯入管線改版：Parquet 改為就地串流查詢，可開啟遠大於記憶體的檔案。',
      'CSV 維持具現化（CREATE TABLE AS），捲動與排序更順。',
      '收斂支援格式：移除 JSON 與非 UTF-8 CSV（偵測到 Big5 時提示先另存為 CSV UTF-8）。',
      '匯入超過建議大小上限時顯示警告（CSV 1GB、Excel 100MB、Parquet 10GB）。',
    ],
  },
  {
    version: '0.1.0',
    date: '2026-06-09',
    changes: [
      '首個版本：在瀏覽器內檢視大量明細帳。',
      '支援開啟 CSV、XLSX、XLS、Parquet。',
      '各欄位篩選（文字仿 Excel 勾選式、數字／日期範圍）與排序。',
      '快照：暫存篩選＋排序結果，可複製為 TSV、下載 CSV／XLSX／Parquet、多選批次打包成 ZIP。',
      '百萬列虛擬滾動；狀態列即時顯示篩選後筆數與數值欄合計／平均。',
      '資料與快照以 OPFS 持久化（磁盤模式）。',
    ],
  },
];

export const CURRENT_VERSION = CHANGELOG[0].version;
