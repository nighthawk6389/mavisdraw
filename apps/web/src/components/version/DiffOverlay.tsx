import React, { useEffect } from 'react';
import { useVersionStore } from '../../stores/versionStore';
import { useViewportStore } from '../../stores/viewportStore';
import { useDiagramStore } from '../../stores/diagramStore';
import { highlightBounds, summarize } from '../../versions/diff';
import ChangeOutline, { CHANGE_COLORS as COLORS } from './ChangeOutline';
import { useCompareDiff } from './useCompareDiff';

/**
 * Comparing with a version: outlines what was added (green) and changed
 * (amber) on the canvas, and draws what was removed as red dashed ghosts.
 */
export default function DiffOverlay() {
  const compare = useVersionStore((s) => s.compare);
  const diagramId = useDiagramStore((s) => s.activeDiagramId);
  const zoom = useViewportStore((s) => s.zoom);
  const scrollX = useViewportStore((s) => s.scrollX);
  const scrollY = useViewportStore((s) => s.scrollY);
  const diff = useCompareDiff();

  // Comparing is about one diagram: leaving it ends the comparison
  useEffect(() => {
    const c = useVersionStore.getState().compare;
    if (c && c.diagramId !== diagramId) useVersionStore.getState().stopCompare();
  }, [diagramId]);

  if (!compare || !diff) return null;

  return (
    <>
      <svg
        className="pointer-events-none absolute inset-0 z-10 h-full w-full"
        data-testid="diff-overlay"
        aria-hidden
      >
        <g transform={`translate(${scrollX} ${scrollY}) scale(${zoom})`}>
          {diff.changes.map((c) => {
            const b = highlightBounds(c.element);
            const color = COLORS[c.kind];
            return (
              <g key={`${c.kind}-${c.id}`} data-kind={c.kind}>
                <ChangeOutline change={c} zoom={zoom} room={6} />
                {c.kind === 'removed' && (
                  <text
                    x={b.x + b.width / 2}
                    y={b.y + b.height / 2}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={13 / zoom}
                    fill={color}
                    fontFamily="system-ui, sans-serif"
                  >
                    {c.name}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      <div
        className="absolute left-1/2 top-3 z-30 flex -translate-x-1/2 items-center gap-3 rounded-full border border-ui-border bg-ui-surface/95 px-4 py-1.5 text-xs shadow-md backdrop-blur"
        role="status"
        data-testid="diff-banner"
      >
        <span className="text-ui-muted">
          Changes since <span className="font-semibold text-ui-fg">{compare.title}</span>
        </span>
        <span className="flex items-center gap-2 font-medium">
          <Legend color={COLORS.added} label={`${diff.added} added`} />
          <Legend color={COLORS.changed} label={`${diff.changed} changed`} />
          <Legend color={COLORS.removed} label={`${diff.removed} removed`} />
        </span>
        {diff.changes.length === 0 && <span className="text-ui-subtle">{summarize(diff)}</span>}
        <button
          type="button"
          className="rounded-full bg-ui-hover px-2 py-0.5 text-ui-fg hover:bg-ui-hover"
          onClick={() => useVersionStore.getState().stopCompare()}
        >
          Done
        </button>
      </div>
    </>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1 text-ui-fg">
      <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  );
}
