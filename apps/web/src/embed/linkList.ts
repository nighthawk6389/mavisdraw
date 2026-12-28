/**
 * The links of a shape that has several (`g.links` in the drawing): its badge
 * lists them, as in the editor. They're real links in the list, so the
 * browser does what it does with links.
 */

/** Room for the list to the left of a badge; nearer to the edge, it opens to the right. */
const LIST_WIDTH = 240;

export function linkList(canvas: HTMLElement, follow: (link: Element) => void) {
  let shown: { badge: Element; list: HTMLElement } | null = null;

  /** False when there was none to close. */
  const close = (refocus = false): boolean => {
    if (!shown) return false;
    const { badge, list } = shown;
    shown = null;
    list.remove();
    badge.setAttribute('aria-expanded', 'false');
    if (refocus) (badge as SVGElement).focus({ preventScroll: true });
    return true;
  };

  const open = (badge: Element, focusFirst: boolean) => {
    const list = document.createElement('ul');
    list.className = 'link-list';
    for (const link of Array.from(badge.querySelectorAll('a.link'))) {
      const entry = document.createElement('a');
      entry.textContent = (link.getAttribute('aria-label') ?? '').replace(/^Open /, '');
      const href = link.getAttribute('href');
      if (href) {
        entry.href = href;
        entry.target = '_blank';
        entry.rel = 'noopener noreferrer';
      } else {
        // Another level of the map: here, in the viewer
        entry.tabIndex = 0;
        entry.setAttribute('role', 'link');
        entry.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') entry.click();
        });
      }
      entry.addEventListener('click', () => {
        close();
        if (!href) follow(link);
      });
      const item = document.createElement('li');
      item.append(entry);
      list.append(item);
    }
    const around = canvas.getBoundingClientRect();
    const at = (badge.querySelector('rect') ?? badge).getBoundingClientRect();
    const leftwards = at.right - around.left > LIST_WIDTH + 8;
    list.style.top = `${at.bottom - around.top + 4}px`;
    if (leftwards) list.style.right = `${around.right - at.right}px`;
    else list.style.left = `${Math.max(4, at.left - around.left)}px`;
    // (Pressing in it isn't pressing the map: no drag starts, nothing is followed)
    list.addEventListener('pointerdown', (e) => e.stopPropagation());
    list.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    list.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace') e.stopPropagation();
    });
    canvas.append(list);
    badge.setAttribute('aria-expanded', 'true');
    shown = { badge, list };
    if (focusFirst) list.querySelector('a')?.focus({ preventScroll: true });
  };

  return {
    close,
    toggle(badge: Element, focusFirst = false) {
      const again = shown?.badge === badge;
      close();
      if (!again) open(badge, focusFirst);
    },
    /** The badges of a new drawing: reachable by keyboard and screen readers too. */
    prepare(svg: SVGElement) {
      close();
      for (const badge of Array.from(svg.querySelectorAll('g.links'))) {
        const names = Array.from(badge.querySelectorAll('a.link'), (a) =>
          (a.getAttribute('aria-label') ?? '').replace(/^Open /, ''),
        );
        badge.setAttribute('tabindex', '0');
        badge.setAttribute('role', 'button');
        badge.setAttribute('aria-expanded', 'false');
        badge.setAttribute('aria-label', `${names.length} links: ${names.join(', ')}`);
        badge.addEventListener('keydown', (e) => {
          const { key } = e as KeyboardEvent;
          if (key !== 'Enter' && key !== ' ') return;
          e.preventDefault();
          e.stopPropagation();
          this.toggle(badge, true);
        });
      }
    },
  };
}
