import type { MavisElement, ProposedChange, TextElement } from '@mavisdraw/types';
import { deserializeScene } from './deserialize.js';
import type { Targets } from './findTarget.js';

/**
 * What a proposal makes, as somewhere its links can go before it's applied:
 * what it adds to its own diagram (`here`) or gives a new name, and the
 * diagrams its new systems open into, with everything on them. Shapes that
 * are there already have their own ids; the others' are only for here.
 */
export function madeBy(
  changes: readonly ProposedChange[],
  here: { id: string; title: string },
  /** What a shape that's there is called (nothing for what isn't one, as a connector). */
  nameOf: (elementId: string) => string | undefined,
): Targets {
  const diagrams: Array<{ id: string; title: string }> = [here];
  const elements: MavisElement[] = [];
  const names = new Map<string, string>();
  for (const change of changes) {
    if (change.action !== 'modify' || !change.label) continue;
    if (nameOf(change.elementId) !== undefined) names.set(change.elementId, change.label);
  }
  const named = (id: string, text: string) => {
    const el: Partial<TextElement> = { id, type: 'text', diagramId: here.id, text };
    elements.push(el as TextElement);
  };
  const opens = (id: string, title: string, markdown: unknown) => {
    diagrams.push({ id, title });
    if (typeof markdown !== 'string') return;
    const inside = deserializeScene(markdown);
    diagrams.push(...inside.diagrams.filter((d) => d.id !== inside.rootDiagramId));
    for (const el of inside.elements) {
      elements.push(el.diagramId === inside.rootDiagramId ? { ...el, diagramId: id } : el);
    }
  };
  for (const [id, name] of names) named(id, name);
  changes.forEach((change, i) => {
    if (change.action === 'delete') return;
    if (change.action === 'add') named(`new-${i}`, change.label);
    if (change.elementType !== 'portal') return;
    if (change.action === 'add' && change.detailDiagramId) return;
    const title =
      change.action === 'add'
        ? change.label
        : (names.get(change.elementId) ?? nameOf(change.elementId));
    if (title) opens(`inside-${i}`, title, change.contents?.markdown);
  });
  return { diagrams, elements };
}
