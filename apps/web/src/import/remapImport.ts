import { nanoid } from 'nanoid';
import type { Diagram, MavisElement } from '@mavisdraw/types';
import { remapScene } from '@mavisdraw/export/remap';

/**
 * Bring an imported file's diagrams and elements into the open project:
 * its top level merged into `target`, its nested diagrams new ones of this
 * project, every id fresh (see remapScene in @mavisdraw/export, which the
 * server uses for maps agents upload).
 */
export function remapImport(
  file: { diagrams: Diagram[]; elements: MavisElement[]; rootDiagramId?: string },
  target: Pick<Diagram, 'id' | 'projectId' | 'createdBy'>,
  newId: () => string = nanoid,
): { diagrams: Diagram[]; elements: MavisElement[] } {
  return remapScene(file, target, newId);
}
