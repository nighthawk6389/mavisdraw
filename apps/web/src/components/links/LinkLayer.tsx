import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Link2, List } from 'lucide-react';
import { useDiagramStore } from '../../stores/diagramStore';
import { useElementsStore } from '../../stores/elementsStore';
import { useLayerStore } from '../../stores/layerStore';
import { useModelStore } from '../../stores/modelStore';
import { usePresentStore } from '../../stores/presentStore';
import { useVersionStore } from '../../stores/versionStore';
import { useViewportStore } from '../../stores/viewportStore';
import {
  componentLinks,
  linkSpotsKey,
  openLink,
  readLinkSpots,
  readWordSpots,
  shownLink,
  wordsAt,
  wordSpotsKey,
  type LinkSpot,
  type ShownLink,
  type WordSpot,
} from '../../editor/links';

/** Below this zoom the badges would be bigger than what they're on. */
const MIN_ZOOM = 0.25;

/** How long the way to linked words stays after the pointer left them, to get to it. */
const LINGER_MS = 300;

/**
 * A badge on each linked shape that opens its link (or, with its
 * component's links from the panel, lists them all), and one that comes up by
 * linked words when they're pointed at (pressing the words themselves picks
 * up what they're written in, as pressing any others does). They're real
 * links over the canvas, so the browser does what it does with links: shows where one
 * goes, opens it in a new tab, copies its address, reaches it with Tab.
 */
export default function LinkLayer({ editingId }: { editingId: string | null }) {
  const layers = useLayerStore((s) => s.layers);
  const diagramId = useDiagramStore((s) => s.activeDiagramId);
  const diagrams = useDiagramStore((s) => s.diagrams);
  const presenting = usePresentStore((s) => s.presenting || s.following);
  const comparing = useVersionStore((s) => s.compare !== null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);

  const hidden = useMemo(
    () => new Set(layers.filter((l) => !l.isVisible).map((l) => l.id)),
    [layers],
  );
  const model = useModelStore((s) => s.model);
  const ofComponents = useMemo(() => componentLinks(model), [model]);
  const key = useElementsStore((s) => linkSpotsKey(s.elements, diagramId, hidden, ofComponents));
  const badges = useMemo(
    () =>
      readLinkSpots(key).flatMap((spot) => {
        const own = shownLink(spot.link, diagrams, useElementsStore.getState().elements);
        const links = [
          ...(own ? [own] : []),
          ...(spot.component ?? [])
            .filter((l) => l.url !== own?.href)
            .map((l): ShownLink => ({ name: l.label, href: l.url, diagramId: null })),
        ];
        return links.length > 0 ? [{ spot, links }] : [];
      }),
    [key, diagrams],
  );
  const wordsKey = useElementsStore((s) => wordSpotsKey(s.elements, diagramId, hidden));
  const words = useMemo(
    () =>
      readWordSpots(wordsKey).flatMap((spot) => {
        const link = shownLink(spot.link, diagrams, useElementsStore.getState().elements);
        // (Not of the text being written: its own toolbar has its links)
        return link && !spot.id.startsWith(`${editingId}:`) ? [{ spot, link }] : [];
      }),
    [wordsKey, diagrams, editingId],
  );
  const shown = badges.length + words.length > 0 && !presenting && !comparing;

  // Follow the view without rendering: a pan moves one box, however many badges
  useLayoutEffect(() => {
    if (!shown) return;
    const place = () => {
      const world = worldRef.current;
      if (!world) return;
      const { zoom, scrollX, scrollY } = useViewportStore.getState();
      world.style.transform = `translate(${scrollX}px, ${scrollY}px)`;
      world.style.setProperty('--zoom', String(zoom));
      world.style.setProperty('--badge', String(Math.min(1, Math.max(0.6, zoom))));
      world.style.display = zoom < MIN_ZOOM ? 'none' : '';
    };
    place();
    return useViewportStore.subscribe(place);
  }, [shown]);

  // Which linked words are pointed at (tapped, on a touch screen)
  const [pointedId, setPointedId] = useState<string | null>(null);
  useEffect(() => {
    const canvas = wrapperRef.current?.parentElement;
    if (!shown || !canvas || words.length === 0) return;
    const spots = words.map((w) => w.spot);
    let leaving: ReturnType<typeof setTimeout> | null = null;
    const stay = () => {
      if (leaving) clearTimeout(leaving);
      leaving = null;
    };
    const point = (e: PointerEvent) => {
      if ((e.target as Element).closest?.('[data-word-link]')) return stay();
      const { zoom, scrollX, scrollY } = useViewportStore.getState();
      const at = canvas.getBoundingClientRect();
      const over =
        (e.type === 'pointerdown' ? e.pointerType !== 'mouse' : e.buttons === 0) &&
        (e.target as Element).tagName === 'CANVAS'
          ? wordsAt(
              spots,
              (e.clientX - at.left - scrollX) / zoom,
              (e.clientY - at.top - scrollY) / zoom,
              2,
            )
          : null;
      if (over) {
        stay();
        setPointedId(over.id);
      } else if (e.buttons !== 0) setPointedId(null);
      else leaving ??= setTimeout(() => setPointedId(null), LINGER_MS);
    };
    canvas.addEventListener('pointermove', point);
    canvas.addEventListener('pointerdown', point);
    return () => {
      stay();
      canvas.removeEventListener('pointermove', point);
      canvas.removeEventListener('pointerdown', point);
    };
  }, [shown, words]);
  const pointed = words.find((w) => w.spot.id === pointedId);

  // Scrolling and pinching over a badge move the map, as beside it
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!shown || !wrapper) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const canvases = wrapper.parentElement?.querySelectorAll('canvas') ?? [];
      canvases[canvases.length - 1]?.dispatchEvent(new WheelEvent('wheel', e));
    };
    wrapper.addEventListener('wheel', onWheel, { passive: false });
    return () => wrapper.removeEventListener('wheel', onWheel);
  }, [shown]);

  if (!shown) return null;
  return (
    <div
      ref={wrapperRef}
      data-testid="link-layer"
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      <div ref={worldRef} className="absolute left-0 top-0">
        {badges.map(({ spot, links }) =>
          links.length > 1 ? (
            <LinksBadge key={spot.id} spot={spot} links={links} />
          ) : (
            <LinkBadge
              key={spot.id}
              x={spot.x}
              y={spot.y}
              dx={spot.dx}
              dy={spot.dy}
              name={links[0].name}
              href={links[0].href}
              diagramId={links[0].diagramId}
              shapeId={links[0].shapeId}
            />
          ),
        )}
        {words.map(({ spot, link }) => (
          <WordLink key={spot.id} spot={spot} link={link} />
        ))}
        {pointed && <WordLinkPill spot={pointed.spot} link={pointed.link} />}
      </div>
    </div>
  );
}

/** What makes an `<a>` of a link: a page in a new tab, a diagram opened here. */
function linkProps(link: ShownLink) {
  const web = !link.diagramId && !link.href.startsWith('mailto:');
  return {
    href: link.href,
    ...(web ? { target: '_blank', rel: 'noopener noreferrer' } : {}),
    draggable: false,
    onClick: (e: React.MouseEvent) => {
      // A diagram opens here; with a modifier, in a new tab as links do
      if (!link.diagramId || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      openLink(link);
    },
  };
}

/** Over linked words, for the keyboard and screen readers: the pointer goes through it. */
function WordLink({ spot, link }: { spot: WordSpot; link: ShownLink }) {
  return (
    <a
      {...linkProps(link)}
      aria-label={`${spot.text.trim()}: open ${link.name}`}
      data-testid="word-link"
      className="absolute left-0 top-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ui-accent"
      style={{
        width: `calc(var(--zoom) * ${spot.width}px)`,
        height: `calc(var(--zoom) * ${spot.height}px)`,
        transform:
          `translate(calc(var(--zoom) * ${spot.cx}px - 50%), ` +
          `calc(var(--zoom) * ${spot.cy}px - 50%)) rotate(${spot.angle}rad)`,
      }}
    />
  );
}

/** Under the linked words pointed at: where they go. */
function WordLinkPill({ spot, link }: { spot: WordSpot; link: ShownLink }) {
  const Icon = link.diagramId ? ArrowUpRight : Link2;
  const below = Math.abs(Math.sin(spot.angle)) > 0.5 ? spot.width / 2 : spot.height / 2;
  return (
    <a
      {...linkProps(link)}
      data-word-link
      data-testid="word-link-pill"
      className="ui-popover pointer-events-auto absolute left-0 top-0 flex max-w-64 items-center gap-1.5 whitespace-nowrap px-2 py-1 text-xs font-medium text-ui-accent hover:underline"
      style={{
        transform:
          `translate(calc(var(--zoom) * ${spot.cx}px - 50%), ` +
          `calc(var(--zoom) * ${spot.cy + below}px + 4px))`,
      }}
    >
      <Icon size={12} strokeWidth={2.25} className="shrink-0" aria-hidden="true" />
      <span className="truncate">{link.name}</span>
    </a>
  );
}

const LinkBadge = memo(function LinkBadge({
  x,
  y,
  dx,
  dy,
  ...link
}: Pick<LinkSpot, 'x' | 'y' | 'dx' | 'dy'> & ShownLink) {
  const Icon = link.diagramId ? ArrowUpRight : Link2;
  return (
    <a
      {...linkProps(link)}
      aria-label={`Open ${link.name}`}
      data-tip={link.name}
      data-tip-side="top"
      data-testid="link-badge"
      className="ui-link-badge"
      style={{ transform: `${badgePlace({ x, y, dx, dy })} scale(var(--badge))` }}
    >
      <Icon size={12} strokeWidth={2.25} aria-hidden="true" />
    </a>
  );
});

const badgePlace = ({ x, y, dx, dy }: Pick<LinkSpot, 'x' | 'y' | 'dx' | 'dy'>) =>
  `translate(calc(var(--zoom) * ${x}px + var(--badge) * ${dx}px - 50%), ` +
  `calc(var(--zoom) * ${y}px + var(--badge) * ${dy}px - 50%))`;

/** A list this wide opens to the right of a badge nearer than that to the left edge. */
const LIST_WIDTH = 240;

/** The badge of a shape with several links: it lists them. */
function LinksBadge({ spot, links }: { spot: LinkSpot; links: ShownLink[] }) {
  const [open, setOpen] = useState<'left' | 'right' | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(null);
      buttonRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const toggle = () => {
    const layer = rootRef.current?.closest('[data-testid="link-layer"]');
    const from = layer?.getBoundingClientRect().left ?? 0;
    const at = buttonRef.current?.getBoundingClientRect().right ?? 0;
    setOpen((was) => (was ? null : at - from < LIST_WIDTH + 8 ? 'right' : 'left'));
  };

  return (
    <div
      ref={rootRef}
      className={`absolute left-0 top-0 size-5 ${open ? 'z-10' : ''}`}
      style={{ transform: badgePlace(spot) }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={`${links.length} links`}
        aria-expanded={open !== null}
        data-tip={open ? undefined : links.map((l) => l.name).join(', ')}
        data-tip-side="top"
        data-testid="link-badge"
        className="ui-link-badge"
        style={{ transform: 'scale(var(--badge))' }}
        onClick={toggle}
      >
        <List size={12} strokeWidth={2.25} aria-hidden="true" />
      </button>
      {open && (
        <ul
          data-testid="link-list"
          className={`ui-popover pointer-events-auto absolute top-full mt-1 w-max p-1 ${
            open === 'left' ? 'right-0' : 'left-0'
          }`}
          style={{ maxWidth: LIST_WIDTH }}
          onClick={() => setOpen(null)}
        >
          {links.map((link, i) => {
            const Icon = link.diagramId ? ArrowUpRight : Link2;
            return (
              <li key={`${link.href}:${i}`}>
                <a
                  {...linkProps(link)}
                  className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-ui-fg outline-none hover:bg-ui-hover focus-visible:bg-ui-hover"
                >
                  <Icon size={12} className="shrink-0 text-ui-accent" aria-hidden="true" />
                  <span className="truncate">{link.name}</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
