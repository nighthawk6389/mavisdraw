import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useUIStore } from '../../stores/uiStore';
import { useCanvasStyleStore } from '../../stores/canvasStyleStore';
import {
  CANVAS_BACKGROUND,
  CANVAS_STYLES,
  type CanvasStyle,
} from '../../editor/canvasStyle';
import { useElementsStore } from '../../stores/elementsStore';
import { removedLevels } from '../../editor/removedLevels';
import { useDiagramStore } from '../../stores/diagramStore';
import { catchUpLevels } from '../../services/diagramSync';
import {
  exportToMavisDrawFile,
  createMavisDrawBlob,
} from '@mavisdraw/export';
import {
  exportToSvg,
  exportToPdf,
  levelsBelow,
  sharpestPng,
  stackLevels,
  withHeading,
} from '@mavisdraw/export';
import { portalContents } from '@mavisdraw/export/portal-contents';
import { PNG_PADDING, renderElementsToPng } from '../../utils/exportImage';
import { measureWords, whenFontsReady } from '../../utils/fonts';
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
import { componentLinks } from '../../editor/links';
import { pdfLinks, withComponentLink } from './exportLinks';
import { leftOut, tooLong } from './leftOut';
import { toast } from '../../stores/toastStore';
import { downloadBlob } from '../../utils/download';
import type { ExportFormat, MavisElement } from '@mavisdraw/types';
import { useModalDialog } from '../ui/useModalDialog';
import { CloseButton } from '../ui/Panel';
import Select from '../ui/Select';
import ExportPreview from './ExportPreview';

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
  { value: 'mermaid', label: 'Mermaid (.mmd)', ext: '.mmd' },
];

const SCALES = [
  { value: '1', label: '1x' },
  { value: '2', label: '2x' },
  { value: '3', label: '3x' },
];

/** Formats that are one picture: just what's on screen, unless you ask for more. */
const PICTURES: ReadonlySet<ExportFormat> = new Set<ExportFormat>(['png', 'svg']);
/** Formats that take the project's other diagrams from the top, not from this one down. */
const WHOLE_PROJECT: ReadonlySet<ExportFormat> = new Set<ExportFormat>([
  'mavisdraw',
  'drawio',
  'llm-text',
]);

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
    setPreviewPage(0);
    try {
      localStorage.setItem(FORMAT_KEY, next);
    } catch {
      // This visit only
    }
  };
  const [includeBackground, setIncludeBackground] = useState(true);
  const [scale, setScale] = useState(2);
  const [embedScene, setEmbedScene] = useState(true);
  // A picture of everything is a choice; a file without it would be missing something
  const [nestedInPicture, setNestedInPicture] = useState(false);
  const [nestedInFile, setNestedInFile] = useState(true);
  const isPicture = PICTURES.has(format);
  const includeNested = isPicture ? nestedInPicture : nestedInFile;
  const [previewPage, setPreviewPage] = useState(0);
  const [isExporting, setIsExporting] = useState(false);

  // Nested diagrams load as they're opened: the others are fetched for the
  // file, and what teammates have done on them since
  const [levelsTaken, setLevelsTaken] = useState(0);
  const restRef = useRef<Promise<boolean> | null>(null);
  const takeRest = useCallback(() => {
    const rest = catchUpLevels()
      .then(
        () => true,
        () => false,
      )
      .finally(() => setLevelsTaken((n) => n + 1));
    restRef.current = rest;
    return rest;
  }, []);
  useEffect(() => {
    if (showExportDialog) void takeRest();
  }, [showExportDialog, takeRest]);

  const handleExport = useCallback(async () => {
    setIsExporting(true);
    try {
      // Never a file with some of them empty (once more, if one didn't load)
      if (includeNested && !((await restRef.current) || (await takeRest()))) {
        throw new Error(
          'some of the nested diagrams didn’t load. Try again in a moment, or leave them out',
        );
      }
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
      // This diagram and, if they're wanted, the ones nested in it
      const levels = includeNested ? levelsBelow(activeDiagramId, allElements) : [activeDiagramId];
      const inLevels = new Set(levels);
      const diagramById = new Map(diagrams.map((d) => [d.id, d]));
      const levelDiagrams = levels.flatMap((id) => diagramById.get(id) ?? []);
      const levelElements = allElements.filter((el) => inLevels.has(el.diagramId));
      const ofComponents = componentLinks(useModelStore.getState().model);
      const linked = (els: typeof allElements) =>
        els.map((el) => withComponentLink(el, ofComponents));
      // For what has no pages: all in one picture
      const stacked = () =>
        stackLevels(levels, levelElements, (id) => diagramById.get(id)?.title ?? '');
      // For what keeps a whole project: all of it, or this diagram alone
      const currentElements = includeNested ? allElements : levelElements;
      const fileDiagrams = includeNested ? diagrams : levelDiagrams;
      const fileRoot = includeNested ? rootDiagramId : activeDiagramId;

      const diagramTitle = diagrams.find((d) => d.id === activeDiagramId)?.title || 'diagram';
      const filename = diagramTitle.replace(/[^a-zA-Z0-9-_]/g, '_');

      switch (format) {
        case 'mavisdraw': {
          const file = exportToMavisDrawFile(fileDiagrams, currentElements, fileRoot, {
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
          const svgString = exportToSvg(stacked(), {
            format: 'svg',
            includeBackground,
            scale: 1,
            includeNestedDiagrams: includeNested,
            renderMode,
            padding: 20,
          }, includeBackground ? lookBackground : undefined, {
            contentsOf: (id) => portalContents(elementsMap, id),
            linksOf: (id) => ofComponents.get(id) ?? [],
            look,
            measure: measureWords,
          });
          const blob = new Blob([svgString], { type: 'image/svg+xml' });
          downloadBlob(blob, `${filename}.svg`);
          break;
        }

        case 'excalidraw': {
          const excFile = exportToExcalidraw(linked(stacked()), {
            viewBackgroundColor: '#ffffff',
            gridSize: 20,
          }, (id) => portalContents(elementsMap, id));
          const blob = new Blob([JSON.stringify(excFile, null, 2)], {
            type: 'application/json',
          });
          downloadBlob(blob, `${filename}.excalidraw`);
          break;
        }

        case 'drawio': {
          const elementsByDiagram = new Map<string, typeof currentElements>();
          for (const el of linked(currentElements)) {
            const arr = elementsByDiagram.get(el.diagramId) ?? [];
            arr.push(el);
            elementsByDiagram.set(el.diagramId, arr);
          }
          const xml = exportToDrawio(fileDiagrams, elementsByDiagram);
          const blob = new Blob([xml], { type: 'application/xml' });
          downloadBlob(blob, `${filename}.drawio`);
          break;
        }

        case 'miro': {
          const miroData = exportToMiro(stacked(), (id) => portalContents(elementsMap, id));
          const blob = new Blob([JSON.stringify(miroData, null, 2)], {
            type: 'application/json',
          });
          downloadBlob(blob, `${filename}-miro.json`);
          break;
        }

        case 'llm-text': {
          const scene = {
            diagrams: fileDiagrams,
            elements: currentElements,
            rootDiagramId: fileRoot,
          };
          const markdown = serializeScene(scene, diagramTitle);
          const blob = new Blob([markdown], { type: 'text/markdown' });
          downloadBlob(blob, `${filename}.md`);
          break;
        }

        case 'mermaid': {
          // From this level down (the whole map from the top), nested systems as subgraphs
          const elementsByDiagram = new Map<string, typeof allElements>();
          for (const el of linked(levelElements)) {
            const arr = elementsByDiagram.get(el.diagramId) ?? [];
            arr.push(el);
            elementsByDiagram.set(el.diagramId, arr);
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
          // With "embed scene" on, the file re-imports as an editable diagram
          const blob = await renderElementsToPng(stacked(), {
            renderMode,
            scale,
            background: includeBackground ? lookBackground : null,
            embedScene: embedScene
              ? {
                  diagrams: levelDiagrams,
                  rootDiagramId: activeDiagramId,
                  elements: levelElements,
                }
              : null,
            canvasStyle: look,
          });
          downloadBlob(blob, `${filename}.png`);
          break;
        }

        case 'pdf': {
          await whenFontsReady(['hand-drawn', 'serif', 'rounded']);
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
          // A page each: this diagram, then what's nested in it
          const ordered = levelDiagrams.map((d) => ({
            ...d,
            viewBackgroundColor: lookBackground,
          }));
          const pages = new Map(
            (includeNested ? ordered : ordered.slice(0, 1)).map((d) => [d.id, d.title || 'Untitled']),
          );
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
            (id) => pdfLinks(id, elementsMap, ofComponents, pages),
          );
          downloadBlob(blob, `${filename}.pdf`);
          break;
        }
      }

      toggleExportDialog();
    } catch (err) {
      console.error('Export failed:', err);
      toast(
        `Couldn’t export: ${err instanceof Error && err.message ? err.message : 'something went wrong'}`,
        'error',
      );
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
    takeRest,
  ]);

  // What the file will look like: the picture, or a page of it
  const isImage = format === 'png' || format === 'svg' || format === 'pdf';
  const activeDiagramId = useDiagramStore((s) => s.activeDiagramId);
  // This diagram and those nested in it (as it opens, and once the rest have loaded)
  const levels = useMemo(() => {
    void levelsTaken;
    if (!showExportDialog) return [];
    const elements = useElementsStore.getState().elements;
    const { diagrams } = useDiagramStore.getState();
    const removed = removedLevels(diagrams, elements);
    return levelsBelow(activeDiagramId, elements.values())
      .filter((id) => !removed.has(id) && diagrams.has(id))
      .map((id) => ({ id, title: diagrams.get(id)!.title || 'Untitled' }));
  }, [showExportDialog, activeDiagramId, levelsTaken]);
  const otherDiagrams = useMemo(() => {
    void levelsTaken;
    if (!showExportDialog) return 0;
    const { diagrams } = useDiagramStore.getState();
    return diagrams.size - removedLevels(diagrams, useElementsStore.getState().elements).size - 1;
  }, [showExportDialog, levelsTaken]);
  // What "Include nested diagrams" would add; Structurizr has the whole model either way
  const nestedCount =
    format === 'structurizr' ? 0 : WHOLE_PROJECT.has(format) ? otherDiagrams : levels.length - 1;

  const paged = format === 'pdf' && includeNested;
  const page = paged ? Math.min(previewPage, Math.max(0, levels.length - 1)) : 0;
  const preview = useMemo(() => {
    if (!showExportDialog || !isImage) return null;
    const all = useElementsStore.getState().elements.values();
    const shown = levels.map((l) => l.id);
    const names = new Map(levels.map((l) => [l.id, l.title]));
    let drawn = stackLevels(
      includeNested && !paged ? shown : shown.slice(page, page + 1),
      all,
      (id) => names.get(id) ?? '',
    );
    if (drawn.length === 0) return null;
    // (A page has its name on it, if there are others)
    if (paged && levels.length > 1) drawn = withHeading(shown[page], drawn, levels[page].title);
    const ofComponents = componentLinks(useModelStore.getState().model);
    const svg = exportToSvg(
      drawn,
      {
        format: 'svg',
        includeBackground,
        scale: 1,
        includeNestedDiagrams: false,
        renderMode,
        padding: 20,
      },
      includeBackground ? lookBackground : undefined,
      {
        contentsOf: (id) => portalContents(useElementsStore.getState().elements, id),
        // (A PNG has nothing to press)
        links: format !== 'png',
        linksOf: (id) => ofComponents.get(id) ?? [],
        look,
        measure: measureWords,
      },
    );
    return {
      src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
      sharpest: sharpestPng(drawn, PNG_PADDING),
    };
  }, [
    showExportDialog,
    isImage,
    format,
    includeBackground,
    renderMode,
    levels,
    includeNested,
    paged,
    page,
    look,
    lookBackground,
  ]);

  // What the file can't hold, said here rather than found missing later
  const missing = useMemo(() => {
    if (!showExportDialog) return null;
    const { elements } = useElementsStore.getState();
    const { diagrams } = useDiagramStore.getState();
    const removed = removedLevels(diagrams, elements);
    const nested = WHOLE_PROJECT.has(format) ? [...diagrams.keys()] : levels.map((l) => l.id);
    const inFile = includeNested ? nested.filter((id) => !removed.has(id)) : [activeDiagramId];
    const byDiagram = new Map<string, MavisElement[]>(inFile.map((id) => [id, []]));
    for (const el of elements.values()) byDiagram.get(el.diagramId)?.push(el);
    let text: string | undefined;
    const mermaid = () => (text ??= exportToMermaid(activeDiagramId, byDiagram));
    const said = leftOut(format, [...byDiagram.values()].flat(), mermaid);
    const long = format === 'mermaid' ? tooLong(mermaid()) : null;
    return [said, long].filter(Boolean).join(' ') || null;
  }, [showExportDialog, format, includeNested, levels, activeDiagramId]);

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
            <ExportPreview
              src={preview.src}
              pages={
                paged
                  ? { titles: levels.map((l) => l.title), current: page, onChange: setPreviewPage }
                  : undefined
              }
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
                {preview && preview.sharpest < scale && (
                  <p
                    data-testid="export-sharpness"
                    className="mt-1.5 text-xs leading-relaxed text-ui-muted"
                  >
                    At {scale}x this picture is larger than a browser can draw, so it’ll be{' '}
                    {Math.max(0.1, Math.floor(preview.sharpest * 10) / 10)}x. An SVG stays sharp at
                    any size.
                  </p>
                )}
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

          {nestedCount > 0 && (
            <label className="flex items-center gap-2 text-sm text-ui-fg">
              <input
                type="checkbox"
                checked={includeNested}
                onChange={(e) =>
                  (isPicture ? setNestedInPicture : setNestedInFile)(e.target.checked)
                }
                className="rounded"
              />
              Include nested diagrams ({nestedCount})
            </label>
          )}

          {missing && (
            <p data-testid="export-left-out" className="text-xs leading-relaxed text-ui-muted">
              {missing}
            </p>
          )}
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
