import { beforeEach, describe, expect, it } from 'vitest';
import type { RectangleElement } from '@mavisdraw/types';
import { SHAPES } from '@mavisdraw/export/library';
import {
  GENERAL_SHAPES,
  newShape,
  PLAIN_SHAPES,
  sameShape,
  shapeName,
  shapeOf,
  sizeOfShape,
} from '../editor/shapeChoice';
import { drawnAs } from '../editor/drawnAs';
import { useToolStore } from '../stores/toolStore';

describe('what a shape is drawn as', () => {
  beforeEach(() => useToolStore.getState().setTool('select'));

  it('a new one is what was picked, at the size drawn, in colours that say what it is if it’s a pattern', () => {
    const hexagon = newShape({ type: 'rectangle', stencil: 'hexagon' }, 'd', 1, 2, 30, 40);
    expect(hexagon).toMatchObject({ type: 'rectangle', stencil: 'hexagon', width: 30, height: 40 });
    expect(hexagon.backgroundColor).toBe('transparent');
    const topic = newShape({ type: 'rectangle', stencil: 'topic' }, 'd', 0, 0, 210, 64);
    expect(topic.backgroundColor).not.toBe('transparent');
    const triangle = newShape({ type: 'triangle', stencil: null }, 'd', 0, 0, 80, 60);
    expect(triangle.type).toBe('triangle');
    expect('stencil' in triangle).toBe(false);
    expect(shapeOf(hexagon)).toEqual({ type: 'rectangle', stencil: 'hexagon' });
    expect(shapeOf(triangle)).toEqual({ type: 'triangle', stencil: null });
  });

  it('every choice has a name of its own and a size', () => {
    const all = [...PLAIN_SHAPES, ...GENERAL_SHAPES];
    expect(all).toHaveLength(6 + SHAPES.length);
    expect(new Set(all.map((s) => s.label)).size).toBe(all.length);
    for (const { choice, label } of all) {
      expect(shapeName(choice)).toBe(label);
      expect(sizeOfShape(choice).width).toBeGreaterThan(20);
      expect(all.filter((o) => sameShape(o.choice, choice))).toHaveLength(1);
    }
  });

  it('picking a shape picks the tool that draws it', () => {
    useToolStore.getState().setShape({ type: 'rectangle', stencil: 'star' });
    expect(useToolStore.getState()).toMatchObject({
      activeTool: 'shape',
      shape: { stencil: 'star' },
      isToolLocked: false,
    });
  });

  it('a small box drawn as a general shape keeps its size; a pattern needs room for its glyph', () => {
    const box = newShape({ type: 'rectangle', stencil: null }, 'd', 0, 0, 60, 40);
    const asHexagon = drawnAs(box, { type: 'rectangle', stencil: 'hexagon' }, undefined);
    expect(asHexagon).toMatchObject({ stencil: 'hexagon' });
    expect('width' in asHexagon).toBe(false);
    const asTopic = drawnAs(box, { type: 'rectangle', stencil: 'topic' }, undefined);
    expect((asTopic as RectangleElement).width).toBe(210);
  });
});
