import { nanoid } from 'nanoid';
import type { Diagram, MavisElement } from '@mavisdraw/types';
import { remapScene } from '@mavisdraw/export/remap';
import { withFittedTables } from '../stores/cellShapes';

/**
 * Bring an imported file's diagrams and elements into the open project:
 * its top level merged into `target`, its nested diagrams new ones of this
 * project, every id fresh and its components new ones (see remapScene in
 * @mavisdraw/export, which the server uses for maps agents upload). Tables' rows grow to hold their
 * words: whatever wrote the file may have guessed how long those are.
 */
export function remapImport(
  file: { diagrams: Diagram[]; elements: MavisElement[]; rootDiagramId?: string },
  target: Pick<Diagram, 'id' | 'projectId' | 'createdBy'>,
  newId: () => string = nanoid,
): { diagrams: Diagram[]; elements: MavisElement[] } {
  const { diagrams, elements } = remapScene(file, target, newId, { fresh: true });
  return { diagrams, elements: withFittedTables(elements) };
}
