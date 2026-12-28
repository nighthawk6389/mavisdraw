import type { Diagram, MavisElement } from '@mavisdraw/types';
import { diagramLink } from '@mavisdraw/math';
import { getElementLabel } from './labels.js';
import { nameKey } from './labelMarkdown.js';

/** Where a link can go: diagrams and what's on them (their titles and ids are all it takes). */
export interface Targets {
  diagrams: ReadonlyArray<Pick<Diagram, 'id' | 'title'>>;
  elements: readonly MavisElement[];
}

/** The link to a diagram of a map, or a shape on it, by their names (null: neither). */
export function findTarget(
  scene: Targets,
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
  scene: Pick<Targets, 'elements'>,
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
