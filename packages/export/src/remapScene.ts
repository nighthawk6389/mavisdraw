import type { Diagram, MavisElement, PortalElement } from '@mavisdraw/types';
import { diagramLink, parseLink } from '@mavisdraw/math';

/**
 * An element with its links, and those of its words, changed to what `to`
 * says (undefined: to none). The same one when that changes nothing.
 */
export function relinked(el: MavisElement, to: (link: unknown) => unknown): MavisElement {
  let changed = false;
  const linkOf = <T extends object>(of: T): T => {
    if (!('link' in of) || of.link === undefined) return of;
    const { link, ...rest } = of;
    const goes = to(link);
    if (goes === link) return of;
    changed = true;
    return (goes === undefined ? rest : { ...of, link: goes }) as T;
  };
  const wordsOf = <T extends object>(of: T): T =>
    'runs' in of && Array.isArray(of.runs)
      ? { ...of, runs: of.runs.map((run) => (run && typeof run === 'object' ? linkOf(run) : run)) }
      : of;
  let out = wordsOf(linkOf(el));
  if (out.type === 'table') {
    const cells = Object.entries(out.cells ?? {});
    out = {
      ...out,
      cells: Object.fromEntries(cells.map(([key, cell]) => [key, cell && wordsOf(cell)])),
    };
  }
  return changed ? out : el;
}

/**
 * Bring an imported file's diagrams and elements into the open project.
 *
 * A file (a .mavisdraw export, Excalidraw, draw.io, a PNG with a scene) keeps
 * the ids of wherever it came from. Used as-is they point at another
 * project's diagrams (saves would go there, or be refused) and collide with
 * existing shapes when the same file is imported twice. So the file's
 * top-level diagram is merged into `target` (the diagram on screen), its
 * nested diagrams become new diagrams of this project, and every element,
 * diagram and group gets a fresh id, with the references between them
 * (portals, links, bindings, labels, groups) rewired. A system whose inside
 * isn't in the file opens into an empty diagram, as a newly drawn one does.
 *
 * The components it shows keep their ids, for a copy of a whole project.
 * Brought into a project (`fresh`), they're new ones too, the same one where
 * it was the same: nothing already here is renamed with them. But for those
 * `known` says (a database other systems use as well stays what it is). For
 * a copy of a part of the project itself (`within`), what leads out of that
 * part, a system or a link, still goes where it did.
 */
export function remapScene(
  file: { diagrams: Diagram[]; elements: MavisElement[]; rootDiagramId?: string },
  target: Pick<Diagram, 'id' | 'projectId' | 'createdBy'>,
  newId: () => string,
  options: {
    fresh?: boolean;
    known?: (el: MavisElement) => string | null | undefined;
    within?: boolean;
  } = {},
): { diagrams: Diagram[]; elements: MavisElement[] } {
  const fileDiagramIds = new Set(file.diagrams.map((d) => d.id));
  const roots = new Set(
    file.rootDiagramId && fileDiagramIds.has(file.rootDiagramId)
      ? [file.rootDiagramId]
      : file.diagrams
          .filter((d) => !d.parentDiagramId || !fileDiagramIds.has(d.parentDiagramId))
          .map((d) => d.id),
  );

  const diagramIds = new Map<string, string>();
  for (const d of file.diagrams) diagramIds.set(d.id, roots.has(d.id) ? target.id : newId());
  // Elements of a diagram the file doesn't describe land on screen too
  const diagramFor = (id: string) => diagramIds.get(id) ?? target.id;

  const elementIds = new Map(file.elements.map((el) => [el.id, newId()]));
  const groupIds = new Map<string, string>();
  const groupFor = (id: string) => {
    if (!groupIds.has(id)) groupIds.set(id, newId());
    return groupIds.get(id)!;
  };

  // (A shape showing what another was drawn as first goes by that one's id)
  const componentIds = new Map<string, string>();
  const componentFor = (id: string) => {
    if (!componentIds.has(id)) componentIds.set(id, elementIds.get(id) ?? newId());
    return componentIds.get(id)!;
  };

  const now = Date.now();
  const diagrams = file.diagrams
    .filter((d) => !roots.has(d.id))
    .map((d): Diagram => ({
      ...d,
      id: diagramIds.get(d.id)!,
      projectId: target.projectId,
      parentDiagramId: d.parentDiagramId ? diagramFor(d.parentDiagramId) : target.id,
      parentPortalId: d.parentPortalId ? (elementIds.get(d.parentPortalId) ?? null) : null,
      createdBy: target.createdBy,
      createdAt: now,
      updatedAt: now,
    }));

  const empty = new Map<string, string>();
  /** What a system opens into: the copy of its diagram, or one with nothing on it yet. */
  const insideOf = (portal: PortalElement): string => {
    const { targetDiagramId: inside, label } = portal;
    const known = diagramIds.get(inside) ?? empty.get(inside);
    if (known) return known;
    const id = newId();
    if (inside) empty.set(inside, id);
    const like = file.diagrams.find((d) => d.id === portal.diagramId) ?? file.diagrams[0];
    diagrams.push({
      viewBackgroundColor: like?.viewBackgroundColor ?? '#ffffff',
      gridEnabled: like?.gridEnabled ?? true,
      gridSize: like?.gridSize ?? 20,
      renderMode: like?.renderMode ?? 'sketchy',
      layers: [
        {
          id: 'default',
          name: 'Default',
          isVisible: true,
          isLocked: false,
          opacity: 100,
          order: 0,
        },
      ],
      id,
      title: label?.replace(/\s+/g, ' ').trim() || 'New Diagram',
      projectId: target.projectId,
      parentDiagramId: diagramFor(portal.diagramId),
      parentPortalId: elementIds.get(portal.id)!,
      createdBy: target.createdBy,
      createdAt: now,
      updatedAt: now,
    });
    return id;
  };

  // A link to another diagram (or a shape on it): the copy of it, if it came along
  const linkFor = (value: unknown): unknown => {
    const link = parseLink(value);
    if (link?.kind !== 'diagram') return value;
    const copy = diagramIds.get(link.id);
    if (!copy && options.within) return value;
    return copy && diagramLink(copy, link.shape && elementIds.get(link.shape));
  };

  const elements = file.elements.map((el) => {
    const source = el as unknown as Record<string, unknown>;
    const out: Record<string, unknown> = {
      ...source,
      id: elementIds.get(el.id)!,
      diagramId: diagramFor(el.diagramId),
      groupIds: (el.groupIds ?? []).map(groupFor),
    };
    delete out.was;
    const ref = (id: unknown) => (typeof id === 'string' ? elementIds.get(id) : undefined);
    if (Array.isArray(el.boundElements)) {
      out.boundElements = el.boundElements
        .filter((b) => elementIds.has(b.id))
        .map((b) => ({ ...b, id: ref(b.id)! }));
    }
    for (const key of ['startBinding', 'endBinding'] as const) {
      const binding = source[key] as { elementId: string } | null | undefined;
      if (binding)
        out[key] = ref(binding.elementId)
          ? { ...binding, elementId: ref(binding.elementId) }
          : null;
    }
    if (source.containerId) out.containerId = ref(source.containerId) ?? null;
    const known = options.known?.(el);
    if (known) out.componentId = known;
    else if (el.componentId && options.fresh) out.componentId = componentFor(el.componentId);
    if (el.type === 'portal' && !el.isDeleted) {
      const { targetDiagramId: inside } = el as PortalElement;
      const leadsOut = options.within && inside && !diagramIds.has(inside);
      out.targetDiagramId = leadsOut ? inside : insideOf(el as PortalElement);
    }
    // (Linked words go to the copies too)
    return relinked(out as unknown as MavisElement, linkFor);
  });

  // Its shapes know the connectors that join them, whatever the file says
  // (draw.io's says nothing): moved, they bring them along
  const byId = new Map(elements.map((el) => [el.id, el]));
  for (const el of elements) {
    if (el.type !== 'arrow' && el.type !== 'line') continue;
    for (const end of [el.startBinding, el.endBinding]) {
      const shape = end && byId.get(end.elementId);
      if (!shape || shape.boundElements?.some((b) => b.id === el.id)) continue;
      shape.boundElements = [...(shape.boundElements ?? []), { id: el.id, type: 'arrow' }];
    }
  }

  return { diagrams, elements };
}
