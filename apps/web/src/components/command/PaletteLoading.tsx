import React from 'react';

/** What was typed into the palette before its code arrived (it loads on first use). */
let draft = '';

/** The text typed while the palette was loading, once (the palette starts with it). */
export function takePaletteDraft(): string {
  const text = draft;
  draft = '';
  return text;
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
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              draft = '';
              onClose();
            }
          }}
        />
      </div>
    </div>
  );
}
