// 確定性進度任務(如把 Parquet 複製進 OPFS):有明確的 done/total 可顯示 %。
// 純 observer 模組,UI 以 useSyncExternalStore 訂閱。

export interface TaskProgress {
  label: string;
  done: number;
  total: number;
}

let current: TaskProgress | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const fn of listeners) fn();
}

export function getTask(): TaskProgress | null {
  return current;
}

export function subscribeTask(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** 開始/更新一個進度任務。done/total 為位元組或列數皆可。 */
export function setTask(label: string, done: number, total: number): void {
  current = { label, done, total };
  emit();
}

export function clearTask(): void {
  if (current !== null) {
    current = null;
    emit();
  }
}
