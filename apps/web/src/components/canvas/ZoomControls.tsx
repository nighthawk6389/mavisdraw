import React from 'react';
import { Map as MapIcon, Maximize, Minus, Plus } from 'lucide-react';
import { useViewportStore } from '../../stores/viewportStore';
import { useUIStore } from '../../stores/uiStore';
import { getCanvasController } from './canvasController';
import { shortcut } from '../../utils/platform';
import { useCompact } from '../../hooks/useNarrow';

const icon = { size: 16, strokeWidth: 1.75, 'aria-hidden': true } as const;

/** The zoom readout and controls, always visible on the canvas. */
export default function ZoomControls() {
  const zoom = useViewportStore((s) => s.zoom);
  const percent = Math.round(zoom * 100);
  const showMinimap = useUIStore((s) => s.showMinimap);
  // (Fingers zoom a phone; the overview is with its other views)
  const compact = useCompact();

  return (
    <div
      className="ui-island ui-chrome pointer-events-auto flex items-center gap-0.5 p-1 text-sm"
      data-testid="zoom-controls"
    >
      {!compact && (
        <button
          type="button"
          className="ui-icon-btn"
          aria-label="Zoom out"
          data-tip={`Zoom out  ·  ${shortcut('Mod+-')}`}
          data-tip-side="top"
          onClick={() => getCanvasController()?.zoomOut()}
        >
          <Minus {...icon} />
        </button>
      )}
      <button
        type="button"
        className="ui-icon-btn w-14 text-[13px] font-medium tabular-nums text-ui-fg"
        aria-label={`Zoom ${percent}%, reset to 100%`}
        data-tip={`Reset to 100%  ·  ${shortcut('Mod+0')}`}
        data-tip-side="top"
        data-testid="zoom-level"
        onClick={() => getCanvasController()?.resetZoom()}
      >
        {percent}%
      </button>
      {!compact && (
        <>
          <button
            type="button"
            className="ui-icon-btn"
            aria-label="Zoom in"
            data-tip={`Zoom in  ·  ${shortcut('Mod+=')}`}
            data-tip-side="top"
            onClick={() => getCanvasController()?.zoomIn()}
          >
            <Plus {...icon} />
          </button>
          <div className="mx-0.5 h-5 w-px bg-ui-border" aria-hidden="true" />
          <button
            type="button"
            className="ui-icon-btn"
            aria-label="Overview map"
            aria-pressed={showMinimap}
            data-tip="Overview map  ·  M"
            data-tip-side="top"
            data-testid="minimap-toggle"
            onClick={() => useUIStore.getState().toggleMinimap()}
          >
            <MapIcon {...icon} />
          </button>
        </>
      )}
      <button
        type="button"
        className="ui-icon-btn"
        aria-label="Zoom to fit"
        data-tip={`Zoom to fit  ·  ${shortcut('Shift+1')}`}
        data-tip-side="top"
        onClick={() => getCanvasController()?.zoomToFit()}
      >
        <Maximize {...icon} />
      </button>
    </div>
  );
}
