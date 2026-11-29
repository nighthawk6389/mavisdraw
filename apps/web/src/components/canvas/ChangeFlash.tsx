import { useChangeFlashStore, FLASH_MS } from '../../stores/changeFlashStore';
import { useViewportStore } from '../../stores/viewportStore';
import { useDiagramStore } from '../../stores/diagramStore';
import { highlightBounds, type ChangeKind } from '../../versions/diff';

const COLORS: Record<ChangeKind, string> = {
  added: '#2f9e44',
  changed: '#f08c00',
  removed: '#e03131',
};

/**
 * What an apply just did, outlined for a moment as version compare does:
 * added in green, changed in amber, removed as a red dashed ghost.
 */
export default function ChangeFlash() {
  const flash = useChangeFlashStore((s) => s.flash);
  const diagramId = useDiagramStore((s) => s.activeDiagramId);
  const zoom = useViewportStore((s) => s.zoom);
  const scrollX = useViewportStore((s) => s.scrollX);
  const scrollY = useViewportStore((s) => s.scrollY);
  if (!flash || flash.diagramId !== diagramId) return null;
  const pad = 8 / zoom;
  return (
    <svg
      key={flash.id}
      className="pointer-events-none absolute inset-0 z-10 h-full w-full animate-change-flash"
      style={{ animationDuration: `${FLASH_MS}ms` }}
      data-testid="change-flash"
      aria-hidden
    >
      <g transform={`translate(${scrollX} ${scrollY}) scale(${zoom})`}>
        {flash.changes.map((c) => {
          const b = highlightBounds(c.element);
          return (
            <rect
              key={`${c.kind}-${c.id}`}
              data-kind={c.kind}
              x={b.x - pad}
              y={b.y - pad}
              width={b.width + pad * 2}
              height={b.height + pad * 2}
              rx={8 / zoom}
              fill={c.kind === 'removed' ? 'rgba(224,49,49,0.06)' : 'none'}
              stroke={COLORS[c.kind]}
              strokeWidth={2.5}
              strokeDasharray={c.kind === 'removed' ? '6 4' : undefined}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </g>
    </svg>
  );
}
