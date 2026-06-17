import { useEffect, useState, useSyncExternalStore } from 'react';
import { getActivity, subscribeActivity } from '../../lib/duckdb/activity';
import { getTask, subscribeTask } from '../../lib/ui/task';

// 查詢執行超過此毫秒才顯示「查詢中」,避免快查詢閃爍。
const SHOW_QUERY_AFTER_MS = 500;

export function ActivityOverlay() {
  const activity = useSyncExternalStore(subscribeActivity, getActivity);
  const task = useSyncExternalStore(subscribeTask, getTask);
  const [, forceTick] = useState(0);

  // 進行中時定期 re-render,更新計時與百分比。
  useEffect(() => {
    if (!activity && !task) return;
    const id = window.setInterval(() => forceTick((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, [activity, task]);

  // 確定性任務(匯入/複製到 OPFS)優先,顯示百分比進度卡片。
  if (task) {
    const pct = task.total > 0 ? Math.min(100, Math.round((task.done / task.total) * 100)) : 0;
    return (
      <div className="task-overlay">
        <div className="task-card">
          <div className="task-label">
            {task.label}…{pct}%
          </div>
          <div className="task-bar">
            <div className="task-bar-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>
    );
  }

  // 查詢計時(只在執行超過門檻才顯示)。
  if (activity) {
    const elapsed = Date.now() - activity.startedAt;
    if (elapsed < SHOW_QUERY_AFTER_MS) return null;
    return (
      <div className="query-indicator">
        <span className="spinner" />
        {activity.label} {Math.round(elapsed / 1000)}s…
      </div>
    );
  }

  return null;
}
