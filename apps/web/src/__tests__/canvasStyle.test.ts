import { describe, it, expect } from 'vitest';
import type { MavisElement } from '@mavisdraw/types';
import { PATTERN_TONES } from '@mavisdraw/export/stencils';
import { dressElement, styleColor } from '../editor/canvasStyle';

/** How each person's canvas style draws the same stored colours. */

const el = (type: string, extra: Record<string, unknown> = {}) =>
  ({
    id: 'e',
    type,
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    roundness: 0,
    ...extra,
  }) as unknown as MavisElement;

describe('the paper look', () => {
  it('draws everything exactly as stored, as the same object', () => {
    for (const e of [
      el('rectangle'),
      el('text'),
      el('arrow'),
      el('ellipse', { strokeColor: '#e03131' }),
    ]) {
      expect(dressElement(e, 'paper')).toBe(e);
    }
    expect(styleColor('#ffec99', 'fill', 'paper')).toBe('#ffec99');
  });
});

describe('the board look', () => {
  it('draws a shape nobody coloured as a white card with rounded corners', () => {
    const card = dressElement(el('rectangle'), 'board') as unknown as Record<string, unknown>;
    expect(card).toMatchObject({
      strokeColor: '#c4cad3',
      backgroundColor: '#ffffff',
      fillStyle: 'solid',
      roundness: 12,
    });
    // An ellipse is a card too, without corners to round
    expect(dressElement(el('ellipse'), 'board')).not.toHaveProperty('roundness', 12);
  });

  it('keeps labels dark and connectors grey, whatever the shapes do', () => {
    expect(dressElement(el('text'), 'board').strokeColor).toBe('#1f2328');
    expect(dressElement(el('arrow'), 'board').strokeColor).toBe('#57606a');
    expect(dressElement(el('arrow', { strokeColor: '#e03131' }), 'board').strokeColor).toBe(
      '#ef4444',
    );
  });

  it('turns palette fills into sticky-note colours, and palette outlines into the board’s', () => {
    const yellow = dressElement(
      el('rectangle', { strokeColor: '#E03131', backgroundColor: '#ffec99' }),
      'board',
    );
    expect(yellow.backgroundColor).toBe('#fff9b1');
    expect(yellow.strokeColor).toBe('#ef4444');
    expect(styleColor('#ffec99', 'fill', 'board')).toBe('#fff9b1');
    expect(styleColor('#1e1e1e', 'stroke', 'board')).toBe('#1f2328');
  });

  it('gives each pattern tone its board version', () => {
    const topic = dressElement(
      el('rectangle', { stencil: 'topic', ...PATTERN_TONES.messaging }),
      'board',
    ) as unknown as Record<string, unknown>;
    expect(topic).toMatchObject({ strokeColor: '#f97316', backgroundColor: '#ffe8cc' });
    // A pattern keeps its own outline: no rounded corners forced on it
    expect(topic.roundness).toBe(0);
    const db = dressElement(el('cylinder', { ...PATTERN_TONES.data }), 'board');
    expect(db.backgroundColor).toBe('#dbeafe');
    const system = dressElement(el('portal', { ...PATTERN_TONES.system }), 'board');
    expect(system).toMatchObject({ strokeColor: '#0d9488', backgroundColor: '#f0fdfa' });
  });

  it('leaves colours someone typed in, and pictures, as they are', () => {
    const custom = dressElement(
      el('rectangle', { strokeColor: '#123456', backgroundColor: '#abcdef' }),
      'board',
    );
    expect(custom.strokeColor).toBe('#123456');
    expect(custom.backgroundColor).toBe('#abcdef');
    const image = el('image', { strokeColor: '#1e1e1e' });
    expect(dressElement(image, 'board')).toBe(image);
    expect(styleColor('#abcdef', 'fill', 'board')).toBe('#abcdef');
  });

  it('never changes what is stored', () => {
    const stored = el('rectangle', { backgroundColor: '#a5d8ff' });
    const before = JSON.stringify(stored);
    dressElement(stored, 'board');
    expect(JSON.stringify(stored)).toBe(before);
  });
});
