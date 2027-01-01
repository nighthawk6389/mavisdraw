import { importFromMiro, type MiroBoard } from '@mavisdraw/compat';
import { withSmallerPictures } from '../utils/imageInsert';
import { stayedBehind } from './miroBoard';
import { placeScene, sizeOfWords } from './placeScene';

/**
 * Put a board read from Miro on the diagram on screen. Says how many shapes
 * came, and what couldn't, in words; null when there was nothing to bring.
 */
export async function importMiroBoard(
  board: MiroBoard,
): Promise<{ shapes: number; behind: string[] } | null> {
  const { diagrams, elements, leftOut } = importFromMiro(board, { measure: sizeOfWords });
  const behind = stayedBehind(leftOut);
  if (elements.length === 0) return behind.length > 0 ? { shapes: 0, behind } : null;
  const placed = placeScene(
    { diagrams, elements: await withSmallerPictures(elements) },
    { seatLabels: true },
  );
  return placed && { shapes: placed.shapes, behind };
}
