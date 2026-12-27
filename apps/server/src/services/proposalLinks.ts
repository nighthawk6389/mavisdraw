import type { MavisDrawScene, MavisElement } from '@mavisdraw/types';
import {
  diagramLink,
  getElementLabel,
  parseLink,
  readWrittenLink,
  webAddress,
} from '@mavisdraw/llm';

/**
 * A link as an agent writes it (an address, `"Diagram"`, `"Diagram" › "Shape"`),
 * as an element keeps it; or why it can't be one.
 */
export type LinkResolver = (written: string) => { link: string } | { error: string };

/** Names compared as the Markdown writes them: on one line, in single quotes. */
export const nameKey = (s: string) =>
  s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/"/g, "'");

/** The link to a diagram of a map, or a shape on it, by their names (null: neither). */
export function findTarget(
  scene: Pick<MavisDrawScene, 'diagrams' | 'elements'>,
  to: { title: string; shape?: string },
): { link: string; shapeFound: boolean } | null {
  const called = scene.diagrams.filter((d) => nameKey(d.title) === nameKey(to.title));
  if (called.length === 0) return null;
  if (to.shape !== undefined) {
    const shape = shapeCalled(
      scene,
      called.map((d) => d.id),
      to.shape,
    );
    if (shape) return { link: diagramLink(shape.diagramId, shape.id), shapeFound: true };
  }
  return { link: diagramLink(called[0].id), shapeFound: to.shape === undefined };
}

/** A shape by its name on one of these diagrams: a component, else any text or picture. */
export function shapeCalled(
  scene: Pick<MavisDrawScene, 'diagrams' | 'elements'>,
  diagramIds: string[],
  name: string,
): MavisElement | undefined {
  const byId = new Map(scene.elements.map((el) => [el.id, el]));
  const candidates = scene.elements.filter(
    (el) =>
      !el.isDeleted &&
      diagramIds.includes(el.diagramId) &&
      !['arrow', 'line', 'freedraw', 'frame'].includes(el.type) &&
      !(el.type === 'text' && el.containerId && byId.has(el.containerId)) &&
      nameKey(getElementLabel(el, byId)) === nameKey(name),
  );
  return candidates.find((el) => el.type !== 'text' && el.type !== 'image') ?? candidates[0];
}

/** Reads links to a map's own diagrams and shapes, and to the web. */
export function linkResolver(scene: Pick<MavisDrawScene, 'diagrams' | 'elements'>): LinkResolver {
  return (written) => {
    const text = written.trim();
    // As it's kept already, when that's still somewhere
    const kept = text.startsWith('diagram:') ? parseLink(text) : null;
    if (kept?.kind === 'diagram' && scene.diagrams.some((d) => d.id === kept.id)) {
      const shape = scene.elements.some((el) => el.id === kept.shape && !el.isDeleted);
      return { link: diagramLink(kept.id, shape ? kept.shape : undefined) };
    }
    const to = readWrittenLink(text);
    if (!to) {
      const url = webAddress(text);
      return url
        ? { link: url }
        : {
            error: `"${text}" isn't a web address. For a diagram write its title in quotes ("Payments"), for a shape on it both names ("Payments" › "Ledger")`,
          };
    }
    const found = findTarget(scene, to);
    if (!found) {
      const titles = scene.diagrams.slice(0, 40).map((d) => `"${d.title}"`);
      return { error: `no diagram is called "${to.title}" (there are ${titles.join(', ')})` };
    }
    return found.shapeFound
      ? { link: found.link }
      : { error: `there's no "${to.shape}" on "${to.title}"` };
  };
}
