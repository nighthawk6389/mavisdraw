import { describe, it, expect } from 'vitest';
import type { PortalElement } from '@mavisdraw/types';
import { checkMarkdown, deserializeScene } from '../index';

/** A map written in MavisDraw's Markdown, checked before it's built or uploaded. */

const MAP = `# Architecture: Shop

### Elements

- [rectangle] "API" (pattern: gateway)
- [portal] "Orders" → drills into "Orders"

### Connections

- "API" --> "Orders"

## Orders

### Elements

- [cylinder] "Orders DB"
`;

describe('checkMarkdown', () => {
  it('finds nothing wrong with a good map', () => {
    expect(checkMarkdown(MAP)).toEqual([]);
  });

  it('knows every pattern MavisDraw draws, and names them when one is wrong', () => {
    const [problem] = checkMarkdown(MAP.replace('gateway', 'apigw'));
    expect(problem.line).toBe(5);
    expect(problem.message).toContain('unknown pattern "apigw"');
    for (const id of ['topic', 'gateway', 'cache', 'external-system', 'scheduled-job']) {
      expect(problem.message).toContain(id);
    }
  });
});

describe('deserializeScene', () => {
  it('gives each nested diagram the portal that opens into it', () => {
    const scene = deserializeScene(MAP);
    const portal = scene.elements.find((el) => el.type === 'portal') as PortalElement;
    const nested = scene.diagrams.find((d) => d.title === 'Orders')!;
    expect(portal.targetDiagramId).toBe(nested.id);
    expect(nested.parentPortalId).toBe(portal.id);
  });
});
