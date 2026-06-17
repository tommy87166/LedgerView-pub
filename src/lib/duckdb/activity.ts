// 追蹤「目前進行中的查詢」(供 UI 顯示「查詢中 Xs」計時)。
// 純 observer 模組:queue.ts 只依賴此檔,UI 以 useSyncExternalStore 訂閱。
// 只計時、不取消。

export interface Activity {
  label: string;
  startedAt: number;
}

let current: Activity | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const fn of listeners) fn();
}

export function getActivity(): Activity | null {
  return current;
}

export function subscribeActivity(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function beginActivity(label: string): void {
  current = { label, startedAt: Date.now() };
  emit();
}

export function endActivity(): void {
  if (current !== null) {
    current = null;
    emit();
  }
}
