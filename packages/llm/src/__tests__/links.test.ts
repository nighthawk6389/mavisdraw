import { describe, it, expect } from 'vitest';
import type { PortalElement } from '@mavisdraw/types';
import { checkMarkdown } from '../check';
import { deserializeScene } from '../deserialize';
import { serializeScene } from '../serialize';

const MAP = `# Architecture: Shop

### Elements

- [rectangle] "API"
  - link: https://acme.com/runbook
- [rectangle] "Docs"
  - link: "Payments"
- [portal] "Payments" → drills into "Payments"
  - github: acme/payments
  - link: status.acme.com

## Payments

### Elements

- [rectangle] "Ledger"
  - link: "Shop"
`;

const linkOf = (scene: ReturnType<typeof deserializeScene>, name: string) => {
  const label = scene.elements.find((e) => e.type === 'text' && 'text' in e && e.text === name);
  const id = label?.type === 'text' ? label.containerId : null;
  return scene.elements.find(
    (e) => e.id === id || (e.type === 'portal' && (e as PortalElement).label === name),
  )?.link;
};

describe('links in a map written as Markdown', () => {
  it('go on the element above them: a page, or a diagram by its title', () => {
    const scene = deserializeScene(MAP);
    const payments = scene.diagrams.find((d) => d.title === 'Payments')!;
    expect(linkOf(scene, 'API')).toBe('https://acme.com/runbook');
    expect(linkOf(scene, 'Docs')).toBe(`diagram:${payments.id}`);
    expect(linkOf(scene, 'Payments')).toBe('https://status.acme.com/');
    expect(linkOf(scene, 'Ledger')).toBe(`diagram:${scene.rootDiagramId}`);
    expect(scene.elements.find((e) => e.type === 'portal')).toMatchObject({
      githubLink: { owner: 'acme', repo: 'payments' },
    });
  });

  it('are written back the same', () => {
    const again = serializeScene(deserializeScene(MAP), 'Shop');
    expect(again).toContain('- [rectangle] "API"\n  - link: https://acme.com/runbook\n');
    expect(again).toContain('- [rectangle] "Docs"\n  - link: "Payments"\n');
    expect(serializeScene(deserializeScene(again), 'Shop')).toBe(again);
  });

  const SHAPES = `# Architecture: Shop

### Elements

- [rectangle] "API"
  - link: "Payments" › "Ledger"
- [rectangle] "Docs"
  - link: "Payments" > "Books"
- [portal] "Payments" → drills into "Payments"

### Connections

- "API" -->[HTTPS] "Payments"
  - link: https://acme.com/openapi
- "API" --> "Docs"
  - link: "Payments" › "Ledger"
- "Docs" --> "API"

## Payments

### Elements

- [cylinder] "Ledger"
`;

  it('go to a shape on a diagram, by the names of both', () => {
    const scene = deserializeScene(SHAPES);
    const ledger = scene.elements.find((e) => e.type === 'cylinder')!;
    const link = `diagram:${ledger.diagramId}#${ledger.id}`;
    expect(linkOf(scene, 'API')).toBe(link);
    // A shape that isn't there: its diagram
    expect(linkOf(scene, 'Docs')).toBe(`diagram:${ledger.diagramId}`);
    expect(checkMarkdown(SHAPES)).toEqual([
      { line: 8, message: 'link to "Books", which isn\'t on "Payments" (it goes to the diagram)' },
    ]);
    // And on connections
    const arrows = scene.elements.filter((e) => e.type === 'arrow');
    expect(arrows.map((a) => a.link)).toEqual(['https://acme.com/openapi', link, undefined]);
    const again = serializeScene(scene, 'Shop');
    expect(again).toMatch(/- \[rectangle\] "API".*\n {2}- link: "Payments" › "Ledger"\n/);
    expect(again).toContain('"API" -->[HTTPS] "Payments"\n  - link: https://acme.com/openapi\n');
    expect(serializeScene(deserializeScene(again), 'Shop')).toBe(again);
  });

  it('to one of two shapes of the same name are written to their diagram', () => {
    const twice = deserializeScene(SHAPES.replace('- [cylinder]', '- [ellipse] "Ledger"\n$&'));
    const ledger = twice.elements.find((e) => e.type === 'ellipse')!;
    const api = twice.elements.find((e) => e.type === 'rectangle')!;
    api.link = `diagram:${ledger.diagramId}#${ledger.id}`;
    expect(serializeScene(twice, 'Shop')).toMatch(/"API".*\n {2}- link: "Payments"\n/);
  });

  it('that go nowhere are left out, and said so', () => {
    const bad = MAP.replace('https://acme.com/runbook', 'javascript:alert(1)').replace(
      'link: "Payments"',
      'link: "Paymints"',
    );
    const scene = deserializeScene(bad);
    expect(linkOf(scene, 'API')).toBeUndefined();
    expect(linkOf(scene, 'Docs')).toBeUndefined();
    expect(checkMarkdown(MAP)).toEqual([]);
    expect(checkMarkdown(bad).map((p) => p.message)).toEqual([
      'link to javascript:alert(1): not a web address (left out)',
      'link to "Paymints", which no diagram is called',
    ]);
  });
});
