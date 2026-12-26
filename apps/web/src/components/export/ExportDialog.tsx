import React, { useState, useCallback, useMemo, useRef } from 'react';
import { useUIStore } from '../../stores/uiStore';
import { useCanvasStyleStore } from '../../stores/canvasStyleStore';
import {
  CANVAS_BACKGROUND,
  CANVAS_STYLES,
  dressElement,
  type CanvasStyle,
} from '../../editor/canvasStyle';
import { useElementsStore } from '../../stores/elementsStore';
import { removedLevels } from '../../editor/removedLevels';
import { useDiagramStore } from '../../stores/diagramStore';
import {
  exportToMavisDrawFile,
  createMavisDrawBlob,
} from '@mavisdraw/export';
import { exportToSvg, exportToPdf } from '@mavisdraw/export';
import { portalContents } from '@mavisdraw/export/portal-contents';
import { renderElementsToPng } from '../../utils/exportImage';
import { whenFontsReady } from '../../utils/fonts';
import { CanvasRenderer } from '../canvas/CanvasRenderer';
import { sortByStacking } from '../../stores/elementsStore';
import {
  exportToExcalidraw,
  exportToDrawio,
  exportToMermaid,
  exportToMiro,
} from '@mavisdraw/compat';
import { serializeScene, toStructurizrDsl } from '@mavisdraw/llm';
import { useModelStore } from '../../stores/modelStore';
import type { ExportFormat } from '@mavisdraw/types';
import { useModalDialog } from '../ui/useModalDialog';
import { CloseButton } from '../ui/Panel';
import Select from '../ui/Select';

const FORMAT_OPTIONS: { value: ExportFormat; label: string; ext: string }[] = [
  { value: 'mavisdraw', label: 'MavisDraw (.mavisdraw)', ext: '.mavisdraw' },
  { value: 'png', label: 'PNG Image', ext: '.png' },
  { value: 'svg', label: 'SVG Image', ext: '.svg' },
  { value: 'pdf', label: 'PDF Document', ext: '.pdf' },
  { value: 'excalidraw', label: 'Excalidraw (.excalidraw)', ext: '.excalidraw' },
  { value: 'drawio', label: 'draw.io (.drawio)', ext: '.drawio' },
  { value: 'miro', label: 'Miro JSON', ext: '.json' },
  { value: 'llm-text', label: 'LLM-Readable Text (.md)', ext: '.md' },
  { value: 'structurizr', label: 'Structurizr DSL — C4 model (.dsl)', ext: '.dsl' },
  { value: 'mermaid', label: 'Mermaid flowchart (.mmd)', ext: '.mmd' },
];

const SCALES = [
  { value: '1', label: '1x' },
  { value: '2', label: '2x' },
  { value: '3', label: '3x' },
];

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** The format picked last time (per browser); a picture to start with. */
const FORMAT_KEY = 'mavisdraw:export-format';
function lastFormat(): ExportFormat {
  try {
    const stored = localStorage.getItem(FORMAT_KEY);
    if (stored && FORMAT_OPTIONS.some((o) => o.value === stored)) return stored as ExportFormat;
  } catch {
    // Storage blocked: the default
  }
  return 'png';
}

export default function ExportDialog() {
  const showExportDialog = useUIStore((s) => s.showExportDialog);
  const toggleExportDialog = useUIStore((s) => s.toggleExportDialog);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog(dialogRef, toggleExportDialog, showExportDialog);
  const renderMode = useUIStore((s) => s.renderMode);
  // Pictures come out in the look chosen here: yours, unless you pick the other
  const viewerStyle = useCanvasStyleStore((s) => s.style);
  const [pickedLook, setPickedLook] = useState<CanvasStyle | null>(null);
  const look = pickedLook ?? viewerStyle;
  const lookBackground = CANVAS_BACKGROUND[look].background;

  const [format, setFormatState] = useState<ExportFormat>(lastFormat);
  const setFormat = (next: ExportFormat) => {
    setFormatState(next);
    try {
      localStorage.setItem(FORMAT_KEY, next);
    } catch {
      // This visit only
    }
  };
  const [includeBackground, setIncludeBackground] = useState(true);
  const [scale, setScale] = useState(2);
  const [embedScene, setEmbedScene] = useState(true);
  const [includeNested, setIncludeNested] = useState(true);
  const [isExporting, setIsExporting] = useState(false);

  const handleExport = useCallback(async () => {
    setIsExporting(true);
    try {
      const elementsMap = useElementsStore.getState().elements;
      // Not levels whose component was deleted
      const removed = removedLevels(useDiagramStore.getState().diagrams, elementsMap);
      const diagrams = Array.from(useDiagramStore.getState().diagrams.values()).filter(
        (d) => !removed.has(d.id),
      );
      const activeDiagramId = useDiagramStore.getState().activeDiagramId;
      const rootDiagramId = useDiagramStore.getState().diagramPath[0] || activeDiagramId;

      const allElements = Array.from(elementsMap.values()).filter(
        (el) => !removed.has(el.diagramId),
      );
      const currentElements = includeNested
        ? allElements
        : allElements.filter((el) => el.diagramId === activeDiagramId);

      const diagramTitle = diagrams.find((d) => d.id === activeDiagramId)?.title || 'diagram';
      const filename = diagramTitle.replace(/[^a-zA-Z0-9-_]/g, '_');

      switch (format) {
        case 'mavisdraw': {
          const file = exportToMavisDrawFile(diagrams, currentElements, rootDiagramId, {
            renderMode,
            viewBackgroundColor: '#ffffff',
            gridEnabled: true,
            gridSize: 20,
          });
          const blob = createMavisDrawBlob(file);
          downloadBlob(blob, `${filename}.mavisdraw`);
          break;
        }

        case 'svg': {
          const dressed = currentElements.map((el) => dressElement(el, look));
          const svgString = exportToSvg(dressed, {
            format: 'svg',
            includeBackground,
            scale: 1,
            includeNestedDiagrams: includeNested,
            renderMode,
            padding: 20,
          }, includeBackground ? lookBackground : undefined, (id) => portalContents(elementsMap, id));
          const blob = new Blob([svgString], { type: 'image/svg+xml' });
          downloadBlob(blob, `${filename}.svg`);
          break;
        }

        case 'excalidraw': {
          const excFile = exportToExcalidraw(currentElements, {
            viewBackgroundColor: '#ffffff',
            gridSize: 20,
          });
          const blob = new Blob([JSON.stringify(excFile, null, 2)], {
            type: 'application/json',
          });
          downloadBlob(blob, `${filename}.excalidraw`);
          break;
        }

        case 'drawio': {
          const elementsByDiagram = new Map<string, typeof currentElements>();
          for (const el of currentElements) {
            const arr = elementsByDiagram.get(el.diagramId) ?? [];
            arr.push(el);
            elementsByDiagram.set(el.diagramId, arr);
          }
          const xml = exportToDrawio(diagrams, elementsByDiagram);
          const blob = new Blob([xml], { type: 'application/xml' });
          downloadBlob(blob, `${filename}.drawio`);
          break;
        }

        case 'miro': {
          const miroData = exportToMiro(currentElements);
          const blob = new Blob([JSON.stringify(miroData, null, 2)], {
            type: 'application/json',
          });
          downloadBlob(blob, `${filename}-miro.json`);
          break;
        }

        case 'llm-text': {
          const scene = {
            diagrams: includeNested ? diagrams : diagrams.filter((d) => d.id === activeDiagramId),
            elements: currentElements,
            rootDiagramId,
          };
          const markdown = serializeScene(scene, diagramTitle);
          const blob = new Blob([markdown], { type: 'text/markdown' });
          downloadBlob(blob, `${filename}.md`);
          break;
        }

        case 'mermaid': {
          // From this level down (the whole map from the top), nested systems as subgraphs
          const elementsByDiagram = new Map<string, typeof allElements>();
          for (const el of allElements) {
            const arr = elementsByDiagram.get(el.diagramId) ?? [];
            arr.push(el);
            elementsByDiagram.set(el.diagramId, arr);
          }
          if (!includeNested) {
            for (const id of elementsByDiagram.keys()) {
              if (id !== activeDiagramId) elementsByDiagram.delete(id);
            }
          }
          const text = exportToMermaid(activeDiagramId, elementsByDiagram);
          downloadBlob(new Blob([text], { type: 'text/plain' }), `${filename}.mmd`);
          break;
        }

        case 'structurizr': {
          // The whole project's model (every level), as the server has it now
          await useModelStore.getState().refresh();
          const model = useModelStore.getState().model;
          if (!model) throw new Error('The architecture model isn’t available offline');
          const rootTitle = diagrams.find((d) => d.id === rootDiagramId)?.title || 'Architecture';
          const dsl = toStructurizrDsl(model, { name: rootTitle });
          const blob = new Blob([dsl], { type: 'text/plain' });
          downloadBlob(blob, `${rootTitle.replace(/[^a-zA-Z0-9-_]/g, '_')}.dsl`);
          break;
        }

        case 'png': {
          // PNG shows the current diagram; with "embed scene" on, the file
          // re-imports as an editable diagram.
          const visible = allElements.filter((el) => el.diagramId === activeDiagramId);
          const blob = await renderElementsToPng(visible, {
            renderMode,
            scale,
            background: includeBackground ? lookBackground : null,
            embedScene: embedScene ? { diagrams, rootDiagramId } : null,
            canvasStyle: look,
          });
          downloadBlob(blob, `${filename}.png`);
          break;
        }

        case 'pdf': {
          await whenFontsReady();
          const renderer = new CanvasRenderer(
            document.createElement('canvas'),
            document.createElement('canvas'),
          );
          const elementsByDiagram = new Map<string, typeof allElements>();
          for (const el of allElements) {
            const arr = elementsByDiagram.get(el.diagramId) ?? [];
            arr.push(el);
            elementsByDiagram.set(el.diagramId, arr);
          }
          for (const [id, els] of elementsByDiagram) elementsByDiagram.set(id, sortByStacking(els));
          renderer.setElementsContext(allElements.filter((el) => !el.isDeleted));
          renderer.setCanvasStyle(look);
          // Active diagram first, then the rest of the hierarchy (one page each)
          const ordered = [
            ...diagrams.filter((d) => d.id === activeDiagramId),
            ...diagrams.filter((d) => d.id !== activeDiagramId),
          ].map((d) => ({ ...d, viewBackgroundColor: lookBackground }));
          const blob = await exportToPdf(
            ordered,
            elementsByDiagram,
            {
              format: 'pdf',
              includeBackground,
              scale,
              includeNestedDiagrams: includeNested,
              renderMode,
              multiPage: includeNested,
              pageSize: 'auto',
            },
            (ctx, element, mode) => renderer.renderElement(ctx, element, mode),
          );
          downloadBlob(blob, `${filename}.pdf`);
          break;
        }
      }

      toggleExportDialog();
    } catch (err) {
      console.error('Export failed:', err);
      alert('Export failed. Check console for details.');
    } finally {
      setIsExporting(false);
    }
  }, [
    format,
    includeBackground,
    scale,
    embedScene,
    includeNested,
    renderMode,
    look,
    lookBackground,
    toggleExportDialog,
  ]);

  // What a picture of the diagram on screen will look like
  const isImage = format === 'png' || format === 'svg' || format === 'pdf';
  const activeDiagramId = useDiagramStore((s) => s.activeDiagramId);
  const preview = useMemo(() => {
    if (!showExportDialog || !isImage) return null;
    const onScreen = Array.from(useElementsStore.getState().elements.values()).filter(
      (el) => el.diagramId === activeDiagramId && !el.isDeleted,
    );
    if (onScreen.length === 0) return null;
    const svg = exportToSvg(
      onScreen.map((el) => dressElement(el, look)),
      {
        format: 'svg',
        includeBackground,
        scale: 1,
        includeNestedDiagrams: false,
        renderMode,
        padding: 20,
      },
      includeBackground ? lookBackground : undefined,
      (id) => portalContents(useElementsStore.getState().elements, id),
    );
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }, [
    showExportDialog,
    isImage,
    includeBackground,
    renderMode,
    activeDiagramId,
    look,
    lookBackground,
  ]);

  if (!showExportDialog) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgb(10_12_18/0.36)] backdrop-blur-[3px] animate-fade-in">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-dialog-title"
        tabIndex={-1}
        className="border border-ui-border bg-ui-surface rounded-2xl shadow-dialog animate-dialog-in w-[420px] max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <h2 id="export-dialog-title" className="text-sm font-semibold text-ui-fg">Export</h2>
          <CloseButton label="Close export" onClick={toggleExportDialog} />
        </div>

        <div className="p-4 space-y-4">
          {/* Format selector */}
          <div>
            <label className="block text-xs font-medium text-ui-muted mb-1">Format</label>
            <Select
              data-testid="export-format"
              label="Format"
              value={format}
              options={FORMAT_OPTIONS}
              onChange={setFormat}
            />
          </div>

          {preview && (
            <img
              src={preview}
              alt="Preview of the export"
              data-testid="export-preview"
              className="max-h-48 w-full rounded border border-ui-border bg-ui-sunken object-contain"
            />
          )}

          {/* Format-specific options */}
          {isImage && (
            <div>
              <label className="block text-xs font-medium text-ui-muted mb-1">Look</label>
              <Select
                data-testid="export-look"
                label="Look"
                value={look}
                options={CANVAS_STYLES.map((s) => ({
                  value: s.id,
                  label: s.id === viewerStyle ? `${s.name} (as you see it)` : s.name,
                }))}
                onChange={(v) => setPickedLook(v as CanvasStyle)}
              />
            </div>
          )}
          {(format === 'png' || format === 'svg' || format === 'pdf') && (
            <label className="flex items-center gap-2 text-sm text-ui-fg">
              <input
                type="checkbox"
                checked={includeBackground}
                onChange={(e) => setIncludeBackground(e.target.checked)}
                className="rounded"
              />
              Include background
            </label>
          )}

          {format === 'png' && (
            <>
              <div>
                <label className="block text-xs font-medium text-ui-muted mb-1">Scale</label>
                <Select
                  label="Scale"
                  value={String(scale)}
                  options={SCALES}
                  onChange={(v) => setScale(Number(v))}
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-ui-fg">
                <input
                  type="checkbox"
                  checked={embedScene}
                  onChange={(e) => setEmbedScene(e.target.checked)}
                  className="rounded"
                />
                Embed scene data (for re-import)
              </label>
            </>
          )}

          <label className="flex items-center gap-2 text-sm text-ui-fg">
            <input
              type="checkbox"
              checked={includeNested}
              onChange={(e) => setIncludeNested(e.target.checked)}
              className="rounded"
            />
            Include nested diagrams
          </label>
        </div>

        <div className="flex justify-end gap-2 px-4 py-3 border-t bg-ui-sunken rounded-b-lg">
          <button
            onClick={toggleExportDialog}
            className="px-3 py-1.5 text-sm text-ui-muted hover:text-ui-fg"
          >
            Cancel
          </button>
          <button
            onClick={handleExport}
            disabled={isExporting}
            className="ui-btn ui-btn-primary"
          >
            {isExporting ? 'Exporting...' : 'Export'}
          </button>
        </div>
      </div>
    </div>
  );
}
