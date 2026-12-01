import { describe, it, expect, beforeEach } from 'vitest';
import type { TextElement } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';
import { useStylePrefs, pick } from '../stores/stylePrefsStore';
import { useUIStore } from '../stores/uiStore';

const create = (
  type: Parameters<ReturnType<typeof useElementsStore.getState>['createElement']>[0],
) => useElementsStore.getState().createElement(type, 'd', 0, 0, 100, 60);

beforeEach(() => {
  useStylePrefs.getState().reset();
  useUIStore.getState().setRenderMode('clean');
});

describe('the style new shapes get', () => {
  it('is the last one chosen', () => {
    useStylePrefs
      .getState()
      .remember({ strokeColor: '#e03131', backgroundColor: '#a5d8ff', fillStyle: 'solid' });
    expect(create('rectangle')).toMatchObject({
      strokeColor: '#e03131',
      backgroundColor: '#a5d8ff',
      fillStyle: 'solid',
    });
  });

  it('connectors take the colour but no fill; text no outline width', () => {
    useStylePrefs
      .getState()
      .remember({ strokeColor: '#1971c2', backgroundColor: '#ffc9c9', strokeWidth: 4 });
    const arrow = create('arrow');
    expect(arrow.strokeColor).toBe('#1971c2');
    expect(arrow.backgroundColor).toBe('transparent');
    expect(create('text').strokeWidth).toBe(0);
  });

  it('connectors picked as Auto: the next one is routed by the app too', () => {
    useStylePrefs.getState().remember({ autoRoute: true, routingMode: 'straight' });
    expect(create('arrow')).toMatchObject({ autoRoute: true, routingMode: 'straight' });
    expect(create('line')).toMatchObject({ autoRoute: true });
    expect('autoRoute' in create('rectangle')).toBe(false);
    useStylePrefs.getState().remember({ routingMode: 'elbow', autoRoute: false });
    expect(create('arrow')).toMatchObject({ autoRoute: false, routingMode: 'elbow' });
  });

  it('keeps only style fields, and survives a reload (per browser)', () => {
    expect(pick({ strokeColor: '#000', x: 10, text: 'hi' })).toEqual({ strokeColor: '#000' });
    useStylePrefs.getState().remember({ opacity: 50 });
    expect(JSON.parse(localStorage.getItem('mavisdraw:style')!)).toEqual({ opacity: 50 });
  });

  it('text uses the render mode’s font unless one was chosen', () => {
    expect((create('text') as TextElement).fontFamily).toBe('sans-serif');
    useUIStore.getState().setRenderMode('sketchy');
    expect((create('text') as TextElement).fontFamily).toBe('hand-drawn');
    useStylePrefs.getState().remember({ fontFamily: 'monospace' });
    expect((create('text') as TextElement).fontFamily).toBe('monospace');
  });
});
