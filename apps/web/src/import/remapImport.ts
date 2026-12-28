import { nanoid } from 'nanoid';
import type { Diagram, MavisElement } from '@mavisdraw/types';
import { isTable } from '@mavisdraw/math';
import { remapScene } from '@mavisdraw/export/remap';
import { fitTable } from '../utils/tableFit';

/**
 * Bring an imported file's diagrams and elements into the open project:
 * its top level merged into `target`, its nested diagrams new ones of this
 * project, every id fresh (see remapScene in @mavisdraw/export, which the
 * server uses for maps agents upload). Tables' rows grow to hold their
 * words: whatever wrote the file may have guessed how long those are.
 */
export function remapImport(
  file: { diagrams: Diagram[]; elements: MavisElement[]; rootDiagramId?: string },
  target: Pick<Diagram, 'id' | 'projectId' | 'createdBy'>,
  newId: () => string = nanoid,
): { diagrams: Diagram[]; elements: MavisElement[] } {
  const { diagrams, elements } = remapScene(file, target, newId);
  return { diagrams, elements: elements.map((el) => (isTable(el) ? fitTable(el, true) : el)) };
}
