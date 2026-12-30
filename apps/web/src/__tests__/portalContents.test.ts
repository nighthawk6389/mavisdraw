import { describe, it, expect, beforeEach } from 'vitest';
import type { PortalElement } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';
import { classTable } from '../editor/classTable';
import { portalContents } from '@mavisdraw/export/portal-contents';

const D = 'inside';
const store = () => useElementsStore.getState();

describe('what a nested system’s card lists', () => {
  beforeEach(() => useElementsStore.setState({ elements: new Map(), history: [] }));

  const named = (text: string, x: number, y: number) => {
    const box = store().createElement('rectangle', D, x, y, 120, 60);
    store().addElement(box);
    store().createBoundText(box.id, text);
    return box;
  };

  it('its named shapes and nested systems, top to bottom, not how they connect', () => {
    const api = named('API', 0, 0);
    const db = named('Orders DB', 0, 200);
    named('Cache', 300, 0);
    const nested = store().createElement('portal', D, 0, 400, 200, 120) as PortalElement;
    store().addElement({ ...nested, label: 'Billing' } as PortalElement);
    // A connector's label says how, not what
    const arrow = store().createElement('arrow', D, 0, 0, 10, 10);
    store().addElement(arrow);
    store().createBoundText(arrow.id, 'reads');
    // Elsewhere, and deleted: not listed
    store().addElement(store().createElement('rectangle', 'other', 0, 0, 10, 10));
    void api;
    void db;
    expect(portalContents(store().elements, D)).toEqual(['API', 'Cache', 'Orders DB', 'Billing']);
  });

  it('its tables too: classes, or a database’s', () => {
    named('API', 0, 0);
    const parts = { stereotypes: ['entity'], attributes: { text: '+int id' } };
    const table = classTable({ text: 'Order' }, parts);
    store().addElement({ ...table, id: 'order', diagramId: D, y: 100 });
    expect(portalContents(store().elements, D)).toEqual(['API', 'Order']);
  });

  it('each name once, and no more than asked', () => {
    for (let i = 0; i < 20; i++) named(i % 2 ? 'Worker' : `Service ${i}`, 0, i * 100);
    const names = portalContents(store().elements, D, 5);
    expect(names).toHaveLength(5);
    expect(names.filter((n) => n === 'Worker')).toHaveLength(1);
  });
});
