import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { ArrowUpRight, Link2 } from 'lucide-react';
import { useDiagramStore } from '../../stores/diagramStore';
import { useElementsStore } from '../../stores/elementsStore';
import { useLayerStore } from '../../stores/layerStore';
import { usePresentStore } from '../../stores/presentStore';
import { useVersionStore } from '../../stores/versionStore';
import { useViewportStore } from '../../stores/viewportStore';
import {
  linkSpotsKey,
  openLink,
  readLinkSpots,
  shownLink,
  type LinkSpot,
  type ShownLink,
} from '../../editor/links';

/** Below this zoom the badges would be bigger than what they're on. */
const MIN_ZOOM = 0.25;

/**
 * A badge on each linked shape that opens its link. They're real links over
 * the canvas, so the browser does what it does with links: shows where one
 * goes, opens it in a new tab, copies its address, reaches it with Tab.
 */
export default function LinkLayer() {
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
  const key = useElementsStore((s) => linkSpotsKey(s.elements, diagramId, hidden));
  const badges = useMemo(
    () =>
      readLinkSpots(key).flatMap((spot) => {
        const link = shownLink(spot.link, diagrams);
        return link ? [{ spot, link }] : [];
      }),
    [key, diagrams],
  );
  const shown = badges.length > 0 && !presenting && !comparing;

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
        {badges.map(({ spot, link }) => (
          <LinkBadge
            key={spot.id}
            x={spot.x}
            y={spot.y}
            dx={spot.dx}
            dy={spot.dy}
            name={link.name}
            href={link.href}
            diagramId={link.diagramId}
          />
        ))}
      </div>
    </div>
  );
}

const LinkBadge = memo(function LinkBadge({
  x,
  y,
  dx,
  dy,
  ...link
}: Omit<LinkSpot, 'id' | 'link'> & ShownLink) {
  const Icon = link.diagramId ? ArrowUpRight : Link2;
  const web = !link.diagramId && !link.href.startsWith('mailto:');
  return (
    <a
      href={link.href}
      {...(web ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      draggable={false}
      aria-label={`Open ${link.name}`}
      data-tip={link.name}
      data-tip-side="top"
      data-testid="link-badge"
      className="ui-link-badge"
      style={{
        transform:
          `translate(calc(var(--zoom) * ${x}px + var(--badge) * ${dx}px - 50%), ` +
          `calc(var(--zoom) * ${y}px + var(--badge) * ${dy}px - 50%)) scale(var(--badge))`,
      }}
      onClick={(e) => {
        // A diagram opens here; with a modifier, in a new tab as links do
        if (!link.diagramId || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        openLink(link);
      }}
    >
      <Icon size={12} strokeWidth={2.25} aria-hidden="true" />
    </a>
  );
});
