import { describe, it, expect } from 'vitest';
import * as Y from 'yjs';
import type { MavisElement } from '@mavisdraw/types';
import { readElement, writeElement } from '../collab/ydocElements';

const box = { id: 'b', type: 'rectangle', x: 100, y: 100, width: 80, height: 40, version: 1 };

function sync(a: Y.Doc, b: Y.Doc) {
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
}

describe('two people moving one shape at once', () => {
  it('end with one person’s place, not x from one and y from the other', () => {
    for (let run = 0; run < 20; run++) {
      const ana = new Y.Doc();
      const ben = new Y.Doc();
      writeElement(ana.getMap('elements'), box as unknown as MavisElement);
      sync(ana, ben);
      // Ana drags right; Ben, at the same moment, drags down
      writeElement(ana.getMap('elements'), {
        ...box,
        x: 300,
        version: 2,
      } as unknown as MavisElement);
      writeElement(ben.getMap('elements'), {
        ...box,
        y: 300,
        version: 2,
      } as unknown as MavisElement);
      sync(ana, ben);
      const a = readElement(ana.getMap('elements').get('b'))!;
      const b = readElement(ben.getMap('elements').get('b'))!;
      expect([a.x, a.y]).toEqual([b.x, b.y]);
      expect([
        [300, 100],
        [100, 300],
      ]).toContainEqual([a.x, a.y]);
    }
  });
});
