# 架構決策紀錄（DECISIONS）

本檔記錄 LedgerView 匯入管線的關鍵決策與理由，供後續維護參考。

## 1. 支援格式收斂：移除 JSON 與非 UTF-8 CSV

- **決策**：只支援 CSV（UTF-8）、XLSX、XLS、Parquet。移除 JSON 與非 UTF-8 CSV（如 Big5）。
- **理由**：
  - JSON 在明細帳情境幾乎不用，維護成本不划算。
  - 非 UTF-8 CSV 需整檔轉碼進記憶體（峰值約 2× 檔案），是文字路徑記憶體最差者；
    且台灣使用者可在 Excel 直接「另存為 CSV UTF-8」，成本極低。
- **行為**：偵測到非 UTF-8 CSV 時不轉碼，直接提示「請另存為 CSV UTF-8 再匯入」；JSON 不在 accept 清單。
- **保留**：`encoding.ts` 的 `detectEncoding` 仍保留，用途從「轉碼」改為「判斷是否 UTF-8 → 否則拒絕」。

## 2. CSV 維持 CTAS 具現化

- **決策**：CSV 仍 `CREATE TABLE AS SELECT * FROM read_csv(...)`（具現化成 base table）。
- **理由**：CSV 是行式、無統計、無法跳過；若改就地查詢，每次捲動/排序都要重掃整檔，體驗差。
  一次具現化後，查詢打在欄式、有統計、OPFS 常駐的 table 上，又能持久化、跨重新整理還原。

## 3. Parquet 改為「就地查詢」（VIEW）：OPFS 模式持久化、記憶體模式 session-only

- **決策**：Parquet 用 `CREATE VIEW v AS SELECT * FROM read_parquet('<註冊檔>')`，不具現化。
  - **磁盤模式（OPFS 可用）**：串流複製進 OPFS（顯示 % 進度）→ 以 `BROWSER_FSACCESS`
    sync access handle 註冊讀取（隨機讀快很多）→ 寫入 `_lv_datasets`、**持久化**（重開仍在）。
    啟動時重新註冊 OPFS 檔 + 重建 VIEW。UI 徽章「Parquet」。
  - **記憶體模式 fallback**：FileReader 註冊、**session-only**（不寫 meta，重開需重開）。UI 徽章「Parquet串流模式」。
- **理由**：
  - Parquet 是欄式且帶 row-group 統計 → 欄位/條件下推、隨機存取，就地查詢效率高，可開遠大於記憶體的檔
    （移除「建表記憶體牆」）。`count(*)` 直接讀 footer metadata，極快。
  - OPFS 的 sync access handle 比 FileReader（Blob.slice）**隨機讀快很多**，且檔案隨 OPFS 持久化。
- **OPFS reload bug 的處理**：duckdb-wasm「重開後重讀 OPFS Parquet」有未解 bug（#1658、#2111，Chrome/Edge）。
  → `restoreDatasets()` 對每個 view 重新註冊+重建時 **try/catch**，失敗者排除並提示「請重新匯入」，**不讓 App 崩潰**。
- **「就地查詢就無限制了嗎」/ row group 的關係**：否。
  - 取任何列都得先讀+解壓「第一個 **row group**」（parquet 的最小讀取單位是 row group→column chunk→page）。
    `LIMIT 200` 限制的是**輸出**列數，不是**讀取**量。
  - 若檔案 row group 很大（超大檔常見），讀一組就要把好幾 GB 解壓進 was→ **撞 4GB 記憶體**，OPFS 也救不了
    （OPFS 只快了 I/O，記憶體上限不變）。
  - **超大檔的解**：用 `npm run repartition`（見 `scripts/repartition-parquet.mjs`）先把 row group 切小、依大小切多檔，
    再進瀏覽器。瀏覽器版甜蜜點約單位數 GB、row group 中等。

## 3a. 超大 Parquet 前處理 CLI

- **`scripts/repartition-parquet.mjs`**（`npm run repartition`）：用桌面 DuckDB（`@duckdb/node-api`）把一個 Parquet
  以 `COPY … (FORMAT PARQUET, ROW_GROUP_SIZE N, FILE_SIZE_BYTES 'SIZE')` 重寫成「小 row group + 多個小檔」，
  讓瀏覽器內 DuckDB 讀得動。可選 `--where` 先篩選縮量。

## 4. rowid 取捨（就地 VIEW 的關鍵）

- **背景**：分頁穩定靠在 `ORDER BY` 末端附加 `rowid` 作決勝鍵（排序鍵相同時各區塊不重不漏）。
  但 `read_parquet` 的 VIEW **沒有 rowid**。
- **決策**：`buildOrderBy(sortModel, columns, appendRowid)` 增加 `appendRowid` 參數；
  base table 傳 `true`，VIEW 傳 `false`。VIEW 無排序時整段 `ORDER BY` 省略（走檔案掃描序）。
  來源種類由 `DatasetMeta.kind: 'table' | 'view'` 一路傳進 `buildPageQuery` / `buildSnapshotQuery`。
- **代價**：VIEW 上若以「有重複值的欄」排序，跨區塊分頁時相同值的列相對順序可能有極小幅變動；
  唯讀檢視可接受。其餘查詢（WHERE、聚合、DISTINCT、count）對 table/VIEW 完全相同。

## 5. 快照一律具現化且持久化

- **決策**：快照 = `CREATE TABLE snap_<uid> AS SELECT * FROM <來源> WHERE … ORDER BY …` + `_lv_snapshots` 一列。
  即使來源是 Parquet 串流 VIEW，快照也具現化成 base table 並持久化。CTAS 的 `ORDER BY` 依來源
  `kind` 決定是否含 rowid。
- **理由**：快照是 session-only Parquet 的**持久化出口**——把真正要保留的篩選子集固化下來，
  既避開 OPFS Parquet reload bug，又只佔子集大小。

## 6. 檔案大小軟警告

- **決策**：讀檔時若 `file.size` 超過該格式建議上限即跳 `confirm`（可繼續）。門檻：
  **CSV 1 GB、XLSX/XLS 100 MB、Parquet 10 GB**（見 `src/lib/importers/limits.ts`）。
- **理由**：CSV/XLSX 受具現化/SheetJS 記憶體限制，門檻低；Parquet 就地查詢，門檻可高。
  皆為軟警告而非硬擋，因數字是估計值、且使用者情況各異。

## 7. UI 狀態指示文案

- topbar 整體儲存模式：**「磁盤模式（保存進度）」**（OPFS）／**「記憶體模式（不保存進度）」**（fallback）。
- Parquet 分頁徽章：**「Parquet串流模式」**（分頁層級的例外：沒存進資料庫、不保存進度）。
- 兩者層級不同：topbar 代表整個 DB 是否落盤；分頁徽章代表該 Parquet 是就地查詢的例外。
