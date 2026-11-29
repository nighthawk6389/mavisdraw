import { describe, it, expect, beforeEach } from 'vitest';
import type { Diagram, MavisElement, RectangleElement, TextElement } from '@mavisdraw/types';
import { catalogFor, stencilById } from '@mavisdraw/export/library';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useSelectionStore } from '../stores/selectionStore';
import { resourceLook } from '../repo/repoMap';
import { insertFromLibrary, insertPattern } from '../editor/insertFromLibrary';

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
    ).toEqual({ type: 'queue', icon: 'list-ordered' });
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
    ).toEqual({ type: 'cylinder', icon: 'database' });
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
    const payments = useElementsStore.getState().elements.get(paymentsId)!;
    expect(payments).toMatchObject({ stencil: 'external-system', icon: 'credit-card' });
    // Two in a row don't land on top of each other
    expect(payments.x !== cache.x || payments.y !== cache.y).toBe(true);
  });
});
