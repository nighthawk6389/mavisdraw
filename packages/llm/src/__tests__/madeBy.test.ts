import { describe, expect, it } from 'vitest';
import type { ProposedChange } from '@mavisdraw/types';
import { findTarget, madeBy, readWrittenLink, writeTarget } from '../index.js';

describe('what a proposal makes', () => {
  const contents = {
    markdown:
      '### Elements\n\n- [rectangle] "**Labels**"\n- [portal] "Carriers" → drills into "Carriers"\n\n## Carriers\n\n### Elements\n\n- [rectangle] "UPS"\n',
    shapes: [],
    total: 3,
  };
  const changes: ProposedChange[] = [
    { action: 'add', elementType: 'portal', label: 'Shipping', contents },
    { action: 'add', elementType: 'queue', label: 'Jobs' },
    { action: 'add', elementType: 'portal', label: 'Billing', detailDiagramId: 'b' },
    { action: 'modify', elementId: 'web', label: 'Storefront' },
    { action: 'modify', elementId: 'web', elementType: 'portal' },
    { action: 'modify', elementId: 'joins', label: 'calls' },
    { action: 'delete', elementId: 'old' },
  ];
  const made = madeBy(changes, { id: 'here', title: 'Shop' }, (id) =>
    id === 'web' ? 'Web' : undefined,
  );
  const at = (title: string, shape?: string) => findTarget(made, { title, shape });

  it('is somewhere its links can go: new systems, what’s in them, and what’s beside them', () => {
    expect(at('Shipping', 'labels')).toMatchObject({ shapeFound: true });
    expect(at('Carriers', 'UPS')).toMatchObject({ shapeFound: true });
    expect(at('Shop', 'Jobs')).toMatchObject({ shapeFound: true });
    // Called what it's renamed to, and still the shape that's there
    expect(at('shop', 'Storefront')).toEqual({ link: 'diagram:here#web', shapeFound: true });
    expect(at('Storefront')).toMatchObject({ shapeFound: true });
  });

  it('isn’t what’s there already, nor a connection by what it says', () => {
    expect(at('Billing')).toBeNull();
    expect(at('Web')).toBeNull();
    expect(at('Shop', 'calls')).toMatchObject({ shapeFound: false });
  });
});

it('writes where a link goes as it’s read', () => {
  for (const to of [{ title: 'Shop' }, { title: 'Shop "A"', shape: 'orders_db **v2**' }]) {
    const written = writeTarget(to);
    expect(writeTarget(readWrittenLink(written)!)).toBe(written);
  }
  expect(writeTarget({ title: 'Shop', shape: 'Orders' })).toBe('"Shop" › "Orders"');
});
