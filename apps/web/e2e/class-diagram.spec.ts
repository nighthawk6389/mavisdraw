import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';
import { canvasBox, hook, onPage, viewIsStill } from './helpers/canvas';
import { choose } from './helpers/select';

/** Classes: from Mermaid's `classDiagram` and back to one, and drawn by hand. */

type Track = { at: number; size: number };
type El = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  containerId?: string | null;
  rows: Record<string, Track>;
  cells: Record<string, { text: string }>;
  points: [number, number][];
  startBinding: { elementId: string };
  endBinding: { elementId: string };
  startArrowhead: string;
  endArrowhead: string;
};

const all = (page: Page) => hook<El[], El>(page, (h) => h.getActiveElements());
const words = (t: El) =>
  Object.entries(t.rows)
    .sort(([, a], [, b]) => a.at - b.at)
    .map(([row]) => Object.entries(t.cells).find(([key]) => key.startsWith(`${row}:`))?.[1].text);
const classes = async (page: Page) =>
  new Map((await all(page)).filter((el) => el.type === 'table').map((t) => [words(t)[0], t]));

async function pasteText(page: Page, text: string) {
  const box = await canvasBox(page);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate((t) => {
    const data = new DataTransfer();
    data.setData('text/plain', t);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, text);
}

const SHAPES = `classDiagram
  class Shape {
    <<abstract>>
    +String name
    +area()* float
  }
  class Circle {
    +float radius
  }
  Shape <|-- Circle
  Serializable ()-- Shape
`;

test.describe('Class diagrams', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('one pasted is a table for each class, joined, and exports as one', async ({ page }) => {
    await pasteText(page, SHAPES);
    await expect(page.getByTestId('toast')).toContainText('Imported 3 classes from Mermaid');
    await viewIsStill(page);
    const found = await classes(page);
    const shape = found.get('«abstract»\nShape')!;
    const circle = found.get('Circle')!;
    expect(words(shape)).toEqual(['«abstract»\nShape', '+String name', '+area() : float']);

    // What Circle is a kind of, and what Shape can be used as
    const lines = async () => (await all(page)).filter((el) => el.type === 'arrow');
    const kindOf = (await lines()).find((l) =>
      [l.startBinding.elementId, l.endBinding.elementId].includes(circle.id),
    )!;
    const atShape = kindOf.startBinding.elementId === shape.id ? 'startArrowhead' : 'endArrowhead';
    expect(kindOf[atShape]).toBe('triangle-outline');
    const offers = (await all(page)).find((el) => el.text === 'Serializable')!;
    expect(offers.containerId ?? null).toBeNull();

    // The words of an interface keep hold of their line when moved
    await page.keyboard.press('Escape');
    const from = await onPage(page, offers.x + offers.width / 2, offers.y + offers.height / 2);
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(from[0] - 60, from[1] - 40, { steps: 6 });
    await page.mouse.up();
    const moved = (await all(page)).find((el) => el.id === offers.id)!;
    expect(moved.x).toBeLessThan(offers.x - 20);
    const line = (await lines()).find((l) =>
      [l.startBinding.elementId, l.endBinding.elementId].includes(offers.id),
    )!;
    const [dx, dy] = line.points[line.startBinding.elementId === offers.id ? 0 : line.points.length - 1]; // prettier-ignore
    const [x, y] = [line.x + dx, line.y + dy];
    const off = Math.max(moved.x - x, x - moved.x - moved.width, moved.y - y, y - moved.y - moved.height); // prettier-ignore
    expect(off).toBeGreaterThan(0);
    expect(off).toBeLessThan(14);

    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+Shift+E');
    await choose(page.getByTestId('export-format'), 'Mermaid (.mmd)');
    const downloading = page.waitForEvent('download');
    await page
      .getByRole('dialog', { name: 'Export' })
      .getByRole('button', { name: 'Export', exact: true })
      .click();
    const text = await readFile((await (await downloading).path())!, 'utf8');
    expect(text).toMatch(/^classDiagram\n/);
    expect(text).toContain('Shape <|-- Circle');
    expect(text).toContain('Serializable ()-- Shape');
    expect(text).toContain('+area()* float');
  });

  test('a README’s diagrams come in beside each other, under their headings', async ({ page }) => {
    // Left zoomed far out: what's pasted is brought near enough to read
    const box = await canvasBox(page);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 500);
    await viewIsStill(page);
    expect((await hook(page, (h) => h.getViewport())).zoom).toBeLessThan(0.5);
    await pasteText(
      page,
      '# Shop\n\nHow it works.\n\n## Orders\n\n```mermaid\nflowchart LR\n  web[Web] --> api[API]\n```\n\n' +
        `## Shapes\n\nWords.\n\n\`\`\`mermaid\n${SHAPES}\`\`\`\n`,
    );
    await expect(page.getByTestId('toast')).toContainText('Imported 2 diagrams from Mermaid');
    await viewIsStill(page);
    expect((await hook(page, (h) => h.getViewport())).zoom).toBeGreaterThan(0.6);
    const els = await all(page);
    const [orders, shapes] = ['Orders', 'Shapes'].map((name) => els.find((e) => e.text === name)!);
    expect(orders.y).toBeLessThan(els.find((e) => e.type === 'rectangle')!.y);
    expect(shapes.y).toBeLessThan((await classes(page)).get('Circle')!.y);

    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await all(page)).length).toBe(0);
  });

  test('a class from the library or the command palette is ready to fill in', async ({ page }) => {
    await page.getByTestId('library-button').click();
    const panel = page.getByTestId('library-panel');
    await panel.getByRole('searchbox', { name: 'Search the library' }).fill('uml');
    await panel.getByRole('button', { name: 'Add Class' }).click();
    await page.keyboard.press('Escape');
    const made = (await classes(page)).get('ClassName')!;
    await page.mouse.click(...(await onPage(page, made.x + made.width / 2, made.y + 14)));
    await page.keyboard.type('Invoice');
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await classes(page)).has('Invoice')).toBe(true);

    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Command palette' });
    await expect(palette).toBeVisible();
    await page.keyboard.type('class');
    await palette.getByRole('option', { name: /Class Its name/ }).click();
    await expect.poll(async () => (await classes(page)).has('ClassName')).toBe(true);
  });
});
