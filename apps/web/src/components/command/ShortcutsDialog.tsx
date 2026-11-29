import React, { useRef } from 'react';
import { useModalDialog } from '../ui/useModalDialog';
import { shortcut } from '../../utils/platform';
import { ALIGN_SHORTCUTS } from '../../editor/actions';

type Row = [keys: string, what: string];

const k = shortcut;

const GROUPS: { title: string; rows: Row[] }[] = [
  {
    title: 'Tools',
    rows: [
      ['V', 'Select (Alt+drag: lasso)'],
      ['H · Space+drag', 'Pan'],
      ['R · E · D', 'Rectangle, ellipse, diamond'],
      ['B · U', 'Datastore, queue'],
      ['A · L', 'Arrow, line'],
      ['P · X', 'Draw, erase'],
      ['T', 'Text (or double-click the canvas)'],
      ['O', 'Portal: a nested diagram'],
      ['C', 'Comment'],
      ['Q', 'Keep the tool after drawing'],
    ],
  },
  {
    title: 'Edit',
    rows: [
      [`${k('Mod+Z')} · ${k('Mod+Shift+Z')}`, 'Undo, redo'],
      [`${k('Mod+C')} · ${k('Mod+X')} · ${k('Mod+V')}`, 'Copy, cut, paste (at the pointer)'],
      [k('Mod+Shift+V'), 'Paste in place'],
      [`${k('Mod+Alt+C')} · ${k('Mod+Alt+V')}`, 'Copy style, paste style'],
      [k('Mod+D'), 'Duplicate'],
      [k('Alt+Arrow'), 'Duplicate beside'],
      ['Enter', 'Edit the label · open a portal'],
      ['Delete', 'Delete'],
      [`${k('Mod+G')} · ${k('Mod+Shift+G')}`, 'Group, ungroup'],
      [k('Mod+Shift+L'), 'Lock, unlock'],
      [`${k('Mod+]')} · ${k('Mod+[')}`, 'Forward, backward (with Shift: front, back)'],
    ],
  },
  {
    title: 'Arrange',
    rows: [
      ['Arrows', 'Nudge (Shift: 10 px)'],
      ...ALIGN_SHORTCUTS.map((a): Row => [k(a.keys), a.label]),
      [`${k('Shift+Alt+H')} · ${k('Shift+Alt+V')}`, 'Equal gaps across, down'],
      [`${k('Shift+H')} · ${k('Shift+V')}`, 'Flip horizontally, vertically'],
      [k('Shift+Alt+T'), 'Tidy up the layout'],
    ],
  },
  {
    title: 'View',
    rows: [
      [`${k('Mod+=')} · ${k('Mod+-')} · ${k('Mod+0')}`, 'Zoom in, out, 100%'],
      [`${k('Shift+1')} · ${k('Shift+2')}`, 'Zoom to fit, to the selection'],
      ['M', 'Overview map'],
      [k('Alt+1'), 'Diagram tree'],
      [k('Shift+Alt+D'), 'Dark mode'],
      [`${k('Mod+↑')} · ${k('Alt+↑')}`, 'Up to the parent diagram'],
      [k('Mod+K'), 'Search and commands'],
      ['?', 'These shortcuts'],
    ],
  },
  {
    title: 'Files',
    rows: [
      [k('Mod+S'), 'Versions'],
      [k('Mod+Shift+E'), 'Export'],
      [k('Mod+O'), 'Import'],
      [k('Shift+Alt+C'), 'Copy as PNG'],
    ],
  },
];

/** Every shortcut on one page (`?`, or "Keyboard shortcuts" in the palette). */
export default function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog(dialogRef, onClose);
  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-[rgb(10_12_18/0.36)] backdrop-blur-[3px] animate-fade-in p-4 pt-[8vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        data-testid="shortcuts-dialog"
        className="w-[760px] max-w-full rounded-2xl border border-ui-border bg-ui-surface p-5 shadow-dialog animate-dialog-in"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 id="shortcuts-title" className="text-base font-semibold text-ui-fg">
            Keyboard shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded px-2 py-1 text-ui-subtle hover:bg-ui-hover hover:text-ui-muted"
          >
            ×
          </button>
        </div>
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {GROUPS.map((group) => (
            <section key={group.title} aria-label={group.title}>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-ui-subtle">
                {group.title}
              </h3>
              <dl className="text-sm">
                {group.rows.map(([keys, what]) => (
                  <div key={keys + what} className="flex items-baseline gap-3 py-0.5">
                    <dt className="w-40 shrink-0 font-mono text-xs text-ui-muted">{keys}</dt>
                    <dd className="text-ui-fg">{what}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
