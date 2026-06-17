import { useCallback, useRef, useState } from 'react';
import type { DatasetMeta } from '../types/dataset';
import { detectFormat, readHead } from '../lib/importers/detect';
import { detectEncoding } from '../lib/importers/encoding';
import { humanSize, limitFor } from '../lib/importers/limits';
import { importAnyFile } from '../lib/importers/orchestrator';
import { useDatasets } from '../store/datasets';
import { useUi } from '../store/ui';
import { getMessages } from '../i18n';

// 目前只有 Excel 需要精靈（CSV 非 UTF-8 直接拒、Parquet 串流模式直接開）。
export type WizardType = 'xlsx';

export interface PendingWizard {
  type: WizardType;
  file: File;
}

/** 管理檔案匯入流程：自動匯入或開啟精靈，並以佇列逐一處理多檔。 */
export function useImportManager() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const queueRef = useRef<File[]>([]);
  const resolveRef = useRef<(() => void) | null>(null);
  const [currentWizard, setCurrentWizard] = useState<PendingWizard | null>(null);
  const [importing, setImporting] = useState(false);
  const addDataset = useDatasets((s) => s.addDataset);
  const toast = useUi((s) => s.toast);

  const waitForWizard = useCallback(
    (type: WizardType, file: File): Promise<void> =>
      new Promise((resolve) => {
        resolveRef.current = resolve;
        setCurrentWizard({ type, file });
      }),
    [],
  );

  const finishWizard = useCallback(() => {
    setCurrentWizard(null);
    const r = resolveRef.current;
    resolveRef.current = null;
    r?.();
  }, []);

  /** 嘗試自動匯入；成功回 true，失敗回 false（不 toast 由呼叫端決定）。 */
  const tryAutoImport = useCallback(
    async (file: File): Promise<{ ok: true } | { ok: false; error: unknown }> => {
      try {
        const meta = await importAnyFile(file, {
          onInfo: (msg) => toast('info', msg),
        });
        addDataset(meta);
        const m = getMessages();
        const n = meta.rowCount.toLocaleString();
        if (meta.kind === 'view' && meta.persisted) {
          toast('success', m.import.importedSaved(meta.displayName, n));
        } else if (meta.kind === 'view') {
          const diskMode = useUi.getState().persistent === true;
          toast(
            'info',
            diskMode
              ? m.import.openedHandleUnsupported(m.errors.opfsHandleUnsupported, meta.displayName, n)
              : m.import.openedMemory(meta.displayName, n),
          );
        } else {
          toast('success', m.import.imported(meta.displayName, n));
        }
        return { ok: true };
      } catch (err) {
        console.warn('自動匯入失敗', file.name, err);
        return { ok: false, error: err };
      }
    },
    [addDataset, toast],
  );

  const processQueue = useCallback(async () => {
    setImporting(true);
    try {
      while (queueRef.current.length > 0) {
        const file = queueRef.current.shift()!;
        try {
          // 讀較大樣本以利編碼判斷（純 ASCII 開頭、後段才出現 Big5 的情況）。
          const head = await readHead(file, 65536);
          const fmt = detectFormat(file.name, head);

          const m = getMessages();
          if (fmt === 'unknown') {
            toast('error', m.import.unsupportedFormat(file.name));
            continue;
          }

          // 軟大小警告：超過建議上限先讓使用者確認。
          const limit = limitFor(fmt);
          if (limit !== undefined && file.size > limit) {
            const proceed = confirm(
              m.import.oversizeConfirm(file.name, humanSize(file.size), humanSize(limit)),
            );
            if (!proceed) {
              toast('info', m.import.skipped(file.name));
              continue;
            }
          }

          if (fmt === 'csv') {
            const enc = detectEncoding(head);
            // 僅支援 UTF-8；非 UTF-8（如 Big5）直接拒絕並提示另存。
            if (enc.confident && enc.encoding === 'utf-8') {
              const res = await tryAutoImport(file);
              if (!res.ok) {
                toast('error', m.import.csvImportFailed(file.name));
              }
            } else {
              toast('error', m.import.csvNonUtf8(file.name));
            }
          } else if (fmt === 'parquet') {
            const res = await tryAutoImport(file);
            if (!res.ok) {
              const detail =
                res.error instanceof Error ? res.error.message : String(res.error ?? '');
              toast('error', m.import.parquetFailed(file.name, detail || m.import.parquetInvalid));
            }
          } else if (fmt === 'xlsx' || fmt === 'xls') {
            await waitForWizard('xlsx', file);
          }
        } catch (err) {
          toast(
            'error',
            getMessages().import.processFailed(
              file.name,
              err instanceof Error ? err.message : String(err),
            ),
          );
        }
      }
    } finally {
      setImporting(false);
    }
  }, [tryAutoImport, waitForWizard, toast]);

  const enqueue = useCallback(
    (files: FileList | File[]) => {
      queueRef.current.push(...Array.from(files));
      if (!importing && !currentWizard) void processQueue();
    },
    [importing, currentWizard, processQueue],
  );

  const openPicker = useCallback(() => inputRef.current?.click(), []);

  const onInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files) enqueue(e.target.files);
      e.target.value = '';
    },
    [enqueue],
  );

  // 精靈回呼。
  const onWizardComplete = useCallback(
    (metas: DatasetMeta[]) => {
      const msg = getMessages();
      for (const meta of metas) {
        addDataset(meta);
        toast('success', msg.import.imported(meta.displayName, meta.rowCount.toLocaleString()));
      }
      finishWizard();
    },
    [addDataset, toast, finishWizard],
  );

  const onWizardCancel = useCallback(() => {
    toast('info', getMessages().import.canceled);
    finishWizard();
  }, [toast, finishWizard]);

  const onWizardError = useCallback(
    (msg: string) => {
      toast('error', getMessages().import.failed(msg));
    },
    [toast],
  );

  return {
    inputRef,
    openPicker,
    onInputChange,
    enqueue,
    importing,
    currentWizard,
    onWizardComplete,
    onWizardCancel,
    onWizardError,
  };
}
