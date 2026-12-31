import React, { useState, useCallback, useEffect } from 'react';
import { useUIStore } from '../../stores/uiStore';
import { useVersionStore } from '../../stores/versionStore';
import { useDiagramStore } from '../../stores/diagramStore';
import { usePermissionStore } from '../../stores/permissionStore';
import { useSelectionStore } from '../../stores/selectionStore';
import { getCanvasController } from '../canvas/canvasController';
import { highlightBounds, type ElementChange } from '../../versions/diff';
import { useCompareDiff } from './useCompareDiff';
import { PanelHeader } from '../ui/Panel';
import VersionPreviewDialog from './VersionPreviewDialog';

function formatDate(timestamp: number): string {
  const d = new Date(timestamp);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHrs = Math.floor(diffMs / 3600000);

  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHrs < 24) return `${diffHrs}h ago`;

  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const KIND_STYLE: Record<ElementChange['kind'], string> = {
  added: 'bg-ui-success/15 text-ui-success',
  changed: 'bg-ui-warning/15 text-ui-warning',
  removed: 'bg-ui-danger/10 text-ui-danger',
};

/** Jump to a change: select it if it still exists, otherwise center on its ghost. */
function focusChange(change: ElementChange): void {
  const b = highlightBounds(change.element);
  if (change.kind === 'removed') {
    useSelectionStore.getState().clearSelection();
  } else {
    useSelectionStore.getState().select(change.id);
  }
  getCanvasController()?.centerOn?.({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
}

export default function VersionHistoryPanel() {
  const showVersionHistory = useUIStore((s) => s.showVersionHistory);
  const toggleVersionHistory = useUIStore((s) => s.toggleVersionHistory);
  const snapshots = useVersionStore((s) => s.snapshots);
  const saveSnapshot = useVersionStore((s) => s.saveSnapshot);
  const isLoading = useVersionStore((s) => s.isLoading);
  const activeDiagramId = useDiagramStore((s) => s.activeDiagramId);
  const canEditProject = usePermissionStore((s) => s.canEdit);
  const compare = useVersionStore((s) => s.compare);
  const diff = useCompareDiff();

  const [newLabel, setNewLabel] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Versions of the diagram on screen (shared with everyone on the project)
  useEffect(() => {
    if (showVersionHistory) {
      void useVersionStore.getState().load(activeDiagramId);
    }
  }, [showVersionHistory, activeDiagramId]);

  const handleSave = useCallback(async () => {
    if (!newLabel.trim()) return;
    setIsSaving(true);
    try {
      await saveSnapshot(newLabel.trim());
      setNewLabel('');
    } finally {
      setIsSaving(false);
    }
  }, [newLabel, saveSnapshot]);

  if (!showVersionHistory) return null;

  return (
    <aside
      aria-label="Version history"
      className="ui-side-panel w-64 border-l"
      data-testid="version-history"
    >
      <PanelHeader
        title="Version history"
        closeLabel="Close version history"
        onClose={toggleVersionHistory}
      />

      {/* Save new version */}
      {canEditProject && (
        <div className="px-3 py-2 border-b bg-ui-sunken">
          <div className="flex gap-1">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSave();
              }}
              placeholder="Version label..."
              className="flex-1 text-xs border rounded px-2 py-1 bg-ui-surface"
            />
            <button
              onClick={handleSave}
              disabled={isSaving || !newLabel.trim()}
              className="ui-btn ui-btn-primary ui-btn-sm"
            >
              Save
            </button>
          </div>
        </div>
      )}

      {/* What changed since the version being compared */}
      {compare && diff && (
        <div
          className="max-h-[45%] overflow-y-auto border-b bg-ui-warning/5"
          data-testid="diff-list"
        >
          <div className="sticky top-0 flex items-center justify-between bg-ui-warning/10 px-3 py-1.5 text-[11px] font-medium text-ui-fg">
            <span className="truncate">Since “{compare.title}”</span>
            <button
              type="button"
              className="text-ui-warning hover:underline"
              onClick={() => useVersionStore.getState().stopCompare()}
            >
              Done
            </button>
          </div>
          {diff.changes.length === 0 && (
            <p className="px-3 py-3 text-xs text-ui-subtle">
              Nothing has changed since this version.
            </p>
          )}
          <ul>
            {diff.changes.map((c) => (
              <li key={`${c.kind}-${c.id}`}>
                <button
                  type="button"
                  data-testid="diff-item"
                  className="flex w-full items-start gap-2 px-3 py-1.5 text-left hover:bg-ui-warning/10"
                  onClick={() => focusChange(c)}
                >
                  <span
                    className={`mt-0.5 rounded px-1 text-[9px] font-semibold uppercase ${KIND_STYLE[c.kind]}`}
                  >
                    {c.kind}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium text-ui-fg">{c.name}</span>
                    {c.details.length > 0 && (
                      <span className="block truncate text-[11px] text-ui-subtle">
                        {c.details.join(' · ')}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Snapshot list */}
      <div className="flex-1 overflow-y-auto">
        {isLoading && (
          <div className="px-3 py-4 text-xs text-ui-subtle text-center">Loading...</div>
        )}

        {!isLoading && snapshots.length === 0 && (
          <div className="px-3 py-4 text-xs text-ui-subtle text-center">No versions saved yet.</div>
        )}

        {snapshots.map((snapshot) => (
          <div
            key={snapshot.id}
            data-testid="version-entry"
            className="px-3 py-2 border-b hover:bg-ui-hover group"
          >
            <div className="flex items-start justify-between">
              <div className="flex-1 min-w-0">
                <button
                  type="button"
                  className="block max-w-full truncate text-left text-xs font-medium text-ui-fg hover:underline"
                  title="Look at this version"
                  onClick={() => useVersionStore.getState().startPreview(snapshot.id)}
                >
                  {snapshot.label || `Version ${snapshot.version}`}
                </button>
                <div className="text-[10px] text-ui-subtle mt-0.5 flex items-center gap-1">
                  <span>{formatDate(new Date(snapshot.createdAt).getTime())}</span>
                  {snapshot.trigger === 'auto' && (
                    <span className="bg-ui-border text-ui-subtle px-1 rounded text-[9px]">
                      auto
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-ui-subtle">
                  {snapshot.elementCount} elements
                  {!!snapshot.levelCount && ` · ${snapshot.levelCount} nested`}
                </div>
              </div>

              <div className="flex gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 coarse:opacity-100 transition-opacity ml-2">
                <button
                  onClick={() =>
                    compare?.snapshotId === snapshot.id
                      ? useVersionStore.getState().stopCompare()
                      : void useVersionStore.getState().startCompare(snapshot.id)
                  }
                  className={`text-[10px] px-1.5 py-0.5 rounded ${
                    compare?.snapshotId === snapshot.id
                      ? 'bg-ui-warning/20 text-ui-warning'
                      : 'bg-ui-hover text-ui-fg hover:bg-ui-hover'
                  }`}
                  title="Show what changed since this version"
                  aria-pressed={compare?.snapshotId === snapshot.id}
                >
                  Compare
                </button>
                <button
                  onClick={() => useVersionStore.getState().startPreview(snapshot.id)}
                  className="text-[10px] px-1.5 py-0.5 bg-ui-accent-soft text-ui-accent rounded hover:bg-ui-accent-soft"
                  title={
                    canEditProject
                      ? 'Look at this version, and restore it if you want'
                      : 'Look at this version'
                  }
                >
                  Preview
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <VersionPreviewDialog />
    </aside>
  );
}
