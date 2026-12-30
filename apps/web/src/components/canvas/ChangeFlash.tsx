import { useChangeFlashStore, FLASH_MS } from '../../stores/changeFlashStore';
import { useViewportStore } from '../../stores/viewportStore';
import { useDiagramStore } from '../../stores/diagramStore';
import ChangeOutline from '../version/ChangeOutline';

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
  return (
    <svg
      key={flash.id}
      className="pointer-events-none absolute inset-0 z-10 h-full w-full animate-change-flash"
      style={{ animationDuration: `${FLASH_MS}ms` }}
      data-testid="change-flash"
      aria-hidden
    >
      <g transform={`translate(${scrollX} ${scrollY}) scale(${zoom})`}>
        {flash.changes.map((c) => (
          <g key={`${c.kind}-${c.id}`} data-kind={c.kind}>
            <ChangeOutline change={c} zoom={zoom} room={8} />
          </g>
        ))}
      </g>
    </svg>
  );
}
