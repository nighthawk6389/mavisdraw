import { describe, it, expect } from 'vitest';
import type { MavisElement } from '@mavisdraw/types';
import { CanvasRenderer } from '../components/canvas/CanvasRenderer';

/**
 * A 2D context that records what's drawn and the turn in effect for it
 * (through save, rotate and restore), enough for a selection border.
 */
function recordingContext() {
  const drawn: Array<{ call: string; args: unknown[]; turn: number }> = [];
  const stack: number[] = [];
  let turn = 0;
  const state: Record<string, unknown> = {};
  const ctx = new Proxy(state, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      return (...args: unknown[]) => {
        if (prop === 'save') stack.push(turn);
        else if (prop === 'restore') turn = stack.pop() ?? 0;
        else if (prop === 'rotate') turn += args[0] as number;
        else drawn.push({ call: prop, args, turn });
        return prop === 'measureText' ? { width: 30 } : undefined;
      };
    },
    set(target, prop: string, value) {
      target[prop] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawn };
}

function border(element: Partial<MavisElement>) {
  const { ctx, drawn } = recordingContext();
  // (A renderer without its canvases: it draws on the context it's given)
  const renderer = Object.create(CanvasRenderer.prototype, {
    viewport: { value: { getViewport: () => ({ zoom: 1 }) } },
  }) as CanvasRenderer;
  renderer.renderRemoteSelectionBorder(
    ctx,
    { x: 0, y: 0, width: 100, height: 60, angle: 0, ...element } as MavisElement,
    '#e03131',
    'Ana',
  );
  return {
    box: drawn.find((d) => d.call === 'strokeRect')!,
    name: drawn.find((d) => d.call === 'fillText')!,
  };
}

describe('a teammate’s selection border', () => {
  it('around an unturned shape: square to it, the name above its top left', () => {
    const { box, name } = border({});
    expect(box.turn).toBe(0);
    expect(box.args).toEqual([-4, -4, 108, 68]);
    expect(name.turn).toBe(0);
    expect(name.args.slice(0, 2)).toEqual(['Ana', 0]);
  });

  it('around a turned shape: turned with it, the name upright above what it takes up', () => {
    const { box, name } = border({ angle: Math.PI / 2 });
    expect(box.turn).toBeCloseTo(Math.PI / 2);
    expect(name.turn).toBe(0);
    // Turned a quarter, the 108×68 border takes up 68 across and 108 down, about (50, 30)
    expect(name.args[1]).toBeCloseTo(50 - 34 + 4);
    expect(name.args[2]).toBeCloseTo(30 - 54 - 2 - 2);
  });
});
