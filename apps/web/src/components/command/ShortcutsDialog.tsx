import React, { useRef } from 'react';
import { useModalDialog } from '../ui/useModalDialog';
import { shortcut } from '../../utils/platform';
import { ALIGN_SHORTCUTS } from '../../editor/actions';
import { CloseButton } from '../ui/Panel';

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
      ['S', 'The shape last picked from the shapes menu (hexagon, cloud, star…)'],
      ['A · L', 'Arrow, line'],
      ['P · X', 'Draw, erase'],
      ['T', 'Text: click, or drag a box to wrap in (or double-click the canvas)'],
      ['N', 'Sticky note (Tab while writing: another beside it)'],
      ['F', 'Frame: a named area whose contents move with it'],
      [k('Shift+T'), 'Table'],
      ['O', 'Nested diagram: a box that opens into one of its own'],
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
      [k('Mod+Arrow'), 'Add the next shape, connected (or click an arrow by a hovered shape)'],
      ['Enter', 'Edit the label · open a nested diagram'],
      ['F2', 'Edit the label, or rename a nested diagram or a frame'],
      ['Type', 'With one shape selected: write its label'],
      ['Delete', 'Delete'],
      [`${k('Mod+G')} · ${k('Mod+Shift+G')}`, 'Group, ungroup'],
      [k('Mod+Shift+L'), 'Lock, unlock'],
      [`${k('Mod+B')} · ${k('Mod+I')} · ${k('Mod+U')}`, 'Bold, italic, underline'],
      [`${k('Mod+Shift+X')} · ${k('Mod+E')}`, 'Strikethrough, code'],
      [k('Mod+K'), 'While writing: link the selected words'],
      [
        `${k('Mod+Shift+8')} · ${k('Mod+Shift+7')}`,
        'Bulleted, numbered list (or start a line with - or 1.)',
      ],
      [k('Mod+Alt+K'), 'Link the shape to a page or a diagram'],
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
    title: 'Tables',
    rows: [
      ['Enter', 'Into the cells · write in the one picked'],
      ['Type', 'Replace what a cell says'],
      ['Tab · Enter', 'While writing: the next cell, the one below'],
      [k('Shift+Enter'), 'A new line in the cell'],
      ['Arrows', 'From cell to cell (Shift: pick more)'],
      [`${k('Shift+Space')} · ${k('Ctrl+Space')}`, 'The whole row, the whole column'],
      [k('Alt+Arrow'), 'Move the row or column picked'],
      [k('Mod+D'), 'Fill the cells from the first · copy the row or column'],
      ['Delete', 'Empty the cells · remove the row or column'],
      ['Esc', 'Back to the table'],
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

/** Side by side, about as long as each other. */
const COLUMNS = [
  ['Tools', 'View'],
  ['Edit', 'Files'],
  ['Arrange', 'Tables'],
].map((titles) => titles.map((title) => GROUPS.find((g) => g.title === title)!));

/** The keys of a shortcut, one by one: "Ctrl+Shift+Z" or "⌘⇧Z". */
export function keysOf(combo: string): string[] {
  return combo.match(/[⌘⇧⌥]|[^⌘⇧⌥+]+/g) ?? [combo];
}

/** Shortcuts as key caps, alternatives beside each other. */
function Keys({ of }: { of: string }) {
  return (
    <>
      {of.split(' · ').map((combo) => (
        <span key={combo} className="inline-flex items-center gap-0.5">
          {keysOf(combo).map((key) => (
            <kbd key={key} className="ui-kbd">
              {key}
            </kbd>
          ))}
        </span>
      ))}
    </>
  );
}

/** Every shortcut on one page (`?`, or "Keyboard shortcuts" in the palette). */
export default function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog(dialogRef, onClose);
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgb(10_12_18/0.36)] backdrop-blur-[3px] animate-fade-in p-4"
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
        className="flex max-h-full w-[1040px] max-w-full flex-col rounded-2xl border border-ui-border bg-ui-surface shadow-dialog animate-dialog-in"
      >
        <div className="flex items-center justify-between border-b border-ui-border py-3 pl-5 pr-3">
          <h2 id="shortcuts-title" className="text-base font-semibold text-ui-fg">
            Keyboard shortcuts
          </h2>
          <CloseButton onClick={onClose} />
        </div>
        <div className="grid min-h-0 gap-x-8 gap-y-5 overflow-y-auto p-5 sm:grid-cols-2 lg:grid-cols-3">
          {COLUMNS.map((groups) => (
            <div key={groups[0].title} className="space-y-5">
              {groups.map((group) => (
                <section key={group.title} aria-label={group.title}>
                  <h3 className="ui-label mb-1.5">{group.title}</h3>
                  <dl className="text-[13px]">
                    {group.rows.map(([keys, what]) => (
                      <div
                        key={keys + what}
                        className="flex items-start justify-between gap-3 py-1"
                      >
                        <dt className="order-2 flex shrink-0 flex-wrap justify-end gap-1.5">
                          <Keys of={keys} />
                        </dt>
                        <dd className="pt-0.5 leading-snug text-ui-fg">{what}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
