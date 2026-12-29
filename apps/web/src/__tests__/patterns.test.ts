import { describe, it, expect, beforeEach } from 'vitest';
import type { Diagram, MavisElement, RectangleElement, TextElement } from '@mavisdraw/types';
import { catalogFor, stencilById } from '@mavisdraw/export/library';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useSelectionStore } from '../stores/selectionStore';
import { resourceLook } from '../repo/repoMap';
import { insertFromLibrary, insertPattern } from '../editor/insertFromLibrary';
import { colourDrawnShape, colourNewShape, recolourFor } from '../editor/patternStyle';
import { anchoredPoint, getBindingEdgePoint } from '../stores/elementBindings';
import { getAnchorPoints, hitTestElement } from '../components/canvas/HitTesting';

describe('what a repository’s resources are drawn as', () => {
  it('a topic as a topic, a log as a log, a queue as a queue', () => {
    expect(
      resourceLook({ name: 'order-placed', kind: 'queue', technology: 'Kafka', detail: 'topic' }),
    ).toEqual({ type: 'rectangle', stencil: 'event-log' });
    // A topic on a broker that's drawn as a queue still fans out
    expect(
      resourceLook({ name: 'orders', kind: 'queue', technology: 'RabbitMQ', detail: 'topic' }),
    ).toEqual({ type: 'rectangle', stencil: 'topic' });
    expect(resourceLook({ name: 'SNS', kind: 'queue' })).toEqual({
      type: 'rectangle',
      stencil: 'topic',
    });
    expect(
      resourceLook({ name: 'invoices', kind: 'queue', technology: 'SQS', detail: 'queue' }),
    ).toEqual({ type: 'queue' });
  });

  it('a queue named for what couldn’t be delivered as a dead-letter channel', () => {
    for (const name of ['orders-dlq', 'orders.DLQ', 'dead_letter_orders', 'OrdersDeadLetter']) {
      expect(
        resourceLook({ name, kind: 'queue', technology: 'SQS', detail: 'queue' }).stencil,
        name,
      ).toBe('dead-letter');
    }
    // …and not one that merely starts the same way
    expect(
      resourceLook({ name: 'deadline-jobs', kind: 'queue', technology: 'SQS', detail: 'queue' })
        .stencil,
    ).toBeUndefined();
  });

  it('stores by what they keep, and an outside service as an outside system', () => {
    expect(resourceLook({ name: 'Redis', kind: 'cache' })).toEqual({
      type: 'rectangle',
      stencil: 'cache',
    });
    expect(resourceLook({ name: 'Hazelcast', kind: 'cache' }).stencil).toBe('cache');
    expect(resourceLook({ name: 'S3', kind: 'datastore' }).stencil).toBe('object-store');
    expect(
      resourceLook({
        name: 'orders',
        kind: 'datastore',
        technology: 'PostgreSQL',
        detail: 'database',
      }),
    ).toEqual({ type: 'cylinder' });
    // What kind of outside system it is still shows
    expect(resourceLook({ name: 'Stripe', kind: 'external' })).toEqual({
      type: 'rectangle',
      stencil: 'external-system',
      icon: 'credit-card',
    });
    expect(resourceLook({ name: 'Ledger', kind: 'external' })).toEqual({
      type: 'rectangle',
      stencil: 'external-system',
    });
  });
});

describe('putting a pattern on the canvas', () => {
  const ROOT = 'root';
  beforeEach(() => {
    useElementsStore.setState({
      elements: new Map(),
      history: [],
      historyIndex: -1,
      clipboard: null,
    });
    useDiagramStore.setState({
      diagrams: new Map([[ROOT, { id: ROOT, title: 'Root', layers: [] } as unknown as Diagram]]),
      activeDiagramId: ROOT,
      diagramPath: [ROOT],
    });
  });

  const els = () =>
    Array.from(useElementsStore.getState().elements.values()).filter((e) => !e.isDeleted);
  const labelOf = (shape: MavisElement) =>
    (
      els().find((e) => e.type === 'text' && (e as TextElement).containerId === shape.id) as
        | TextElement
        | undefined
    )?.text;

  it('at its own size, called by its short name, selected, in one undo step', () => {
    const id = insertPattern(stencilById('topic')!, { x: 0, y: 0 });
    const shape = useElementsStore.getState().elements.get(id) as RectangleElement;
    expect(shape).toMatchObject({ type: 'rectangle', stencil: 'topic', width: 210, height: 64 });
    expect(labelOf(shape)).toBe('Topic');
    expect(useSelectionStore.getState().selectedIds).toEqual(new Set([id]));
    useElementsStore.getState().undo();
    expect(els()).toHaveLength(0);
  });

  it('a service from the catalog as its pattern, with an icon only where it says more', () => {
    const cacheId = insertFromLibrary(catalogFor('redis')!, { x: 0, y: 0 });
    const paymentsId = insertFromLibrary(catalogFor('stripe')!, { x: 0, y: 0 });
    const cache = useElementsStore.getState().elements.get(cacheId)!;
    expect(cache).toMatchObject({ type: 'rectangle', stencil: 'cache' });
    expect(cache.icon).toBeUndefined();
    // Its name is beside its symbol, not over it
    const { left } = stencilById('cache')!.insets(cache.width, cache.height);
    const name = els().find((e) => (e as TextElement).containerId === cacheId)!;
    expect(left).toBeGreaterThan(30);
    expect(name.x).toBeGreaterThanOrEqual(cache.x + left);
    const payments = useElementsStore.getState().elements.get(paymentsId)!;
    expect(payments).toMatchObject({ stencil: 'external-system', icon: 'credit-card' });
    // Two in a row don't land on top of each other
    expect(payments.x !== cache.x || payments.y !== cache.y).toBe(true);
  });
});

describe('what colour a shape is', () => {
  const shape = (over: Partial<MavisElement> = {}) =>
    ({
      type: 'rectangle',
      strokeColor: '#1e1e1e',
      backgroundColor: 'transparent',
      fillStyle: 'none',
      ...over,
    }) as MavisElement;

  it('a new one by what it is; a cloud service in its provider’s colour, on a tint', () => {
    const topic = shape();
    colourNewShape(topic, { stencil: 'topic' });
    expect(topic).toMatchObject({
      strokeColor: '#f08c00',
      backgroundColor: '#fff4e6',
      fillStyle: 'solid',
    });
    const s3 = shape();
    colourNewShape(s3, { stencil: 'object-store', providerColor: '#c2410c' });
    expect(s3.strokeColor).toBe('#c2410c');
    expect(s3.backgroundColor).toMatch(/^#f[0-9a-f]{5}$/);
    const plain = shape();
    colourNewShape(plain, { type: 'rectangle' });
    expect(plain).toMatchObject({ strokeColor: '#1e1e1e', backgroundColor: 'transparent' });
  });

  it('one drawn with a tool too, unless someone picked colours for what they draw', () => {
    const drawn = (type: string, over: Partial<MavisElement> = {}) => {
      const el = shape({ type, strokeWidth: 2, ...over } as Partial<MavisElement>);
      colourDrawnShape(el);
      return el;
    };
    expect(drawn('cylinder')).toMatchObject({
      strokeColor: '#1971c2',
      backgroundColor: '#e7f5ff',
      fillStyle: 'solid',
      strokeWidth: 1.5,
    });
    expect(drawn('queue').strokeColor).toBe('#f08c00');
    expect(drawn('portal').strokeColor).toBe('#0c8599');
    // A box or a circle says nothing by itself
    for (const type of ['rectangle', 'ellipse', 'diamond', 'triangle']) {
      expect(drawn(type)).toMatchObject({ strokeColor: '#1e1e1e', strokeWidth: 2 });
    }
    const red = drawn('cylinder', { strokeColor: '#e03131' });
    expect(red).toMatchObject({ strokeColor: '#e03131', backgroundColor: 'transparent' });
  });

  it('turned into another: a plain or toned one takes its colours, a coloured one keeps its own', () => {
    expect(recolourFor(shape(), { type: 'rectangle', stencil: 'cache' })).toEqual({
      strokeColor: '#1971c2',
      backgroundColor: '#e7f5ff',
      fillStyle: 'solid',
    });
    // From a cache's blue to a topic's orange
    const cache = shape({ strokeColor: '#1971c2', backgroundColor: '#e7f5ff' });
    expect(recolourFor(cache, { type: 'rectangle', stencil: 'topic' })).toMatchObject({
      strokeColor: '#f08c00',
    });
    // Back to a box: plain again
    expect(recolourFor(cache, { type: 'rectangle', stencil: null })).toEqual({
      strokeColor: '#1e1e1e',
      backgroundColor: 'transparent',
    });
    // Someone picked red: it stays red
    const red = shape({ strokeColor: '#e03131', backgroundColor: '#ffc9c9' });
    expect(recolourFor(red, { type: 'rectangle', stencil: 'cache' })).toEqual({});
    expect(recolourFor(shape(), { type: 'rectangle', stencil: null })).toEqual({});
  });

  it('from the library and on a map, in its colours', () => {
    useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
    useDiagramStore.setState({
      diagrams: new Map([
        ['root', { id: 'root', title: 'Root', layers: [] } as unknown as Diagram],
      ]),
      activeDiagramId: 'root',
      diagramPath: ['root'],
    });
    const id = insertPattern(stencilById('dead-letter')!, { x: 0, y: 0 });
    expect(useElementsStore.getState().elements.get(id)).toMatchObject({
      strokeColor: '#e03131',
      fillStyle: 'solid',
    });
    const db = insertFromLibrary(catalogFor('postgres')!, { x: 0, y: 0 });
    expect(useElementsStore.getState().elements.get(db)).toMatchObject({
      type: 'cylinder',
      strokeColor: '#1971c2',
    });
  });
});

describe('arrows and clicks follow a pattern’s silhouette', () => {
  const pattern = (stencil: string, width: number, height: number, angle = 0) =>
    ({
      id: 'p',
      type: 'rectangle',
      stencil,
      x: 100,
      y: 100,
      width,
      height,
      angle,
      strokeWidth: 2,
      isDeleted: false,
    }) as unknown as MavisElement;

  it('an arrow from above meets a person at the top of the head', () => {
    const person = pattern('person', 110, 120);
    const end = getBindingEdgePoint(person, 155, -200, 0);
    expect(end.x).toBeCloseTo(155, 3);
    expect(end.y).toBeLessThan(103);
    // From the upper left: the shoulder, not the box's empty corner
    const shoulder = getBindingEdgePoint(person, 0, 0, 0);
    expect(shoulder.x).toBeGreaterThan(104);
    expect(shoulder.y).toBeGreaterThan(120);
    // With a gap, that far beyond it
    const gapped = getBindingEdgePoint(person, 155, -200, 8);
    expect(gapped.y).toBeCloseTo(end.y - 8, 3);
  });

  it('a turned pattern too', () => {
    const turned = pattern('person', 110, 120, Math.PI);
    // Upside down: the head is at the bottom of the box
    const end = getBindingEdgePoint(turned, 155, 1000, 0);
    expect(end.y).toBeGreaterThan(217);
  });

  it('a message bus’s top attachment and dot are on its bar, not above its taps', () => {
    const bus = pattern('message-bus', 260, 76);
    const top = anchoredPoint(bus, [0.5, 0], 0);
    expect(top.y).toBeGreaterThan(110);
    const dot = getAnchorPoints(bus).find((a) => a.position === 'top')!;
    expect(dot.y).toBeCloseTo(top.y, 3);
    // An ordinary box keeps its box
    const box = { ...bus, stencil: null } as unknown as MavisElement;
    expect(anchoredPoint(box, [0.5, 0], 0).y).toBe(100);
  });

  it('a click beside a person’s head misses it; on it, or on its outline, hits', () => {
    const person = pattern('person', 110, 120);
    expect(hitTestElement({ x: 103, y: 103 }, person)).toBe(false);
    expect(hitTestElement({ x: 155, y: 110 }, person)).toBe(true);
    expect(hitTestElement({ x: 155, y: 190 }, person)).toBe(true);
    expect(hitTestElement({ x: 98, y: 190 }, person)).toBe(true);
  });
});
