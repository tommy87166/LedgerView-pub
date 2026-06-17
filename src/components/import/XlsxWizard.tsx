import { useEffect, useMemo, useState } from 'react';
import type { DatasetMeta } from '../../types/dataset';
import { XlsxWorkerSession } from '../../lib/importers/xlsx/client';
import { guessHeaderRow } from '../../lib/importers/xlsx/header-guess';
import {
  deriveColumnSpecs,
  importXlsxSheetConfigured,
} from '../../lib/importers/wizard-api';
import type {
  AOA,
  CellType,
  ColumnSpec,
  SheetInfo,
} from '../../lib/importers/xlsx/protocol';
import { useMessages } from '../../i18n';

interface Props {
  file: File;
  onComplete: (metas: DatasetMeta[]) => void;
  onCancel: () => void;
  onError: (msg: string) => void;
}

const PREVIEW_LIMIT = 30;

export function XlsxWizard({ file, onComplete, onCancel, onError }: Props) {
  const t = useMessages();
  const TYPE_OPTIONS: { value: CellType; label: string }[] = [
    { value: 'text', label: t.wizard.typeText },
    { value: 'number', label: t.wizard.typeNumber },
    { value: 'date', label: t.wizard.typeDate },
    { value: 'datetime', label: t.wizard.typeDatetime },
    { value: 'boolean', label: t.wizard.typeBoolean },
  ];
  const [session, setSession] = useState<XlsxWorkerSession | null>(null);
  const [sheets, setSheets] = useState<SheetInfo[]>([]);
  const [previews, setPreviews] = useState<Record<string, AOA>>({});
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [focused, setFocused] = useState<string>('');
  const [headerRow, setHeaderRow] = useState<Record<string, number>>({});
  const [columns, setColumns] = useState<Record<string, ColumnSpec[]>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => {
    const s = new XlsxWorkerSession();
    setSession(s);
    let cancelled = false;
    (async () => {
      try {
        const buffer = await file.arrayBuffer();
        const resp = await s.open(buffer);
        if (cancelled) return;
        setSheets(resp.sheets);
        setPreviews(resp.previews);
        const first = resp.sheets.find((x) => x.rows > 0) ?? resp.sheets[0];
        if (first) {
          const hr = guessHeaderRow(resp.previews[first.name] ?? []);
          setFocused(first.name);
          setChecked(new Set([first.name]));
          setHeaderRow({ [first.name]: hr });
          setColumns({
            [first.name]: deriveColumnSpecs(resp.previews[first.name] ?? [], hr),
          });
        }
      } catch (err) {
        if (!cancelled) onError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      s.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  const ensureSheetInit = (name: string) => {
    if (headerRow[name] === undefined) {
      const hr = guessHeaderRow(previews[name] ?? []);
      setHeaderRow((m) => ({ ...m, [name]: hr }));
      setColumns((m) => ({ ...m, [name]: deriveColumnSpecs(previews[name] ?? [], hr) }));
    }
  };

  const onFocus = (name: string) => {
    ensureSheetInit(name);
    setFocused(name);
  };

  const toggleChecked = (name: string) => {
    ensureSheetInit(name);
    setChecked((s) => {
      const next = new Set(s);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const setHeaderRowFor = (name: string, idx: number) => {
    setHeaderRow((m) => ({ ...m, [name]: idx }));
    setColumns((m) => ({ ...m, [name]: deriveColumnSpecs(previews[name] ?? [], idx) }));
  };

  const setColumnType = (name: string, colIndex: number, type: CellType) => {
    setColumns((m) => {
      const specs = (m[name] ?? []).map((c, i) => (i === colIndex ? { ...c, type } : c));
      return { ...m, [name]: specs };
    });
  };

  const focusedPreview = previews[focused] ?? [];
  const focusedHeader = headerRow[focused] ?? 0;
  const focusedColumns = columns[focused] ?? [];

  const onConfirm = async () => {
    if (!session || checked.size === 0) return;
    setBusy(true);
    const metas: DatasetMeta[] = [];
    try {
      const names = [...checked];
      for (let i = 0; i < names.length; i++) {
        const name = names[i];
        ensureSheetInit(name);
        const hr = headerRow[name] ?? guessHeaderRow(previews[name] ?? []);
        const cols = columns[name] ?? deriveColumnSpecs(previews[name] ?? [], hr);
        const meta = await importXlsxSheetConfigured(
          session,
          file,
          names.length,
          { sheetName: name, headerRowIndex: hr, columns: cols },
          (done, total) => setProgress(Math.round(((i + done / total) / names.length) * 100)),
        );
        metas.push(meta);
      }
      onComplete(metas);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const previewRows = useMemo(
    () => focusedPreview.slice(0, PREVIEW_LIMIT),
    [focusedPreview],
  );

  return (
    <div className="modal-backdrop">
      <div className="modal">
        <div className="modal-header">{t.wizard.title(file.name)}</div>
        <div className="modal-body">
          {loading ? (
            <div className="hint">{t.wizard.reading}</div>
          ) : (
            <>
              <div className="field-row">
                <label>{t.wizard.sheet}</label>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {sheets.map((s) => (
                    <span
                      key={s.name}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '2px 8px',
                        borderRadius: 6,
                        border: '1px solid var(--lv-border)',
                        background: s.name === focused ? '#dbeafe' : 'transparent',
                        cursor: 'pointer',
                      }}
                      onClick={() => onFocus(s.name)}
                    >
                      <input
                        type="checkbox"
                        checked={checked.has(s.name)}
                        onChange={() => toggleChecked(s.name)}
                        onClick={(e) => e.stopPropagation()}
                      />
                      {s.name}
                      <span className="hint">
                        （{s.rows.toLocaleString()}×{s.cols}）
                      </span>
                    </span>
                  ))}
                </div>
              </div>

              <div className="field-row">
                <label>{t.wizard.headerRow}</label>
                <select
                  value={focusedHeader}
                  onChange={(e) => setHeaderRowFor(focused, Number(e.target.value))}
                >
                  {previewRows.map((_, i) => (
                    <option key={i} value={i}>
                      {t.wizard.rowN(i + 1)}
                    </option>
                  ))}
                </select>
                <span className="hint">{t.wizard.headerRowHint}</span>
              </div>

              <div style={{ overflow: 'auto', maxHeight: '38vh', marginBottom: 10 }}>
                <table className="preview-table">
                  <tbody>
                    {previewRows.map((row, ri) => (
                      <tr
                        key={ri}
                        className={ri === focusedHeader ? 'header-row' : ''}
                        onClick={() => setHeaderRowFor(focused, ri)}
                        style={{ cursor: 'pointer' }}
                      >
                        <td className="hint">{ri + 1}</td>
                        {(row as unknown[]).map((cell, ci) => (
                          <td key={ci}>{cell == null ? '' : String(cell)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="field-row">
                <label>{t.wizard.columnType}</label>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {focusedColumns.map((c, i) => (
                  <span
                    key={i}
                    style={{ display: 'inline-flex', flexDirection: 'column', gap: 2 }}
                  >
                    <span className="hint" style={{ maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {c.name}
                    </span>
                    <select
                      value={c.type}
                      onChange={(e) => setColumnType(focused, i, e.target.value as CellType)}
                    >
                      {TYPE_OPTIONS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="modal-footer">
          {progress != null && <span className="hint">{t.wizard.importingPct(progress)}</span>}
          <button className="btn" onClick={onCancel} disabled={busy}>
            {t.common.cancel}
          </button>
          <button
            className="btn primary"
            onClick={onConfirm}
            disabled={busy || loading || checked.size === 0}
          >
            {busy ? t.wizard.importing : t.wizard.importNSheets(checked.size)}
          </button>
        </div>
      </div>
    </div>
  );
}
