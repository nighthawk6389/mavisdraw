import type { MavisDrawScene, ProposedChange } from '@mavisdraw/types';
import {
  diagramLink,
  findTarget,
  getElementLabel,
  madeBy,
  parseLink,
  readWrittenLink,
  webAddress,
  writeTarget,
} from '@mavisdraw/llm';

/**
 * A link as an agent writes it (an address, `"Diagram"`, `"Diagram" › "Shape"`),
 * as a proposal says it; or why it can't be one (`instead`: the diagram, when
 * that's there and the shape isn't).
 */
export type LinkResolver = (written: string) => ReadLink;
export type ReadLink = { link: string } | { error: string; instead?: string };

/** Reads the links of a proposal that makes these changes. */
export type ProposalLinks = (changes: ProposedChange[]) => LinkResolver;

/**
 * Reads links to a map's own diagrams and shapes, to the web, and to what the
 * proposal for `diagramId` makes itself: those stay as they're written, for
 * there's nothing to link to until it's applied.
 *
 * `projectName`: what read_architecture calls the top level.
 */
export function linkResolver(
  scene: MavisDrawScene,
  diagramId: string = scene.rootDiagramId,
  projectName?: string,
): ProposalLinks {
  const top = { id: scene.rootDiagramId, title: projectName ?? '' };
  const map = {
    diagrams: projectName ? [...scene.diagrams, top] : scene.diagrams,
    elements: scene.elements,
  };
  const here = {
    id: diagramId,
    title: scene.diagrams.find((d) => d.id === diagramId)?.title ?? '',
  };
  const there = (id: string | undefined) =>
    scene.elements.some((el) => el.id === id && !el.isDeleted);
  const nameOf = (id: string) => {
    const el = scene.elements.find((e) => e.id === id);
    if (!el || el.type === 'arrow' || el.type === 'line') return undefined;
    return getElementLabel(el, new Map(scene.elements.map((e) => [e.id, e])));
  };

  return (changes) => {
    const made = madeBy(changes, here, nameOf);
    // (Its own diagram, by the project's name too)
    if (projectName && diagramId === scene.rootDiagramId) {
      made.diagrams = [...made.diagrams, { ...here, title: projectName }];
    }
    return (written) => {
      const text = written.trim();
      // As it's kept already, when that's still somewhere
      const kept = text.startsWith('diagram:') ? parseLink(text) : null;
      if (kept?.kind === 'diagram' && scene.diagrams.some((d) => d.id === kept.id)) {
        return { link: diagramLink(kept.id, there(kept.shape) ? kept.shape : undefined) };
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
      const found = findTarget(map, to);
      if (found?.shapeFound) return { link: found.link };
      const makes = findTarget(made, to);
      if (makes?.shapeFound) {
        const at = parseLink(makes.link);
        const onIt = at?.kind === 'diagram' && at.id === here.id;
        // (One it only gives a new name is there already)
        if (onIt && there(at.shape)) return { link: makes.link };
        return { link: writeTarget(onIt ? { ...to, title: here.title } : to) };
      }
      if (!found && !makes) {
        const titles = scene.diagrams.slice(0, 40).map((d) => `"${d.title}"`);
        return { error: `no diagram is called "${to.title}" (there are ${titles.join(', ')})` };
      }
      return {
        error: `there's no "${to.shape}" on "${to.title}"`,
        instead: found?.link ?? writeTarget({ title: to.title }),
      };
    };
  };
}
