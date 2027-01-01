import React, { useEffect, useRef, useState } from 'react';
import { importText } from '../../import/importText';
import { miroBoardIn } from '../../import/miroLink';
import { useUIStore } from '../../stores/uiStore';
import { getCanvasController } from '../canvas/canvasController';
import { useModalDialog } from '../ui/useModalDialog';
import { chooseImportFile } from './ImportHandler';

const EXAMPLE = `flowchart LR
  user((Customer)) -->|HTTPS| web[Web App]
  web --> api
  subgraph backend [Checkout Backend]
    api[API Gateway] -->|gRPC| orders[Orders Service]
    orders --> db[(Orders DB)]
    orders -. publishes .-> bus[[Event Bus]]
  end`;

const PLACEHOLDER = `Paste a .mavisdraw file's contents (JSON), a map in MavisDraw Markdown,
a Mermaid diagram (flowchart, sequence, class, state or entity relationship),
a README with some in it, Excalidraw JSON or draw.io XML.

${EXAMPLE}`;

/**
 * Import by pasting text (a .mavisdraw file's JSON, a map in MavisDraw's
 * Markdown, Mermaid, Excalidraw or draw.io) or by choosing a file. Nested
 * levels and subgraphs become portals you can double-click into.
 */
export default function ImportDialog({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog(dialogRef, onClose);

  useEffect(() => areaRef.current?.focus(), []);

  const fromMiro = (link: string) => {
    onClose();
    useUIStore.getState().setMiroImport(link);
  };

  const submit = async () => {
    if (!text.trim()) return;
    if (miroBoardIn(text)) {
      fromMiro(text.trim());
      return;
    }
    setBusy(true);
    const ok = await importText(text);
    setBusy(false);
    if (ok) {
      onClose();
      getCanvasController()?.zoomToSelection();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgb(10_12_18/0.36)] backdrop-blur-[3px] animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-dialog-title"
        className="w-[640px] max-w-[calc(100vw-32px)] rounded-2xl border border-ui-border bg-ui-surface p-5 shadow-dialog animate-dialog-in"
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit();
        }}
      >
        <h2 id="import-dialog-title" className="text-base font-semibold text-ui-fg">
          Import
        </h2>
        <p className="mt-1 text-sm text-ui-subtle">
          Paste a diagram as text, or choose a file: .mavisdraw, .md, .mmd, .excalidraw, .drawio, or
          an SVG or PNG saved from these apps with the diagram inside. It joins this diagram as one
          undoable step; levels and <code className="text-ui-fg">subgraph</code>s become nested
          diagrams you can double-click into. You can also paste any of these straight onto the
          canvas.
        </p>
        <textarea
          ref={areaRef}
          aria-label="Diagram to import"
          spellCheck={false}
          className="mt-3 h-64 w-full resize-y rounded-md border border-ui-border-strong p-3 font-mono text-xs outline-none focus:border-ui-accent focus:ring-2 focus:ring-ui-accent/15"
          placeholder={PLACEHOLDER}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="flex gap-3">
            <button
              type="button"
              className="text-sm text-ui-accent hover:text-ui-accent-hover"
              onClick={() => {
                onClose();
                chooseImportFile();
              }}
            >
              Choose a file…
            </button>
            <button
              type="button"
              className="text-sm text-ui-accent hover:text-ui-accent-hover"
              onClick={() => fromMiro('')}
            >
              From Miro…
            </button>
            <button
              type="button"
              className="text-sm text-ui-accent hover:text-ui-accent-hover"
              onClick={() => setText(EXAMPLE)}
            >
              Use an example
            </button>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="rounded-md px-3 py-1.5 text-sm text-ui-muted hover:bg-ui-hover"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || !text.trim()}
              className="ui-btn ui-btn-primary"
              onClick={() => void submit()}
            >
              {busy ? 'Importing…' : 'Import'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
