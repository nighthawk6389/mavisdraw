// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  LinearElement,
  MavisElement,
  PortalElement,
  RectangleElement,
  TableElement,
  TextElement,
} from '@mavisdraw/types';
import {
  anchorSide,
  cellBox,
  cellText,
  shapesInCells,
  TABLE,
  tableLayout,
  writtenCells,
} from '@mavisdraw/math';
import { deserializeScene, serializeScene } from '@mavisdraw/llm';
import { estimateTextWidth, labelBox, layoutReport, layoutScene } from '@mavisdraw/export/layout';
import { patternColors, stencilById } from '@mavisdraw/export/stencils';
// @ts-expect-error: a plain .mjs build script, without types
import { bundleDrawScript, DRAW_SCRIPT } from '../../scripts/build-skill.mjs';
import { checkMarkdown, describeReport } from '../draw/drawCli';

/**
 * The draw-map skill: a map in MavisDraw's Markdown, laid out the way the
 * app lays out an import (and the skill's script does), with the right
 * shapes in the right colours and connectors that don't tangle.
 */

const CHECKOUT = `# Architecture: Checkout

### Elements

- [rectangle] "Shopper" (pattern: person)
- [rectangle] "Storefront" (pattern: web-client)
- [rectangle] "API Gateway" (pattern: gateway)
- [portal] "Orders" → drills into "Orders"
- [rectangle] "Payments"
- [rectangle] "order.placed" (pattern: topic)
- [rectangle] "Notifications"
- [cylinder] "Payments DB"
- [rectangle] "Stripe" (pattern: external-system)

### Connections

- "Shopper" --> "Storefront"
- "Storefront" -->[HTTPS] "API Gateway"
- "API Gateway" -->[REST] "Orders"
- "Orders" -->[publishes] "order.placed"
- "order.placed" --> "Payments"
- "order.placed" --> "Notifications"
- "Payments" -->[SQL] "Payments DB"
- "Payments" -->[charges] "Stripe"

## Orders

### Elements

- [rectangle] "Orders API"
- [queue] "Fulfilment Jobs"
- [rectangle] "Fulfilment Worker"
- [cylinder] "Orders DB"
- [rectangle] "Order Cache" (pattern: cache)

### Connections

- "Orders API" -->[SQL] "Orders DB"
- "Orders API" --> "Order Cache"
- "Orders API" -->[enqueues] "Fulfilment Jobs"
- "Fulfilment Jobs" --> "Fulfilment Worker"
- "Fulfilment Worker" --> "Orders DB"
`;

const SHAPES = new Set(['rectangle', 'ellipse', 'diamond', 'cylinder', 'queue', 'portal']);

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inside = (inner: Box, outer: Box) =>
  inner.x >= outer.x - 0.5 &&
  inner.y >= outer.y - 0.5 &&
  inner.x + inner.width <= outer.x + outer.width + 0.5 &&
  inner.y + inner.height <= outer.y + outer.height + 0.5;

function named(elements: MavisElement[], name: string): MavisElement {
  const label = elements.find((el) => el.type === 'text' && (el as TextElement).text === name) as
    TextElement | undefined;
  const found = label
    ? elements.find((el) => el.id === label.containerId)
    : elements.find((el) => el.type === 'portal' && (el as PortalElement).label === name);
  if (!found) throw new Error(`no shape "${name}"`);
  return found;
}

describe('laying out a map written in Markdown', () => {
  const scene = layoutScene(deserializeScene(CHECKOUT));
  const live = scene.elements.filter((el) => !el.isDeleted);

  it('puts every shape of a level apart from the others', () => {
    for (const d of scene.diagrams) {
      const shapes = live.filter((el) => el.diagramId === d.id && SHAPES.has(el.type));
      expect(shapes.length).toBeGreaterThan(3);
      for (let i = 0; i < shapes.length; i++) {
        for (let j = i + 1; j < shapes.length; j++) {
          expect(overlaps(shapes[i], shapes[j]), `${shapes[i].id} on ${shapes[j].id}`).toBe(false);
        }
      }
    }
  });

  it('draws each pattern at its own size, in its colours', () => {
    const topic = named(live, 'order.placed') as RectangleElement;
    const gateway = named(live, 'API Gateway') as RectangleElement;
    expect(topic.stencil).toBe('topic');
    expect(gateway.stencil).toBe('gateway');
    const colors = patternColors({ stencil: 'topic', type: 'rectangle' })!;
    expect(topic.strokeColor).toBe(colors.strokeColor);
    expect(topic.backgroundColor).toBe(colors.backgroundColor);
    // Not every pattern the same 180×80 box
    expect([topic.width, topic.height]).not.toEqual([gateway.width, gateway.height]);
  });

  it('makes a pattern wide enough for a long name, so no word is broken', () => {
    const names = ['booking.confirmed', 'payments.refund-requested', 'inventory-reservations'];
    const patterns = ['topic', 'event-log', 'dead-letter', 'cache', 'gateway', 'external-system'];
    const listed = patterns.flatMap((p) => names.map((n) => [p, `${p}.${n}`.slice(-24)] as const));
    const { elements } = layoutScene(
      deserializeScene(
        `# Architecture: Names\n\n### Elements\n\n${listed
          .map(([pattern, name], i) => `- [rectangle] "${i}${name}" (pattern: ${pattern})`)
          .join('\n')}\n`,
      ),
    );
    listed.forEach(([pattern, name], i) => {
      const shape = named(elements, `${i}${name}`);
      const needed = estimateTextWidth(`${i}${name}`, 16);
      const room = labelBox(shape, `${i}${name}`).width;
      expect(room, `${pattern} “${i}${name}”`).toBeGreaterThan(needed - 0.5);
    });
    // A short one keeps its pattern's own size
    expect(named(live, 'order.placed').width).toBe(stencilById('topic')!.size.width);
  });

  it('gives text the room it takes, with no box round it, and lays it out with the rest', () => {
    const { elements } = layoutScene(
      deserializeScene(
        '### Elements\n\n- [rectangle] "API"\n- [text] "Everyone"\n' +
          `- [text] "${'So many words that they take several lines '.repeat(3)}"\n\n` +
          '### Connections\n\n- "Everyone" --> "API"\n',
      ),
      { direction: 'LR' },
    );
    const free = elements.filter((el) => el.type === 'text' && !el.containerId);
    const [short, long] = free as TextElement[];
    expect([short.width < 100, short.height, short.autoResize]).toEqual([true, 20, undefined]);
    expect([long.width, long.height > 50, long.autoResize]).toEqual([320, true, false]);
    const api = elements.find((el) => el.type === 'rectangle')!;
    expect(short.x + short.width).toBeLessThan(api.x);
    const apart = [short, long, api].flatMap((a, i, all) => all.slice(i + 1).map((b) => [a, b]));
    for (const [a, b] of apart) {
      const over = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height; // prettier-ignore
      expect(over).toBe(false);
    }
  });

  it('keeps each label inside its shape', () => {
    for (const label of live.filter((el) => el.type === 'text') as TextElement[]) {
      const shape = live.find((el) => el.id === label.containerId);
      if (!shape || !SHAPES.has(shape.type)) continue;
      expect(inside(label, shape), `"${label.text}" outside its shape`).toBe(true);
      expect(inside(label, labelBox(shape)), `"${label.text}" outside its label room`).toBe(true);
    }
  });

  it('keeps shapes in the cells they are in, with room for them, and the rest around the table', () => {
    const { elements } = layoutScene(
      deserializeScene(`# Architecture: Sprint

### Elements

- [table] "Board"
  | Team | To do | Doing |
  | --- | --- | --- |
  | Payments |  | This week |
  | Search |  |  |
  - in "Payments", "Doing": "Refunds", "Ledger"
  - in "Search", "To do": "Index"
- [rectangle] "Refunds" (pattern: sticky-note)
- [rectangle] "Index"
- [cylinder] "Ledger"
- [rectangle] "Gateway"

### Connections

- "Gateway" --> "Refunds"
- "Refunds" --> "Index"
`),
    );
    const table = elements.find((el) => el.type === 'table') as TableElement;
    const { rows, columns } = tableLayout(table);
    const named = (name: string) => {
      const label = elements.find((el) => el.type === 'text' && el.text === name) as TextElement;
      return elements.find((el) => el.id === label.containerId)!;
    };
    const held = shapesInCells(table, elements);
    const inCell = (r: number, c: number) =>
      held
        .filter(({ cell }) => cell.row === rows[r].id && cell.column === columns[c].id)
        .map(({ elements: [el] }) => el);
    const [refunds, ledger] = [named('Refunds'), named('Ledger')];
    expect(inCell(1, 2)).toEqual([refunds, ledger]);
    expect(inCell(2, 1)).toEqual([named('Index')]);
    expect(held).toHaveLength(3);
    // One beneath the other, under what the cell says, inside its lines
    const cell = cellBox(table, { row: rows[1].id, column: columns[2].id })!;
    const words = cellText(table, { row: rows[1].id, column: columns[2].id })!;
    expect(words.verticalAlign).toBe('top');
    expect(refunds.y).toBeGreaterThanOrEqual(table.y + cell.y + TABLE.padY + words.fontSize);
    expect(ledger.y).toBeGreaterThanOrEqual(refunds.y + refunds.height);
    expect(ledger.y + ledger.height).toBeLessThanOrEqual(table.y + cell.y + cell.height);
    expect(refunds.x + refunds.width).toBeLessThanOrEqual(table.x + cell.x + cell.width);
    const gateway = named('Gateway');
    expect(
      gateway.x + gateway.width <= table.x ||
        gateway.y + gateway.height <= table.y ||
        gateway.x >= table.x + table.width ||
        gateway.y >= table.y + table.height,
    ).toBe(true);
  });

  it('makes a table as large as its words need, clear of the rest', () => {
    const long = 'Takes the order, charges the card and tells the warehouse what to send';
    const { elements } = layoutScene(
      deserializeScene(
        `# Architecture: X\n\n- [rectangle] "API"\n- [table] "Job · What it does"\n  | Job | What it does |\n  |---|---|\n  | a | ${long} |\n\n- "API" --> "Job · What it does"\n`,
      ),
    );
    const table = elements.find((el) => el.type === 'table') as TableElement;
    const { rows, columns, width, height } = tableLayout(table);
    expect(columns.map((c) => c.size)).toEqual([80, 320]);
    expect(rows[0].size).toBe(TABLE.row);
    expect(rows[1].size).toBeGreaterThan(TABLE.row);
    expect(table).toMatchObject({ width, height });
    // Its words are placed by the size it has now
    expect(writtenCells(table).map(({ text }) => text.width)).toEqual([60, 300, 60, 300]);
    expect(overlaps(table, named(elements, 'API'))).toBe(false);
    const arrow = elements.find((el) => el.type === 'arrow') as LinearElement;
    const [dx, dy] = arrow.points[arrow.points.length - 1];
    const end = { x: arrow.x + dx, y: arrow.y + dy, width: 0, height: 0 } as MavisElement;
    expect(overlaps(end, { ...table, x: table.x - 6, width: width + 12 } as MavisElement)).toBe(
      true,
    );
  });

  it('runs connectors between rows down one side: of tables above each other, or of one', () => {
    const DATA = `# Architecture: Data

### Elements

- [table] "orders · type"
  | orders | type |
  | --- | --- |
  | id | uuid |
  | customer_id | uuid |
  | parent_id | uuid |
- [table] "customers · type"
  | customers | type |
  | --- | --- |
  | id | uuid |

### Connections

- "orders · type" › "parent_id" --> "orders · type" › "id"
- "orders · type" › "customer_id" --> "customers · type" › "id"
`;
    const read = deserializeScene(DATA);
    expect(serializeScene(read)).toContain('› "parent_id" --> "orders · type" › "id"');
    expect(serializeScene(read)).toContain('"orders · type" → connected to "customers · type"\n');
    for (const direction of ['LR', 'TB'] as const) {
      const { elements } = layoutScene(deserializeScene(DATA), { direction });
      const [orders, customers] = elements.filter((el) => el.type === 'table');
      const [own, across] = elements.filter((el) => el.type === 'arrow') as LinearElement[];
      const side = (b: LinearElement['startBinding']) => anchorSide(b!.anchor!);
      // Itself: out and back on the side the other one doesn't use
      expect(side(own.startBinding)).toBe('left');
      expect(side(own.endBinding)).toBe('left');
      expect(own.x + Math.min(...own.points.map((p) => p[0]))).toBeLessThan(orders.x - 10);
      const [from, to] = [side(across.startBinding), side(across.endBinding)];
      if (direction === 'LR') expect([from, to]).toEqual(['right', 'left']);
      else {
        expect(from).toBe(to);
        const xs = across.points.map((p) => across.x + p[0]);
        const right = Math.min(orders.x + orders.width, customers.x + customers.width);
        const left = Math.max(orders.x, customers.x);
        expect(from === 'right' ? Math.min(...xs) >= right : Math.max(...xs) <= left).toBe(true);
      }
    }
  });

  it('ends each connector at its shapes, with nothing crossing', () => {
    const arrows = live.filter((el) => el.type === 'arrow') as LinearElement[];
    expect(arrows).toHaveLength(13);
    for (const a of arrows) {
      const from = live.find((el) => el.id === a.startBinding?.elementId)!;
      const to = live.find((el) => el.id === a.endBinding?.elementId)!;
      const [sx, sy] = a.points[0];
      const [ex, ey] = a.points[a.points.length - 1];
      const near = (x: number, y: number, b: Box) =>
        x >= b.x - 12 && x <= b.x + b.width + 12 && y >= b.y - 12 && y <= b.y + b.height + 12;
      expect(near(a.x + sx, a.y + sy, from)).toBe(true);
      expect(near(a.x + ex, a.y + ey, to)).toBe(true);
    }
    const report = layoutReport(scene);
    expect(report.map((l) => [l.title, l.shapes, l.crossings.length])).toEqual([
      ['Checkout', 9, 0],
      ['Orders', 5, 0],
    ]);
  });

  it('draws connectors at right angles, spread along a side they share', () => {
    const arrows = live.filter((el) => el.type === 'arrow') as LinearElement[];
    for (const a of arrows) {
      expect(a.routingMode).toBe('elbow');
      // Every leg horizontal or vertical
      for (let k = 1; k < a.points.length; k++) {
        const [x0, y0] = a.points[k - 1];
        const [x1, y1] = a.points[k];
        expect(Math.abs(x1 - x0) < 0.5 || Math.abs(y1 - y0) < 0.5).toBe(true);
      }
    }
    // The topic's two subscribers leave it from different points, pinned there
    const topic = named(live, 'order.placed');
    const out = arrows.filter((a) => a.startBinding?.elementId === topic.id);
    expect(out).toHaveLength(2);
    const starts = out.map((a) => `${a.x},${a.y}`);
    expect(new Set(starts).size).toBe(2);
    expect(out.every((a) => !!a.startBinding?.anchor)).toBe(true);
  });

  it('lays a level out left to right when that crosses no more than top to bottom', () => {
    // The checkout crosses nothing either way: across, as a system's data moves
    const shopper = named(live, 'Shopper');
    const storefront = named(live, 'Storefront');
    expect(storefront.x).toBeGreaterThan(shopper.x + shopper.width);
  });

  it('picks the direction that crosses least, unless told', () => {
    // A level where top to bottom tangles: auto does at least as well as either
    const crossings = (direction: 'auto' | 'TB' | 'LR') =>
      layoutReport(layoutScene(deserializeScene(CHECKOUT), { direction }))[0].crossings.length;
    expect(crossings('auto')).toBeLessThanOrEqual(Math.min(crossings('TB'), crossings('LR')));
    const tb = layoutScene(deserializeScene(CHECKOUT), { direction: 'TB' });
    const top = named(tb.elements, 'Shopper');
    const bottom = named(tb.elements, 'Payments DB');
    expect(top.y).toBeLessThan(bottom.y);
  });

  it('reports hubs and shapes nothing connects to', () => {
    const md = `# Architecture: Hub

### Elements

- [rectangle] "Core"
${['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((n) => `- [rectangle] "${n}"`).join('\n')}
- [rectangle] "Loner"

### Connections

${['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((n) => `- "Core" --> "${n}"`).join('\n')}
`;
    const [level] = layoutReport(layoutScene(deserializeScene(md)));
    expect(level.busiest[0]).toEqual({ name: 'Core', connectors: 7 });
    expect(level.unconnected).toEqual(['Loner']);
    const text = describeReport([level], []);
    expect(text).toContain('hub: "Core" has 7 connectors');
    expect(text).toContain('unconnected: "Loner"');
  });
});

describe('checking a map’s Markdown', () => {
  it('finds nothing wrong with a good map', () => {
    expect(checkMarkdown(CHECKOUT)).toEqual([]);
  });

  it('flags what would come out wrong or be dropped', () => {
    const md = `# Architecture: Broken

### Elements

- [rectangle] "Bus" (pattern: kafka)
- [cylinder] "Cache" (pattern: cache)
- [hexagon] "Odd"
- [rectangle] "Twice"
- [rectangle] "Twice"
- [portal] "Billing" → drills into "Billing"

### Connections

- "Twice" --> "Nowhere"
`;
    const messages = checkMarkdown(md).map((p) => `${p.line}: ${p.message}`);
    expect(messages).toEqual([
      expect.stringMatching(/^5: "Bus": unknown pattern "kafka".*topic/),
      '6: "Cache": a pattern only applies to [rectangle]',
      '7: "Odd": unknown type [hexagon] (drawn as a box)',
      expect.stringMatching(/^9: "Twice" is defined twice on this level \(also line 8\)/),
      '10: drills into "Billing", but no "## Billing" section follows',
      '14: connection to "Nowhere", which isn\'t defined (dropped)',
    ]);
  });
});

describe('the draw-map skill’s script', () => {
  it('is up to date with its sources (pnpm --filter @mavisdraw/compat run build:skill)', async () => {
    const built: string = await bundleDrawScript();
    expect(readFileSync(DRAW_SCRIPT, 'utf8') === built).toBe(true);
  }, 30_000);

  describe('on a map', () => {
    let dir: string;
    beforeAll(() => {
      dir = mkdtempSync(join(tmpdir(), 'mavisdraw-draw-'));
      writeFileSync(join(dir, 'checkout.md'), CHECKOUT);
    });
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    it('writes a .mavisdraw file beside it and reports each level', () => {
      const out = execFileSync(process.execPath, [DRAW_SCRIPT, 'checkout.md'], {
        cwd: dir,
        stdio: ['ignore', 'pipe', 'pipe'],
      }).toString();
      expect(out).toContain('wrote checkout.mavisdraw');
      expect(out).toContain('level "Checkout": 9 shapes, 8 connectors, 0 crossings');
      expect(out).toContain('level "Orders": 5 shapes, 5 connectors, 0 crossings');
      const file = JSON.parse(readFileSync(join(dir, 'checkout.mavisdraw'), 'utf8'));
      expect(file).toMatchObject({ type: 'mavisdraw', version: 1 });
      expect(file.scene.diagrams).toHaveLength(2);
      // What the app's import does with the same Markdown
      const direct = layoutScene(deserializeScene(CHECKOUT));
      const positions = (els: MavisElement[]) =>
        els.filter((el) => el.type !== 'text').map((el) => [Math.round(el.x), Math.round(el.y)]);
      expect(positions(file.scene.elements)).toEqual(positions(direct.elements));
    });

    it('takes --out and --direction, and refuses a direction it doesn’t know', () => {
      execFileSync(
        process.execPath,
        [DRAW_SCRIPT, 'checkout.md', '--out', 'lr.mavisdraw', '--direction', 'LR'],
        { cwd: dir, stdio: 'ignore' },
      );
      const file = JSON.parse(readFileSync(join(dir, 'lr.mavisdraw'), 'utf8'));
      const shopper = named(file.scene.elements, 'Shopper');
      const storefront = named(file.scene.elements, 'Storefront');
      expect(shopper.x).toBeLessThan(storefront.x);
      expect(() =>
        execFileSync(process.execPath, [DRAW_SCRIPT, 'checkout.md', '--direction', 'up'], {
          cwd: dir,
          stdio: 'ignore',
        }),
      ).toThrow();
    });
  });
});
