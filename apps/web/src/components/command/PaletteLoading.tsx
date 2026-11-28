import React from 'react';

/** What was typed into the palette before its code arrived (it loads on first use). */
let draft = '';
/** Enter was pressed meanwhile: the palette runs its first match once it's here. */
let enterPressed = false;

/**
 * What was typed (and whether Enter was pressed) while the palette loaded.
 * Read during render, so it only looks: React may render and throw away a
 * render more than once. The palette clears it once it's on screen.
 */
export function peekPaletteDraft(): { text: string; enter: boolean } {
  return { text: draft, enter: enterPressed };
}

export function clearPaletteDraft(): void {
  draft = '';
  enterPressed = false;
}

/**
 * The palette's search box, shown while the palette itself loads: what's
 * typed goes into it, not to the canvas (the first keys after Ctrl/Cmd+K
 * used to switch tools), and the palette picks it up.
 */
export default function PaletteLoading({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/20 pt-[12vh]">
      <div className="w-[560px] max-w-[calc(100vw-32px)] overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl">
        <input
          autoFocus
          aria-label="Search shapes, diagrams and commands"
          placeholder="Jump to a shape or diagram, or run a command…"
          className="w-full border-b border-gray-100 px-4 py-3 text-base outline-none"
          defaultValue={draft}
          onChange={(e) => {
            draft = e.target.value;
            enterPressed = false;
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') enterPressed = true;
            if (e.key === 'Escape') {
              draft = '';
              enterPressed = false;
              onClose();
            }
          }}
        />
      </div>
    </div>
  );
}
