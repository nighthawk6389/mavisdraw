import { describe, it, expect, beforeEach } from 'vitest';
import { useElementsStore } from '../stores/elementsStore';
import { dropFromLibrary, libraryDragData } from '../editor/insertFromLibrary';

beforeEach(() => {
  useElementsStore.setState({
    elements: new Map(),
    history: [],
    historyIndex: -1,
    clipboard: null,
  });
});

const shapes = () =>
  Array.from(useElementsStore.getState().elements.values()).filter((e) => e.type !== 'text');

describe('a library item dropped on the canvas', () => {
  it('a service or a pattern lands centred where it was dropped', () => {
    expect(
      dropFromLibrary(libraryDragData({ kind: 'entry', id: 'aws-s3' }), { x: 500, y: 300 }),
    ).toBe(true);
    const [s3] = shapes();
    expect(s3.x + s3.width / 2).toBeCloseTo(500, 0);
    expect(s3.y + s3.height / 2).toBeCloseTo(300, 0);
    expect(dropFromLibrary(libraryDragData({ kind: 'pattern', id: 'topic' }), { x: 0, y: 0 })).toBe(
      true,
    );
    expect(shapes()).toHaveLength(2);
  });

  it('anything else is not one of ours', () => {
    expect(dropFromLibrary('not json', { x: 0, y: 0 })).toBe(false);
    expect(dropFromLibrary(libraryDragData({ kind: 'entry', id: 'nope' }), { x: 0, y: 0 })).toBe(
      false,
    );
    expect(dropFromLibrary('{"kind":"image","id":"x"}', { x: 0, y: 0 })).toBe(false);
    expect(shapes()).toHaveLength(0);
  });
});
