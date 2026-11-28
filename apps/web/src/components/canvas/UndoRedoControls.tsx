import React from 'react';
import { useElementsStore } from '../../stores/elementsStore';
import { usePermissionStore } from '../../stores/permissionStore';
import { getCanvasController } from './canvasController';
import { shortcut } from '../../utils/platform';
import { RedoIcon, UndoIcon } from '../toolbar/icons';

const buttonClass =
  'flex h-8 w-9 items-center justify-center text-gray-600 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-default disabled:text-gray-300 disabled:hover:bg-transparent';

/** Bottom-left undo and redo (Excalidraw, tldraw, Miro): not everyone knows the keys. */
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
      className="absolute bottom-3 left-3 z-20 flex items-center overflow-hidden rounded-lg border border-gray-200 bg-white/95 shadow-sm backdrop-blur"
      data-testid="undo-redo"
    >
      <button
        type="button"
        className={buttonClass}
        aria-label="Undo"
        title={`Undo (${shortcut('Mod+Z')})`}
        disabled={!canUndo}
        onClick={() => run(false)}
      >
        <UndoIcon />
      </button>
      <button
        type="button"
        className={buttonClass}
        aria-label="Redo"
        title={`Redo (${shortcut('Mod+Shift+Z')})`}
        disabled={!canRedo}
        onClick={() => run(true)}
      >
        <RedoIcon />
      </button>
    </div>
  );
}
