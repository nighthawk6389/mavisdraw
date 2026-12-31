import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';
import { choose } from './helpers/select';

/** Mermaid flowcharts: pasted as people (and other tools) write them now, and exported. */

type El = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  containerId: string | null;
  runs?: Array<{ text: string; bold?: boolean }>;
  stencil?: string;
  icon?: string;
  backgroundColor: string;
  strokeColor: string;
  endArrowhead: string;
};
type Hooks = { getActiveElements: () => El[] };

const all = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __MAVISDRAW__: Hooks }).__MAVISDRAW__.getActiveElements(),
  );

/** Every shape there is with a label, by it. */
async function labelled(page: Page) {
  const els = await all(page);
  return new Map(
    els
      .filter((el) => el.type === 'text' && el.containerId)
      .map((label) => [
        label.text,
        { label, shape: els.find((el) => el.id === label.containerId)! },
      ]),
  );
}

const FLOWCHART = `%%{init: {
  "theme": "neutral"
}}%%
flowchart LR
  start@{ shape: start } --> web["fa:fa-globe <b>Web</b> app"]
  web -->|"\`calls **REST**\`"| api("API")
  api--reads-->db@{ shape: cyl, label: "Orders DB" }
  api --o docs@{ shape: docs, label: "Reports" }
  classDef hot fill:#ffd8a8,stroke:#e8590c
  class api hot
`;

const FRAMED = `flowchart LR
  subgraph shop ["Shop"]
    web["Web"] --> cart["Cart"]
  end
  idea["Ask finance first"]:::sticky-note
  class shop frame
  style shop fill:none,stroke:#868e96
`;

async function paste(page: Page, text: string) {
  const box = (await page.locator('canvas').last().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate((t) => {
    const data = new DataTransfer();
    data.setData('text/plain', t);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, text);
}

/** What Export → Mermaid writes. */
async function exported(page: Page, before?: () => Promise<void>): Promise<string> {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Shift+E');
  await choose(page.getByTestId('export-format'), 'Mermaid (.mmd)');
  await before?.();
  const downloading = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Export' })
    .getByRole('button', { name: 'Export', exact: true })
    .click();
  return readFile((await (await downloading).path())!, 'utf8');
}

test.describe('Mermaid flowcharts', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('one pasted keeps its shapes, colours, formats and line ends, and exports with them', async ({
    page,
  }) => {
    await paste(page, FLOWCHART);
    await expect(page.getByTestId('toast')).toContainText('Imported 5 shapes from Mermaid');

    const drawn = await labelled(page);
    expect(drawn.get('Web app')).toMatchObject({
      shape: { type: 'rectangle', icon: 'globe' },
      label: { runs: [{ text: 'Web', bold: true }, { text: ' app' }] },
    });
    expect(drawn.get('API')!.shape).toMatchObject({
      backgroundColor: '#ffd8a8',
      strokeColor: '#e8590c',
    });
    expect(drawn.get('Orders DB')!.shape.type).toBe('cylinder');
    expect(drawn.get('Reports')!.shape.stencil).toBe('documents');
    expect(drawn.get('calls REST')!.shape.type).toBe('arrow');
    expect(drawn.get('reads')!.shape.endArrowhead).toBe('arrow');
    expect((await all(page)).some((el) => el.endArrowhead === 'dot')).toBe(true);

    const text = await exported(page);
    expect(text).toContain('web_app["<b>Web</b> app"]');
    expect(text).toContain('web_app -->|"calls <b>REST</b>"| api');
    expect(text).toMatch(/api --o reports\b/);
    expect(text).toContain('style api fill:#ffd8a8,stroke:#e8590c,color:#1e1e1e');
  });

  test('frames and sticky notes go out and come in as what they are', async ({ page }) => {
    await paste(page, FRAMED);
    await expect(page.getByTestId('toast')).toContainText('from Mermaid');
    const drawn = await labelled(page);
    const frame = (await all(page)).find((el) => el.type === 'frame')!;
    for (const name of ['Web', 'Cart']) {
      const { x, y, width, height } = drawn.get(name)!.shape;
      expect(x).toBeGreaterThan(frame.x);
      expect(y).toBeGreaterThan(frame.y);
      expect(x + width).toBeLessThan(frame.x + frame.width);
      expect(y + height).toBeLessThan(frame.y + frame.height);
    }
    expect(drawn.get('Ask finance first')!.shape.stencil).toBe('sticky-note');

    // A pen drawing has no place in it, and the dialog says so
    await page.keyboard.press('p');
    const box = (await page.locator('canvas').last().boundingBox())!;
    await page.mouse.move(box.x + 90, box.y + box.height - 160);
    await page.mouse.down();
    await page.mouse.move(box.x + 160, box.y + box.height - 130, { steps: 6 });
    await page.mouse.move(box.x + 220, box.y + box.height - 170, { steps: 6 });
    await page.mouse.up();
    await page.keyboard.press('v');

    const text = await exported(page, async () => {
      await expect(page.getByTestId('export-left-out')).toHaveText(
        'Mermaid has no place for 1 pen drawing: it won’t be in the file.',
      );
    });
    expect(text).toMatch(/subgraph shop \["Shop"\]\n {4}web\["Web"\]\n {4}cart\["Cart"\]\n {2}end/);
    expect(text).toContain('["Ask finance first"]:::sticky-note');
    expect(text).toContain('class shop frame');
  });
});
