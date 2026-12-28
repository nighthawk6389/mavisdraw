import { describe, it, expect } from 'vitest';
import type { LinearElement, PortalElement, TextElement } from '@mavisdraw/types';
import { checkMarkdown, deserializeScene, serializeScene } from '../index';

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

describe('names with formats', () => {
  it('are the same name in formats or not', () => {
    const map = MAP.replace('"API" (pattern', '"**API**<br>(v2)" (pattern').replace(
      '- "API" --> "Orders"',
      '- "API (v2)" -->[see [docs](https://acme.com)] "*Orders*"',
    );
    expect(checkMarkdown(map)).toEqual([]);
    expect(checkMarkdown(map.replace('- "API (v2)"', '- "API"')).map((p) => p.message)).toEqual([
      'connection to "API", which isn\'t defined (dropped)',
    ]);
  });

  it('say what’s left out: links to nowhere, and text where there’s no room', () => {
    const map = MAP.replace('"API"', '"[API](runbook.md)"').replace(
      '→ drills into "Orders"',
      '$&\n  - text: • takes [orders](javascript:alert)',
    );
    expect(checkMarkdown(map)).toEqual([
      { line: 5, message: expect.stringContaining('"API" links to runbook.md: not a web address') },
      { line: 7, message: expect.stringContaining('"orders" links to javascript:alert') },
      {
        line: 7,
        message: '"Orders" is a system, which has no room for text under its name (left out)',
      },
    ]);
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

  // Stripe and API are on both levels; two systems each have a "Workers" inside
  const TWICE = `# Architecture: Shop

### Elements

- [rectangle] "API"
- [rectangle] "Stripe"
- [portal] "Orders" → drills into "Orders"
- [portal] "Billing" → drills into "Billing"

### Connections

- "API" -->[charges] "Stripe"

## Orders

### Elements

- [rectangle] "API"
- [rectangle] "Stripe"
- [portal] "Workers" → drills into "Workers"

### Connections

- "API" --> "Stripe"

### Workers

#### Elements

- [rectangle] "Packer"

## Billing

### Elements

- [portal] "Workers" → drills into "Workers"

### Workers

#### Elements

- [rectangle] "Invoicer"
`;

  it('joins the shapes on a connection’s own level when a name is on several', () => {
    const scene = deserializeScene(TWICE);
    const on = new Map(scene.elements.map((el) => [el.id, el.diagramId]));
    const arrows = scene.elements.filter((el): el is LinearElement => el.type === 'arrow');
    expect(arrows).toHaveLength(2);
    expect(new Set(arrows.map((a) => a.diagramId)).size).toBe(2);
    for (const a of arrows) {
      expect(on.get(a.startBinding!.elementId)).toBe(a.diagramId);
      expect(on.get(a.endBinding!.elementId)).toBe(a.diagramId);
    }
    expect(checkMarkdown(TWICE)).toEqual([]);
  });

  it('keeps levels of the same title apart, each in its own system', () => {
    const scene = deserializeScene(TWICE);
    const inside = scene.diagrams
      .filter((d) => d.title === 'Workers')
      .map((d) => ({
        system: scene.diagrams.find((p) => p.id === d.parentDiagramId)!.title,
        opensFrom: scene.elements.find((el) => el.id === d.parentPortalId)!.diagramId,
        parent: d.parentDiagramId,
        shapes: scene.elements
          .filter((el) => el.diagramId === d.id && el.type === 'text')
          .map((el) => (el as TextElement).text),
      }));
    expect(inside.map((d) => [d.system, d.shapes])).toEqual([
      ['Orders', ['Packer']],
      ['Billing', ['Invoicer']],
    ]);
    for (const d of inside) expect(d.opensFrom).toBe(d.parent);
    // And back to the same text
    expect(serializeScene(scene).match(/#+ Workers/g)).toHaveLength(2);
  });

  it('drops a connection between levels, and the check says so', () => {
    const across = TWICE.replace('- "API" --> "Stripe"', '- "API" --> "Invoicer"');
    const scene = deserializeScene(across);
    expect(scene.elements.filter((el) => el.type === 'arrow')).toHaveLength(1);
    expect(checkMarkdown(across).map((p) => p.message)).toEqual([
      expect.stringContaining('connection to "Invoicer", which is on another level (dropped)'),
    ]);
  });
});

describe('a table that would lose some of what it says', () => {
  const messages = (rows: string) =>
    checkMarkdown(`### Elements\n\n- [table] "Team"\n${rows}`).map((p) => p.message);

  it('is said: cells past its titles, and more than a table holds', () => {
    expect(messages('  | Team |\n  | --- |\n  | Core |')).toEqual([]);
    expect(messages('  | Team |\n  | --- |\n  | Core | Ada |')).toEqual([
      expect.stringContaining('"Team": its row "Core" has more cells than its 1 title'),
    ]);
    expect(messages(`  | Team |\n  | --- |${'\n  | Core |'.repeat(2100)}`)).toEqual([
      expect.stringContaining("it's too big (2101 rows, 1 columns)"),
    ]);
  });
});

describe('a map that starts otherwise', () => {
  const top = (markdown: string) => {
    const { diagrams, elements, rootDiagramId } = deserializeScene(markdown);
    const root = diagrams.find((d) => d.id === rootDiagramId)!;
    const shapes = elements.filter((el) => el.type !== 'text' && el.diagramId === root.id);
    return { title: root.title, shapes: shapes.length, levels: diagrams.length };
  };
  const INSIDE = `### Elements

- [rectangle] "API"
- [portal] "Jobs" → drills into "Jobs"

### Connections

- "API" --> "Jobs"

## Jobs

### Elements

- [queue] "Emails"
`;

  it('is named by its first heading, whatever that says; its shapes are on the top level', () => {
    for (const [start, title] of [
      ['# Architecture: Shop', 'Shop'],
      ['# Shop', 'Shop'],
      ['Here it is:\n\n## Shop', 'Shop'],
      ['', 'Untitled'],
    ]) {
      const markdown = `${start}\n\n${INSIDE}`;
      // (Its connector is a third thing there)
      expect(top(markdown), start).toEqual({ title, shapes: 3, levels: 2 });
      expect(checkMarkdown(markdown), start).toEqual([]);
    }
  });
});
