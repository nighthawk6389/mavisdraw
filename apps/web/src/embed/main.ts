import type { FontFamily, MavisElement, ModelLink } from '@mavisdraw/types';
import { CANVAS_BACKGROUND } from '@mavisdraw/export/canvas-style';
import { computeElementsBounds, renderSvgMarkup, safeColor } from '@mavisdraw/export/svg-markup';
import { API_BASE } from '../services/apiBase';
import { measureWords, whenFontsReady } from '../utils/fonts';
import { linkList } from './linkList';
import {
  ancestry,
  fitView,
  parseEmbedUrl,
  viewOf,
  zoomAt,
  type EmbedDiagram,
  type View,
} from './model';

/**
 * The public, read-only map viewer that runs inside iframes (docs, wikis,
 * Notion…): no editor, no sign-in. Click a nested system to look inside,
 * drag to pan, pinch, Ctrl/⌘ + scroll or the buttons to zoom. Plain scrolling
 * is left to the page around the iframe. View-only share links use it too, as
 * a page of their own (`routes/sharedMap.tsx`), where scrolling pans the map.
 */

interface EmbedProject {
  /** No id through a share link: there's nothing to open with it. */
  project: { id?: string; name: string };
  rootDiagramId: string;
  diagrams: EmbedDiagram[];
}

interface DiagramData {
  id: string;
  title: string;
  renderMode: string;
  viewBackgroundColor: string;
  elements: MavisElement[];
  /** What each nested system holds, by name (its card lists them) */
  contents?: Record<string, string[]>;
  /** The links of the component each shape shows, from its panel */
  links?: Record<string, ModelLink[]>;
}

const REFRESH_MS = 60_000;

const root = document.getElementById('embed')!;
const options = parseEmbedUrl(window.location.search);

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

function showMessage(message: string, retry?: () => void) {
  root.replaceChildren();
  const box = el('div', { class: 'message', role: 'status' });
  box.append(el('p', {}, message));
  if (retry) {
    const button = el('button', { type: 'button' }, 'Try again');
    button.addEventListener('click', retry);
    box.append(button);
  }
  root.append(box);
}

function applyTheme(theme: 'light' | 'dark' | 'auto'): 'light' | 'dark' {
  const resolved =
    theme === 'auto'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : theme;
  document.documentElement.dataset.theme = resolved;
  return resolved;
}

/** The link shows nothing (any more), and why. */
class NotAvailable extends Error {}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`);
  if (res.status === 404) {
    throw new NotAvailable(
      options?.source === 'share'
        ? 'This link no longer works.'
        : 'This embed is no longer available.',
    );
  }
  if (res.status === 410 || res.status === 403) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new NotAvailable(body.error ?? 'This link no longer works.');
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** What the current run set up on the window; a retry starts a new run. */
let running: AbortController | null = null;

async function start() {
  // A retry starts over: the last run's timer and listeners go with it
  running?.abort();
  const run = new AbortController();
  running = run;
  const { signal } = run;
  if (!options) {
    showMessage('This embed link is incomplete.');
    return;
  }
  const theme = applyTheme(options.theme);
  const { source, token, style, look } = options;
  const api = `/api/${source}/${token}`;

  let project: EmbedProject;
  try {
    project = await getJson<EmbedProject>(api);
  } catch (err) {
    if (err instanceof NotAvailable) showMessage(err.message);
    else showMessage("Couldn't load this map.", () => void start());
    return;
  }
  document.title = `${project.project.name} · MavisDraw`;
  const rootId = project.rootDiagramId;
  const titles = new Map(project.diagrams.map((d) => [d.id, d.title]));
  let path = ancestry(project.diagrams, options.diagramId ?? rootId, rootId);
  const cache = new Map<string, DiagramData>();

  // ── Layout ───────────────────────────────────────────────
  root.replaceChildren();
  const bar = el('header', { class: 'bar' });
  const crumbs = el('nav', { class: 'crumbs', 'aria-label': 'Where you are in the map' });
  const actions = el('div', { class: 'actions' });
  const zoomOut = el(
    'button',
    { type: 'button', 'aria-label': 'Zoom out', title: 'Zoom out' },
    '−',
  );
  const fit = el('button', { type: 'button', 'aria-label': 'Fit to view', title: 'Fit' }, '⤢');
  const zoomIn = el('button', { type: 'button', 'aria-label': 'Zoom in', title: 'Zoom in' }, '+');
  const open = el(
    'a',
    { class: 'open', target: '_blank', rel: 'noopener', title: 'Open in MavisDraw' },
    'Open in MavisDraw ↗',
  );
  actions.append(zoomOut, fit, zoomIn);
  if (project.project.id) actions.append(open);
  bar.append(crumbs, actions);
  const canvas = el('div', { class: 'canvas', tabindex: '0', 'aria-label': 'Diagram' });
  const stage = el('div', { class: 'stage' });
  canvas.append(stage);
  root.append(bar, canvas);

  // ── Pan & zoom ───────────────────────────────────────────
  let view: View = { x: 0, y: 0, scale: 1 };
  let content = { w: 0, h: 0 };
  const applyView = () => {
    // (It's by the badge it came from: moving on closes it)
    lists.close();
    stage.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
  };
  const fitToView = () => {
    view = fitView(content.w, content.h, canvas.clientWidth, canvas.clientHeight);
    applyView();
  };
  const zoomBy = (factor: number) => {
    view = zoomAt(view, factor, canvas.clientWidth / 2, canvas.clientHeight / 2);
    applyView();
  };
  zoomIn.addEventListener('click', () => zoomBy(1.25));
  zoomOut.addEventListener('click', () => zoomBy(0.8));
  fit.addEventListener('click', fitToView);
  window.addEventListener('resize', fitToView, { signal });

  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) {
        // Plain scrolling belongs to the page around the iframe; on a page of
        // its own, it moves the map, as in the editor
        if (source !== 'share') return;
        e.preventDefault();
        const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
        view = { ...view, x: view.x - dx, y: view.y - dy };
        applyView();
        return;
      }
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      view = zoomAt(view, Math.exp(-e.deltaY * 0.01), e.clientX - rect.left, e.clientY - rect.top);
      applyView();
    },
    { passive: false },
  );

  // Pointer capture retargets later events to the canvas: remember what was pressed
  let drag: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    moved: boolean;
    target: EventTarget | null;
  } | null = null;
  // Fingers down, by pointer: two of them zoom and pan together
  const touches = new Map<number, { x: number; y: number }>();
  const pinch = () => {
    const [a, b] = [...touches.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, gap: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
  };
  canvas.addEventListener('pointerdown', (e) => {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size > 1) {
      drag = null;
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false, target: e.target };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (touches.size === 2 && touches.has(e.pointerId)) {
      const before = pinch();
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const after = pinch();
      const rect = canvas.getBoundingClientRect();
      view = zoomAt(view, after.gap / before.gap, before.x - rect.left, before.y - rect.top);
      view = { ...view, x: view.x + after.x - before.x, y: view.y + after.y - before.y };
      applyView();
      return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    canvas.classList.add('panning');
    view = { ...view, x: drag.vx + dx, y: drag.vy + dy };
    applyView();
  });
  canvas.addEventListener('pointercancel', (e) => {
    touches.delete(e.pointerId);
    drag = null;
    canvas.classList.remove('panning');
  });
  canvas.addEventListener('pointerup', (e) => {
    touches.delete(e.pointerId);
    const pressed = drag;
    drag = null;
    canvas.classList.remove('panning');
    if (!pressed || pressed.moved) return;
    // A click: on a shape's link, go there (another level of the map here, a
    // page in a new tab), or list them when it has several; on a nested
    // system, look inside
    const several = (pressed.target as Element | null)?.closest?.('g.links');
    if (several) {
      lists.toggle(several);
      return;
    }
    lists.close();
    const link = (pressed.target as Element | null)?.closest?.('a.link');
    if (link) {
      followLink(link);
      return;
    }
    const target = (pressed.target as Element | null)?.closest?.('g.portal');
    const id = target?.getAttribute('data-portal');
    if (id && titles.has(id)) void go([...path, id]);
  });

  const followLink = (link: Element) => {
    const id = link.getAttribute('data-diagram');
    const href = link.getAttribute('href');
    if (id !== null) {
      if (!titles.has(id)) return;
      void go(ancestry(project.diagrams, id, rootId), link.getAttribute('data-shape'));
    } else if (href?.startsWith('mailto:')) {
      window.location.href = href;
    } else if (href) {
      window.open(href, '_blank', 'noopener,noreferrer');
    }
  };
  const lists = linkList(canvas, followLink);
  // Pointer clicks were followed above (the canvas captures the pointer):
  // where the browser clicks the link all the same, that's not a second time
  canvas.addEventListener('click', (e) => {
    if (e.detail > 0 && (e.target as Element | null)?.closest?.('a.link')) e.preventDefault();
  });

  // ── Showing a diagram ────────────────────────────────────
  const currentId = () => path[path.length - 1];

  const renderCrumbs = () => {
    crumbs.replaceChildren();
    path.forEach((id, i) => {
      if (i > 0) crumbs.append(el('span', { class: 'sep', 'aria-hidden': 'true' }, '›'));
      const label = i === 0 ? project.project.name : (titles.get(id) ?? 'Diagram');
      if (i === path.length - 1) {
        crumbs.append(el('span', { class: 'current', 'aria-current': 'page' }, label));
      } else {
        const b = el('button', { type: 'button' }, label);
        b.addEventListener('click', () => void go(path.slice(0, i + 1)));
        crumbs.append(b);
      }
    });
    const diagramPart = currentId() === rootId ? '' : `/d/${currentId()}`;
    if (!project.project.id) return;
    open.setAttribute('href', `${window.location.origin}/p/${project.project.id}${diagramPart}`);
  };

  const draw = (data: DiagramData, refit: boolean) => {
    const markup = renderSvgMarkup(data.elements, {
      // As the editor draws it, unless the embed asked for hand-drawn
      renderMode: style,
      look,
      theme,
      background: false,
      portalHooks: true,
      links: true,
      contentsOf: (id) => data.contents?.[id] ?? [],
      linksOf: (id) => data.links?.[id] ?? [],
      // Lines break where the editor's do
      measure: measureWords,
    });
    const svg = document.importNode(
      new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement,
      true,
    ) as unknown as SVGSVGElement;
    const [, , w, h] = (svg.getAttribute('viewBox') ?? '0 0 0 0').split(' ').map(Number);
    content = { w, h };
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(h));
    // Nested systems: reachable by keyboard and screen readers too
    for (const portal of Array.from(svg.querySelectorAll('g.portal'))) {
      const id = portal.getAttribute('data-portal') ?? '';
      if (!titles.has(id)) continue;
      portal.setAttribute('tabindex', '0');
      portal.setAttribute('role', 'button');
      portal.setAttribute('aria-label', `Look inside ${portal.getAttribute('data-label') ?? ''}`);
      portal.addEventListener('keydown', (e) => {
        const key = (e as KeyboardEvent).key;
        if (key === 'Enter' || key === ' ') {
          e.preventDefault();
          void go([...path, id]);
        }
      });
    }
    // Links to other levels say where they go, and work from the keyboard
    // (a page's link does both already)
    for (const link of Array.from(svg.querySelectorAll('a.link[data-diagram]'))) {
      const title = titles.get(link.getAttribute('data-diagram') ?? '');
      if (title === undefined) {
        // (A badge goes; linked words stay, as words)
        if (link.closest('text')) link.replaceWith(...link.childNodes);
        else link.remove();
        continue;
      }
      link.setAttribute('tabindex', '0');
      link.setAttribute('role', 'link');
      link.setAttribute('aria-label', `Open ${title}`);
      link.addEventListener('keydown', (e) => {
        if ((e as KeyboardEvent).key !== 'Enter') return;
        e.preventDefault();
        e.stopPropagation();
        followLink(link);
      });
    }
    lists.prepare(svg);
    canvas.style.background =
      theme === 'dark'
        ? '#0d1117'
        : look === 'board'
          ? CANVAS_BACKGROUND.board.background
          : safeColor(data.viewBackgroundColor, '#ffffff');
    stage.replaceChildren(svg);
    if (refit) fitToView();
  };

  /** Bring a shape a link goes to into the middle, close enough to read, with a ring round it. */
  const pointOut = (shape: MavisElement) => {
    const svg = stage.querySelector('svg');
    const bounds = computeElementsBounds([shape]);
    if (!svg || !bounds) return;
    const [left, top] = (svg.getAttribute('viewBox') ?? '0 0').split(' ').map(Number);
    const { x, y, width: w, height: h } = bounds;
    view = viewOf(
      { x: x - left, y: y - top, w, h },
      view.scale,
      canvas.clientWidth,
      canvas.clientHeight,
    );
    applyView();
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    const at = { x: x - 8, y: y - 8, width: w + 16, height: h + 16, rx: 10 };
    for (const [name, value] of Object.entries(at)) ring.setAttribute(name, String(value));
    ring.setAttribute('class', 'pointed-out');
    svg.append(ring);
    ring.addEventListener('animationend', () => ring.remove());
  };

  /** Before it's drawn: the fonts its words are in, so they're measured in them. */
  const fontsOf = (data: DiagramData) =>
    whenFontsReady(
      data.elements.flatMap((el): FontFamily[] =>
        'fontFamily' in el && !el.isDeleted ? [el.fontFamily as FontFamily] : [],
      ),
    );

  const load = async (id: string, fresh = false): Promise<DiagramData> => {
    const cached = cache.get(id);
    if (cached && !fresh) return cached;
    const { diagram } = await getJson<{ diagram: DiagramData }>(
      `${api}/diagrams/${encodeURIComponent(id)}`,
    );
    await fontsOf(diagram);
    cache.set(id, diagram);
    return diagram;
  };

  const go = async (next: string[], shapeId: string | null = null) => {
    path = next;
    renderCrumbs();
    stage.classList.add('loading');
    try {
      const data = await load(currentId());
      draw(data, true);
      const shape = shapeId && data.elements.find((e) => e.id === shapeId && !e.isDeleted);
      if (shape) pointOut(shape);
    } catch (err) {
      if (err instanceof NotAvailable) showMessage(err.message);
      else showMessage("Couldn't load this diagram.", () => void start());
      return;
    } finally {
      stage.classList.remove('loading');
    }
    canvas.focus({ preventScroll: true });
  };

  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && lists.close(true)) return;
    if ((e.key === 'Escape' || e.key === 'Backspace') && path.length > 1) {
      e.preventDefault();
      void go(path.slice(0, -1));
    }
  });

  // The map changes as the team works: stay current without reloading
  const refresh = async () => {
    try {
      const id = currentId();
      const before = cache.get(id);
      const data = await load(id, true);
      if (currentId() === id && JSON.stringify(data) !== JSON.stringify(before)) draw(data, false);
    } catch (err) {
      // Withdrawn, expired, or this level was deleted: start over, which says
      // so or shows what's left. Anything else: keep showing what we have.
      if (err instanceof NotAvailable) void start();
    }
  };
  const timer = window.setInterval(() => {
    if (document.visibilityState === 'visible') void refresh();
  }, REFRESH_MS);
  signal.addEventListener('abort', () => window.clearInterval(timer));
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState === 'visible') void refresh();
    },
    { signal },
  );

  await go(path);
}

void start();
