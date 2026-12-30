import React from 'react';
import { useElementsStore } from '../../stores/elementsStore';
import { usePermissionStore } from '../../stores/permissionStore';
import { getCanvasController } from './canvasController';
import { shortcut } from '../../utils/platform';
import { Redo2, Undo2 } from 'lucide-react';

const buttonClass = 'ui-icon-btn disabled:cursor-default';

/** Undo and redo beside the zoom (Excalidraw, tldraw, Miro): not everyone knows the keys. */
export default function UndoRedoControls() {
  // Booleans: re-renders only when undo or redo becomes (un)available
  const canUndo = useElementsStore((s) => s.canUndo());
  const canRedo = useElementsStore((s) => s.canRedo());
  const editable = usePermissionStore((s) => s.canEdit);
  if (!editable) return null;

  const run = (redo: boolean) => {
    const store = useElementsStore.getState();
    if (redo) store.redo();
    else store.undo();
    getCanvasController()?.invalidate();
  };

  return (
    <div
      className="ui-island ui-chrome pointer-events-auto flex items-center gap-0.5 p-1"
      data-testid="undo-redo"
    >
      <button
        type="button"
        className={buttonClass}
        aria-label="Undo"
        data-tip={`Undo  ·  ${shortcut('Mod+Z')}`}
        data-tip-side="top"
        disabled={!canUndo}
        onClick={() => run(false)}
      >
        <Undo2 size={17} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={buttonClass}
        aria-label="Redo"
        data-tip={`Redo  ·  ${shortcut('Mod+Shift+Z')}`}
        data-tip-side="top"
        disabled={!canRedo}
        onClick={() => run(true)}
      >
        <Redo2 size={17} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
