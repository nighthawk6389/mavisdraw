import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MavisElement, PortalElement } from '@mavisdraw/types';
import { renderSvgMarkup } from '@mavisdraw/export/svg-markup';
import { portalContents } from '@mavisdraw/export/portal-contents';
import { Maximize, Minus, Plus } from 'lucide-react';
import { apiGetSnapshot, type SnapshotDetail } from '../../services/api';
import { fitView, zoomAt, type View } from '../../embed/model';
import { useCanvasStyleStore } from '../../stores/canvasStyleStore';
import { usePermissionStore } from '../../stores/permissionStore';
import { useThemeStore } from '../../stores/themeStore';
import { useVersionStore } from '../../stores/versionStore';
import { measureWords } from '../../utils/fonts';
import { useModalDialog } from '../ui/useModalDialog';
import { CloseButton } from '../ui/Panel';

const close = () => useVersionStore.getState().stopPreview();

/** The levels this one's shapes open, of those the version holds. */
const opens = (elements: MavisElement[], versions: Map<string, string>): string[] =>
  elements.flatMap((el) => {
    const id = el.type === 'portal' && !el.isDeleted ? (el as PortalElement).targetDiagramId : '';
    return id && versions.has(id) ? [id] : [];
  });

/**
 * A look at an old version before it replaces anything: the picture as it
 * was, opening nested systems as they were then, and what restoring it does.
 */
export default function VersionPreviewDialog() {
  const preview = useVersionStore((s) => s.preview);
  if (!preview) return null;
  // (A new one for each version: where you'd gone in the last isn't kept)
  return <Preview key={preview.snapshotId} {...preview} />;
}

function Preview({ diagramId, snapshotId }: { diagramId: string; snapshotId: string }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog(dialogRef, close);
  const canEdit = usePermissionStore((s) => s.canEdit);
  const [version, setVersion] = useState<SnapshotDetail | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // Contents by diagram, loaded as they're needed
  const [contents, setContents] = useState<Map<string, MavisElement[]>>(new Map());
  const [path, setPath] = useState([diagramId]);
  const [nested, setNested] = useState(true);
  const [restoring, setRestoring] = useState(false);

  /** The version of each level saved with this one, by diagram. */
  const versions = useMemo(
    () => new Map((version?.levels ?? []).map((l) => [l.diagramId, l.id])),
    [version],
  );
  const titles = useMemo(
    () => new Map((version?.levels ?? []).map((l) => [l.diagramId, l.title])),
    [version],
  );

  useEffect(() => {
    let current = true;
    apiGetSnapshot(diagramId, snapshotId).then(
      ({ snapshot }) => {
        if (!current) return;
        setVersion(snapshot);
        setContents(new Map([[diagramId, (snapshot.elements ?? []) as MavisElement[]]]));
      },
      (err: Error) => current && setFailed(err.message),
    );
    return () => {
      current = false;
    };
  }, [diagramId, snapshotId]);

  // The level on screen, and the ones its cards list
  const shownId = path[path.length - 1];
  const shown = contents.get(shownId);
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (!shown) return;
    for (const id of opens(shown, versions)) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      apiGetSnapshot(id, versions.get(id)!).then(
        ({ snapshot }) =>
          setContents((prev) => new Map(prev).set(id, (snapshot.elements ?? []) as MavisElement[])),
        // (Its card stays empty, and it can be asked for again)
        () => asked.current.delete(id),
      );
    }
  }, [shown, versions]);

  const restore = async () => {
    setRestoring(true);
    const done = await useVersionStore.getState().restoreSnapshot(snapshotId, { nested });
    if (done) close();
    else setRestoring(false);
  };

  const title = version ? version.label || `Version ${version.version}` : 'Version';
  const levels = version?.levels.length ?? 0;

  return (
    <div className="ui-backdrop z-50 flex items-center justify-center p-4" onClick={close}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="version-preview-title"
        data-testid="version-preview"
        className="ui-dialog flex h-[min(85vh,760px)] w-full max-w-4xl flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-ui-border px-5 py-3">
          <div className="min-w-0">
            <h2 id="version-preview-title" className="truncate font-semibold text-ui-fg">
              {title}
            </h2>
            {version && (
              <p className="text-xs text-ui-subtle">
                {new Date(version.createdAt).toLocaleString(undefined, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </p>
            )}
          </div>
          <CloseButton onClick={close} />
        </div>

        {path.length > 1 && (
          <nav
            aria-label="Where you are in the version"
            className="flex flex-wrap items-center gap-1 border-b border-ui-border px-5 py-1.5 text-xs"
          >
            {path.map((id, i) => {
              const label = i === 0 ? title : (titles.get(id) ?? 'Diagram');
              return (
                <React.Fragment key={id}>
                  {i > 0 && (
                    <span aria-hidden="true" className="text-ui-subtle">
                      ›
                    </span>
                  )}
                  {i === path.length - 1 ? (
                    <span aria-current="page" className="px-1 font-medium text-ui-fg">
                      {label}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="rounded px-1 text-ui-muted hover:bg-ui-hover hover:text-ui-fg"
                      onClick={() => setPath(path.slice(0, i + 1))}
                    >
                      {label}
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          </nav>
        )}

        <div className="relative min-h-0 flex-1 overflow-hidden bg-ui-sunken">
          {failed ? (
            <p role="alert" className="p-8 text-center text-sm text-ui-danger">
              Couldn’t load that version: {failed}
            </p>
          ) : !shown ? (
            <p role="status" className="p-8 text-center text-sm text-ui-subtle">
              Loading…
            </p>
          ) : (
            <Picture
              key={shownId}
              elements={shown}
              contents={contents}
              canOpen={versions}
              onOpen={(id) => setPath((p) => [...p, id])}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-ui-border px-5 py-3">
          {canEdit && version && (
            <div className="min-w-0 flex-1 basis-64 text-xs text-ui-muted">
              {levels > 0 ? (
                <label className="flex items-center gap-2 text-ui-fg">
                  <input
                    type="checkbox"
                    checked={nested}
                    onChange={(e) => setNested(e.target.checked)}
                  />
                  {levels === 1
                    ? 'Also restore the diagram nested in it'
                    : `Also restore the ${levels} diagrams nested in it`}
                </label>
              ) : (
                shownHasNested(shown) && (
                  <p>It holds this diagram only: those nested in it stay as they are now.</p>
                )
              )}
              <p className="mt-0.5">What’s there now is saved as a version first.</p>
            </div>
          )}
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              className="ui-btn ui-btn-secondary"
              disabled={!version}
              onClick={() => {
                close();
                void useVersionStore.getState().startCompare(snapshotId);
              }}
            >
              Compare with now
            </button>
            {canEdit && (
              <button
                type="button"
                className="ui-btn ui-btn-primary"
                disabled={!version || restoring}
                onClick={() => void restore()}
              >
                {restoring ? 'Restoring…' : 'Restore this version'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const shownHasNested = (elements: MavisElement[] | undefined): boolean =>
  !!elements?.some((el) => el.type === 'portal' && !el.isDeleted);

/** One level of the version, drawn as the editor draws it: drag to move, scroll to zoom. */
function Picture({
  elements,
  contents,
  canOpen,
  onOpen,
}: {
  elements: MavisElement[];
  contents: Map<string, MavisElement[]>;
  canOpen: Map<string, string>;
  onOpen: (diagramId: string) => void;
}) {
  const look = useCanvasStyleStore((s) => s.style);
  const theme = useThemeStore((s) => s.theme);
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  // Moved on every pointer event: straight to the element's style, not state
  const view = useRef<View>({ x: 0, y: 0, scale: 1 });

  const { markup, width, height } = useMemo(() => {
    const everything = new Map<string, MavisElement>();
    for (const level of contents.values()) for (const el of level) everything.set(el.id, el);
    const svg = renderSvgMarkup(
      elements.filter((el) => !el.isDeleted),
      {
        look,
        theme,
        background: false,
        portalHooks: true,
        contentsOf: (id) => portalContents(everything, id),
        measure: measureWords,
      },
    );
    const [, , w, h] = (/viewBox="([^"]+)"/.exec(svg)?.[1] ?? '0 0 0 0').split(' ').map(Number);
    return { markup: svg, width: w, height: h };
  }, [elements, contents, look, theme]);

  const show = useCallback((next: View) => {
    view.current = next;
    if (stageRef.current) {
      stageRef.current.style.transform = `translate(${next.x}px, ${next.y}px) scale(${next.scale})`;
    }
  }, []);
  const fit = useCallback(() => {
    const frame = frameRef.current;
    if (frame) show(fitView(width, height, frame.clientWidth, frame.clientHeight));
  }, [show, width, height]);
  useEffect(fit, [fit]);

  const zoomBy = (factor: number) => {
    const frame = frameRef.current!;
    show(zoomAt(view.current, factor, frame.clientWidth / 2, frame.clientHeight / 2));
  };

  // Not passive: the page behind mustn't zoom or scroll
  useEffect(() => {
    const frame = frameRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = frame.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002));
      show(zoomAt(view.current, factor, e.clientX - rect.left, e.clientY - rect.top));
    };
    frame.addEventListener('wheel', onWheel, { passive: false });
    return () => frame.removeEventListener('wheel', onWheel);
  }, [show]);

  useEffect(() => {
    const svg = document.importNode(
      new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement,
      true,
    );
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    // The nested systems it can open: from the keyboard and to a screen reader too
    for (const portal of svg.querySelectorAll('g.portal')) {
      if (!canOpen.has(portal.getAttribute('data-portal') ?? '')) continue;
      portal.setAttribute('tabindex', '0');
      portal.setAttribute('role', 'button');
      portal.setAttribute('aria-label', `Look inside ${portal.getAttribute('data-label') ?? ''}`);
      (portal as SVGElement).style.cursor = 'pointer';
    }
    stageRef.current?.replaceChildren(svg);
  }, [markup, width, height, canOpen]);

  const openFrom = (target: EventTarget | null): boolean => {
    const id = (target as Element | null)?.closest?.('g.portal')?.getAttribute('data-portal');
    if (!id || !canOpen.has(id)) return false;
    onOpen(id);
    return true;
  };
  const drag = useRef<{ x: number; y: number; from: View; moved: boolean } | null>(null);

  if (elements.every((el) => el.isDeleted)) {
    return <p className="p-8 text-center text-sm text-ui-subtle">This diagram was empty then.</p>;
  }
  return (
    <>
      <div
        ref={frameRef}
        data-testid="version-picture"
        className="absolute inset-0 cursor-grab touch-none overflow-hidden active:cursor-grabbing"
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, from: view.current, moved: false };
        }}
        onPointerMove={(e) => {
          const from = drag.current;
          if (!from || e.buttons === 0) return;
          const dx = e.clientX - from.x;
          const dy = e.clientY - from.y;
          if (!from.moved && Math.hypot(dx, dy) < 4) return;
          if (!from.moved) e.currentTarget.setPointerCapture(e.pointerId);
          from.moved = true;
          show({ ...from.from, x: from.from.x + dx, y: from.from.y + dy });
        }}
        onClick={(e) => {
          if (!drag.current?.moved) openFrom(e.target);
          drag.current = null;
        }}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && openFrom(e.target)) e.preventDefault();
        }}
      >
        <div
          ref={stageRef}
          className="absolute left-0 top-0 origin-top-left"
          style={{ width, height }}
        />
      </div>
      <div className="absolute bottom-3 right-3 flex rounded-lg border border-ui-border bg-ui-surface shadow-sm">
        <PictureButton label="Zoom out" onClick={() => zoomBy(0.8)}>
          <Minus size={14} aria-hidden="true" />
        </PictureButton>
        <PictureButton label="Fit to view" onClick={fit}>
          <Maximize size={14} aria-hidden="true" />
        </PictureButton>
        <PictureButton label="Zoom in" onClick={() => zoomBy(1.25)}>
          <Plus size={14} aria-hidden="true" />
        </PictureButton>
      </div>
    </>
  );
}

function PictureButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="flex size-8 items-center justify-center text-ui-muted hover:bg-ui-hover hover:text-ui-fg"
    >
      {children}
    </button>
  );
}
