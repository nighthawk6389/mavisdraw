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
