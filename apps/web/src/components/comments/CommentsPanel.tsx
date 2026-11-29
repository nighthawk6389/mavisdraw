import React, { useMemo, useState } from 'react';
import { useCommentsStore } from '../../stores/commentsStore';
import { useDiagramStore } from '../../stores/diagramStore';
import { useToolStore } from '../../stores/toolStore';
import { initials, relativeTime } from './commentUtils';

type Scope = 'level' | 'all';

/**
 * Every comment in the project, on every nested level. Clicking a thread
 * drills to its diagram and opens it.
 */
export default function CommentsPanel() {
  const panelOpen = useCommentsStore((s) => s.panelOpen);
  const threads = useCommentsStore((s) => s.threads);
  const showResolved = useCommentsStore((s) => s.showResolved);
  const activeThreadId = useCommentsStore((s) => s.activeThreadId);
  const diagrams = useDiagramStore((s) => s.diagrams);
  const activeDiagramId = useDiagramStore((s) => s.activeDiagramId);
  const [scope, setScope] = useState<Scope>('all');

  const list = useMemo(
    () =>
      Array.from(threads.values())
        .filter((t) => t.comments.length > 0)
        .filter((t) => showResolved || !t.resolvedAt)
        .filter((t) => scope === 'all' || t.diagramId === activeDiagramId)
        .sort(
          (a, b) =>
            new Date(b.comments[b.comments.length - 1].createdAt).getTime() -
            new Date(a.comments[a.comments.length - 1].createdAt).getTime(),
        ),
    [threads, showResolved, scope, activeDiagramId],
  );

  const openCount = useMemo(
    () => Array.from(threads.values()).filter((t) => !t.resolvedAt).length,
    [threads],
  );

  if (!panelOpen) return null;

  return (
    <aside
      className="flex w-72 flex-col overflow-hidden border-l bg-ui-surface"
      aria-label="Comments"
      data-testid="comments-panel"
    >
      <div className="flex items-center justify-between border-b px-3 py-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-ui-fg">
          Comments <span className="font-normal text-ui-subtle">({openCount} open)</span>
        </h3>
        <button
          type="button"
          aria-label="Close comments"
          className="text-sm text-ui-subtle hover:text-ui-muted"
          onClick={() => useCommentsStore.getState().setPanelOpen(false)}
        >
          &times;
        </button>
      </div>

      <div className="flex items-center gap-2 border-b bg-ui-sunken px-3 py-2 text-xs">
        <div className="flex overflow-hidden rounded border border-ui-border-strong" role="tablist">
          {(['all', 'level'] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={scope === s}
              className={`px-2 py-0.5 ${scope === s ? 'bg-ui-surface font-medium text-ui-fg' : 'text-ui-subtle'}`}
              onClick={() => setScope(s)}
            >
              {s === 'all' ? 'All levels' : 'This level'}
            </button>
          ))}
        </div>
        <label className="ml-auto flex items-center gap-1 text-ui-muted">
          <input
            type="checkbox"
            checked={showResolved}
            onChange={(e) => useCommentsStore.getState().setShowResolved(e.target.checked)}
          />
          Resolved
        </label>
      </div>

      <ul className="flex-1 overflow-y-auto">
        {list.length === 0 && (
          <li className="px-3 py-6 text-center text-xs text-ui-subtle">
            No comments yet. Press{' '}
            <button
              type="button"
              className="rounded bg-ui-hover px-1 font-mono text-ui-muted"
              onClick={() => useToolStore.getState().setTool('comment')}
            >
              C
            </button>{' '}
            and click anywhere to start a thread.
          </li>
        )}
        {list.map((t) => {
          const first = t.comments[0];
          const replies = t.comments.length - 1;
          const where = diagrams.get(t.diagramId)?.title ?? 'Diagram';
          return (
            <li key={t.id}>
              <button
                type="button"
                data-testid="comments-panel-item"
                className={`w-full border-b px-3 py-2 text-left hover:bg-ui-hover ${
                  t.id === activeThreadId ? 'bg-ui-accent-soft' : ''
                }`}
                onClick={() => void useCommentsStore.getState().goToThread(t.id)}
              >
                <div className="flex items-center gap-2 text-[11px] text-ui-subtle">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-100 text-[9px] font-semibold text-indigo-700">
                    {initials(first.author.name)}
                  </span>
                  <span className="font-medium text-ui-fg">{first.author.name}</span>
                  <span>{relativeTime(t.comments[t.comments.length - 1].createdAt)}</span>
                  {t.resolvedAt && (
                    <span className="rounded bg-green-100 px-1 text-[10px] text-green-700">
                      resolved
                    </span>
                  )}
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-ui-fg">{first.body}</p>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-ui-subtle">
                  {(scope === 'all' || t.diagramId !== activeDiagramId) && (
                    <span className="truncate" title={`On ${where}`}>
                      ⧉ {where}
                    </span>
                  )}
                  {replies > 0 && (
                    <span>
                      {replies} {replies === 1 ? 'reply' : 'replies'}
                    </span>
                  )}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
