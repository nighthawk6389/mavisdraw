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

test.describe('Mermaid flowcharts', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('one pasted keeps its shapes, colours, formats and line ends, and exports with them', async ({
    page,
  }) => {
    const box = (await page.locator('canvas').last().boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.evaluate((t) => {
      const data = new DataTransfer();
      data.setData('text/plain', t);
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
    }, FLOWCHART);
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

    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+Shift+E');
    await choose(page.getByTestId('export-format'), 'Mermaid (.mmd)');
    const downloading = page.waitForEvent('download');
    await page
      .getByRole('dialog', { name: 'Export' })
      .getByRole('button', { name: 'Export', exact: true })
      .click();
    const text = await readFile((await (await downloading).path())!, 'utf8');
    expect(text).toContain('web_app["<b>Web</b> app"]');
    expect(text).toContain('web_app -->|"calls <b>REST</b>"| api');
    expect(text).toMatch(/api --o reports\b/);
    expect(text).toContain('style api fill:#ffd8a8,stroke:#e8590c,color:#1e1e1e');
  });
});
