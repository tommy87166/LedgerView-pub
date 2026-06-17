import { ROWNUM_COL } from '../../types/dataset';
import { quoteIdent } from '../sql/ident';
import { stringLiteral } from '../sql/literal';
import { getDuckDB } from '../duckdb/db';
import { runQuery } from '../duckdb/queue';
import { registerFile, registerOpfsFile } from './register';
import {
  copyFileToOpfs,
  estimateAvailable,
  getOpfsParquetHandle,
  removeOpfsFile,
} from '../opfs/files';
import { humanSize } from './limits';
import { setTask, clearTask } from '../ui/task';
import { makeTableName } from '../util/ids';
import { getMessages } from '../../i18n';

export interface ParquetView {
  /** DuckDB 中的 VIEW 名稱。 */
  viewName: string;
  /** 已註冊的虛擬檔名（OPFS 名稱或 FileReader 虛擬名）。 */
  fileRef: string;
  /** true = 複製進 OPFS、隨機讀且持久化；false = FileReader session-only（記憶體模式 fallback）。 */
  persisted: boolean;
}

function createParquetView(viewName: string, fileRef: string): Promise<unknown> {
  // file_row_number 提供「固定原始序號」（列號欄用），RENAME 成內部欄名 __rownum__；
  // describeTable 會把它從使用者欄位清單剔除。
  return runQuery(
    `CREATE OR REPLACE VIEW ${quoteIdent(viewName)} AS ` +
      `SELECT * RENAME (file_row_number AS ${quoteIdent(ROWNUM_COL)}) ` +
      `FROM read_parquet(${stringLiteral(fileRef)}, file_row_number=true)`,
  );
}

/**
 * 某些瀏覽器（如 Safari）無法把 OPFS 的 FileSystemFileHandle 結構化複製進 worker
 * （DataCloneError：「The object can not be cloned.」），BROWSER_FSACCESS 註冊因而失敗。
 * 偵測到一次後就記住，之後的 Parquet 直接走記憶體模式、不再浪費一次 OPFS 複製。
 */
let opfsHandleRegisterable = true;

function isUncloneableError(err: unknown): boolean {
  const e = err as { name?: string; message?: string } | null;
  return e?.name === 'DataCloneError' || /clone/i.test(e?.message ?? '');
}

/** 記憶體模式：FileReader 註冊、session-only（重開需重開）。 */
async function importParquetMemory(file: File): Promise<ParquetView> {
  const fileRef = `${makeTableName('pq')}.parquet`;
  await registerFile(fileRef, file);
  const viewName = makeTableName();
  await createParquetView(viewName, fileRef);
  return { viewName, fileRef, persisted: false };
}

/**
 * 以「就地查詢」開啟 Parquet（建 VIEW，不具現化）。
 * - 磁盤模式（OPFS 可用且 handle 可註冊）：串流複製進 OPFS → sync handle 註冊 → 讀取快且**持久化**。
 * - 記憶體模式 fallback：FileReader 註冊、session-only（OPFS 不可用，或 Safari 無法註冊 handle）。
 */
export async function importParquetView(file: File): Promise<ParquetView> {
  const { persistent } = await getDuckDB();

  if (persistent && opfsHandleRegisterable) {
    // 先檢查 OPFS 可用空間。
    const available = await estimateAvailable();
    if (file.size > available) {
      throw new Error(
        getMessages().errors.opfsInsufficient(humanSize(file.size), humanSize(available)),
      );
    }
    const opfsName = `${makeTableName('pq')}.parquet`;
    try {
      await copyFileToOpfs(file, opfsName, (done, total) =>
        setTask(getMessages().activity.importing, done, total),
      );
      const handle = await getOpfsParquetHandle(opfsName);
      await registerOpfsFile(opfsName, handle);
      const viewName = makeTableName();
      await createParquetView(viewName, opfsName);
      return { viewName, fileRef: opfsName, persisted: true };
    } catch (err) {
      // 失敗時清掉半成品的 OPFS 檔，改走記憶體模式。
      await removeOpfsFile(opfsName).catch(() => {});
      if (isUncloneableError(err)) {
        opfsHandleRegisterable = false;
        console.warn(getMessages().errors.opfsHandleUnsupported, err);
      } else {
        console.warn('OPFS Parquet 路徑失敗，改用記憶體模式（不保存）。', err);
      }
    } finally {
      clearTask();
    }
  }

  return importParquetMemory(file);
}

/**
 * 重新整理後還原一個已持久化的 Parquet view：重新取得 OPFS handle、重新註冊、重建 VIEW。
 * 失敗（duckdb-wasm OPFS reload bug）由呼叫端優雅處理。
 */
export async function reopenOpfsParquetView(
  viewName: string,
  opfsName: string,
): Promise<void> {
  const handle = await getOpfsParquetHandle(opfsName);
  await registerOpfsFile(opfsName, handle);
  await createParquetView(viewName, opfsName);
}
