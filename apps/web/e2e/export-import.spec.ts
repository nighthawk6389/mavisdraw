import { test, expect, type Page } from '@playwright/test';
import * as fs from 'fs';
import { deflateRawSync } from 'zlib';
import { mockAuthAndOpenEditor } from './helpers/auth';
import { hook, onPage, viewIsStill } from './helpers/canvas';
import { choose } from './helpers/select';
import { fromMore } from './helpers/topBar';
import { pdfBookmarks, pdfLinks } from './helpers/pdf';

function toolButton(page: Page, titlePrefix: string) {
  return page.getByTestId('toolbar').locator(`button[aria-label^="${titlePrefix}"]`);
}

function getCanvasBox(page: Page) {
  return page.locator('canvas').last().boundingBox();
}

/** Draw a rectangle on the canvas so there's at least one element. */
async function drawRectangle(page: Page) {
  await toolButton(page, 'Rectangle').click();
  const box = (await getCanvasBox(page))!;
  await page.mouse.move(box.x + 200, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 400, box.y + 350, { steps: 5 });
  await page.mouse.up();
}

// ─── Export Dialog ──────────────────────────────────────────────

test.describe('Export Dialog', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('opens export dialog with Ctrl+Shift+E and closes with Escape', async ({ page }) => {
    // Export dialog heading should not be visible initially
    await expect(page.locator('h2:has-text("Export")')).not.toBeVisible();

    // Open with keyboard shortcut
    await page.keyboard.press('Control+Shift+E');
    await expect(page.locator('h2:has-text("Export")')).toBeVisible();

    // Close with the X button
    await page.locator('h2:has-text("Export")').locator('..').locator('button').click();
    await expect(page.locator('h2:has-text("Export")')).not.toBeVisible();
  });

  test('opens export dialog by clicking Export button in header', async ({ page }) => {
    await expect(page.locator('h2:has-text("Export")')).not.toBeVisible();

    // Click the Export button in the header bar
    await fromMore(page, /Export/);
    await expect(page.locator('h2:has-text("Export")')).toBeVisible();

    // Close with the X button
    await page.locator('h2:has-text("Export")').locator('..').locator('button').click();
    await expect(page.locator('h2:has-text("Export")')).not.toBeVisible();
  });

  test('shows format selector with all options', async ({ page }) => {
    await page.keyboard.press('Control+Shift+E');
    const select = page.getByTestId('export-format');
    await expect(select).toBeVisible();

    // Check that key format options exist
    await select.click();
    const options = await page
      .getByRole('listbox', { name: 'Format' })
      .getByRole('option')
      .allTextContents();
    expect(options).toContain('MavisDraw (.mavisdraw)');
    expect(options).toContain('SVG Image');
    expect(options).toContain('PNG Image');
  });

  test('starts on PNG with a preview of the diagram, and remembers the last format', async ({
    page,
  }) => {
    await drawRectangle(page);
    await page.keyboard.press('Control+Shift+E');
    const select = page.getByTestId('export-format');
    await expect(select).toHaveText('PNG Image');
    const preview = page.getByTestId('export-preview');
    await expect(preview).toBeVisible();
    expect(await preview.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(
      0,
    );
    // Not a picture: no preview
    await choose(select, 'draw.io (.drawio)');
    await expect(preview).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+Shift+E');
    await expect(page.getByTestId('export-format')).toHaveText('draw.io (.drawio)');
  });

  test('nested diagrams: a page each in the PDF, all in one picture', async ({ page }) => {
    const box = (await getCanvasBox(page))!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.setData(
        'text/plain',
        `flowchart LR
          web[Web App] --> api
          subgraph backend [Checkout Backend]
            api[API Gateway] -->|gRPC| orders[Orders Service]
          end`,
      );
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
    });
    await expect(page.getByTestId('toast')).toContainText('1 nested diagram');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+Shift+E');
    const dialog = page.getByRole('dialog', { name: 'Export' });
    const format = page.getByTestId('export-format');
    const preview = page.getByTestId('export-preview');
    const nested = dialog.getByRole('checkbox', { name: 'Include nested diagrams (1)' });
    const drawing = async () => decodeURIComponent((await preview.getAttribute('src'))!);

    // (The nested system's card names what's in it; how that's connected, only its level does)
    // A PDF has a page for each, and the preview goes through them
    await choose(format, 'PDF Document');
    await expect(nested).toBeChecked();
    const pageName = page.getByTestId('export-preview-page');
    await expect(pageName).toContainText('Page 1 of 2');
    expect(await drawing()).toContain('Web App');
    expect(await drawing()).not.toContain('gRPC');
    await expect(dialog.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    await dialog.getByRole('button', { name: 'Next page' }).click();
    await expect(pageName).toHaveText('Page 2 of 2: Checkout Backend');
    expect(await drawing()).toContain('gRPC');
    // (Each has its name on it)
    expect(await drawing()).toContain('Checkout Backend');
    // In the file, pressing the nested system goes to its page
    const pdfOf = async () => {
      const saving = page.waitForEvent('download');
      await dialog.getByRole('button', { name: 'Export', exact: true }).click();
      const pdf = fs.readFileSync((await (await saving).path())!);
      await page.keyboard.press('Control+Shift+E');
      return pdf;
    };
    const pdf = await pdfOf();
    expect(pdfLinks(pdf)).toEqual(['page']);
    expect(pdfBookmarks(pdf)).toEqual(['Root Diagram', 'Checkout Backend']);
    await nested.uncheck();
    const single = await pdfOf();
    expect([pdfLinks(single), pdfBookmarks(single)]).toEqual([[], []]);
    // (Opened again, it starts from everything)
    await nested.uncheck();
    await expect(pageName).toHaveCount(0);
    expect(await drawing()).toContain('Web App');

    // A picture is what's on screen, or everything when asked
    await choose(format, 'SVG Image');
    await expect(nested).not.toBeChecked();
    expect(await drawing()).not.toContain('gRPC');
    await nested.check();
    await expect.poll(drawing).toContain('gRPC');
    const shown = await drawing();
    const downloading = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Export', exact: true }).click();
    const svg = fs.readFileSync((await (await downloading).path())!, 'utf8');
    expect(shown.endsWith(svg)).toBe(true);

    // The nested level is below the first, not on top of it
    const tops = await page.evaluate((text) => {
      const holder = document.createElement('div');
      holder.innerHTML = text;
      document.body.append(holder);
      const top = (words: string) =>
        [...holder.querySelectorAll('text')]
          .find((t) => t.textContent?.includes(words))!
          .getBoundingClientRect().top;
      const all = ['Web App', 'gRPC'].map(top);
      holder.remove();
      return all;
    }, svg);
    expect(tops[1]).toBeGreaterThan(tops[0] + 60);
  });

  test('a picture larger than a browser can draw says how sharp it’ll be, and is', async ({
    page,
  }) => {
    await page.evaluate(async () => {
      const { useElementsStore } = await import('/src/stores/elementsStore.ts');
      const { useDiagramStore } = await import('/src/stores/diagramStore.ts');
      const store = useElementsStore.getState();
      const here = useDiagramStore.getState().activeDiagramId;
      for (const x of [0, 8000]) {
        store.addElement(store.createElement('rectangle', here, x, 0, 200, 100));
      }
    });
    await page.keyboard.press('Control+Shift+E');
    const dialog = page.getByRole('dialog', { name: 'Export' });
    await choose(page.getByTestId('export-format'), 'PNG Image');
    const hint = page.getByTestId('export-sharpness');
    const scale = dialog.getByRole('combobox', { name: 'Scale' });
    await choose(scale, '1x');
    await expect(hint).toHaveCount(0);
    await choose(scale, '3x');
    await expect(hint).toContainText('it’ll be 1.9x');
    const downloading = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Export', exact: true }).click();
    const png = fs.readFileSync((await (await downloading).path())!);
    expect(png.readUInt32BE(16)).toBeGreaterThan(8248 * 1.9);
    expect(png.readUInt32BE(16)).toBeLessThanOrEqual(16_384);
  });

  test('nested systems and pictures go to Excalidraw, and come back', async ({ page }) => {
    await page.evaluate(async () => {
      const paste = (data: DataTransfer) =>
        document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
      const map = new DataTransfer();
      map.setData(
        'text/plain',
        'flowchart LR\n  web[Web] --> pay\n  subgraph pay [Payments]\n    api[API]\n  end',
      );
      paste(map);
      // …and a picture, larger than is kept
      const canvas = Object.assign(document.createElement('canvas'), { width: 1800, height: 900 });
      canvas.getContext('2d')!.fillRect(0, 0, 900, 900);
      const blob = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!)));
      const picture = new DataTransfer();
      picture.items.add(new File([blob], 'chart.png', { type: 'image/png' }));
      paste(picture);
    });
    type Drawn = {
      id: string;
      type: string;
      text?: string;
      imageUrl?: string;
      endBinding?: { elementId: string };
    };
    const drawn = () =>
      page.evaluate(() =>
        (
          window as unknown as { __MAVISDRAW__: { getActiveElements: () => Drawn[] } }
        ).__MAVISDRAW__.getActiveElements(),
      );
    await expect
      .poll(async () => (await drawn()).map((el) => el.type).sort())
      .toEqual(['arrow', 'image', 'portal', 'rectangle', 'text']);

    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+Shift+E');
    await choose(page.getByTestId('export-format'), 'Excalidraw (.excalidraw)');
    const nested = page.getByRole('checkbox', { name: /Include nested/ });
    await nested.uncheck();
    const saving = page.waitForEvent('download');
    await page
      .getByRole('dialog', { name: 'Export' })
      .getByRole('button', { name: 'Export', exact: true })
      .click();
    const file = fs.readFileSync((await (await saving).path())!, 'utf8');

    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await drawn()).length).toBe(0);
    await page.evaluate((text) => {
      const data = new DataTransfer();
      data.setData('text/plain', text);
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
    }, file);
    await expect.poll(async () => (await drawn()).length).toBeGreaterThan(5);
    const back = await drawn();
    const name = back.find((el) => el.text?.startsWith('Payments'));
    expect(name?.text).toBe('Payments\n\n· API');
    const box = back.find(
      (el) => el.id === back.find((e) => e.type === 'arrow')?.endBinding?.elementId,
    );
    expect(box?.type).toBe('rectangle');
    expect(back.find((el) => el.type === 'image')?.imageUrl).toMatch(/^data:image\/png;base64,/);
  });

  test('without nested diagrams there’s nothing to include', async ({ page }) => {
    await drawRectangle(page);
    await page.keyboard.press('Control+Shift+E');
    await expect(page.getByTestId('export-preview')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /Include nested/ })).toHaveCount(0);
  });

  test('exports .mavisdraw file', async ({ page }) => {
    // Create a shape first
    await drawRectangle(page);

    // Open export dialog
    await page.keyboard.press('Control+Shift+E');
    await expect(page.locator('h2:has-text("Export")')).toBeVisible();

    // Pick the MavisDraw format (the dialog starts on PNG)
    const select = page.getByTestId('export-format');
    await choose(select, 'MavisDraw (.mavisdraw)');

    // Trigger download
    const downloadPromise = page.waitForEvent('download');
    await page
      .getByRole('dialog', { name: 'Export' })
      .getByRole('button', { name: 'Export', exact: true })
      .click();
    const download = await downloadPromise;

    // Verify downloaded file
    expect(download.suggestedFilename()).toMatch(/\.mavisdraw$/);

    // Read and validate file content
    const filePath = test.info().outputPath(download.suggestedFilename());
    await download.saveAs(filePath);
    const content = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(content);
    expect(parsed.type).toBe('mavisdraw');
    expect(parsed.version).toBe(1);
    expect(parsed.scene.elements.length).toBeGreaterThan(0);
  });

  test('exports SVG file', async ({ page }) => {
    await drawRectangle(page);

    await page.keyboard.press('Control+Shift+E');
    const select = page.getByTestId('export-format');
    await choose(select, 'SVG Image');

    const downloadPromise = page.waitForEvent('download');
    await page
      .getByRole('dialog', { name: 'Export' })
      .getByRole('button', { name: 'Export', exact: true })
      .click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/\.svg$/);

    const filePath = test.info().outputPath(download.suggestedFilename());
    await download.saveAs(filePath);
    const content = fs.readFileSync(filePath, 'utf-8');
    expect(content).toContain('<svg');
    expect(content).toContain('</svg>');
  });
});

// ─── Import ─────────────────────────────────────────────────────

test.describe('Import', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('hidden file input exists for import', async ({ page }) => {
    // The ImportHandler renders a hidden file input for programmatic opening
    const input = page.locator('#import-file-input');
    await expect(input).toBeAttached();
    expect(await input.getAttribute('type')).toBe('file');
    expect(await input.getAttribute('accept')).toContain('.mavisdraw');
  });

  test('imports a draw.io file saved compressed', async ({ page }) => {
    const model =
      '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
      '<mxCell id="a" value="Ledger" style="rounded=1;" vertex="1" parent="1">' +
      '<mxGeometry x="40" y="40" width="120" height="60" as="geometry"/></mxCell></root></mxGraphModel>';
    const packed = deflateRawSync(encodeURIComponent(model)).toString('base64');
    await page.locator('#import-file-input').setInputFiles({
      name: 'old.drawio',
      mimeType: 'application/xml',
      buffer: Buffer.from(
        `<mxfile compressed="true"><diagram name="Page-1">${packed}</diagram></mxfile>`,
      ),
    });
    await expect(page.getByTestId('toast')).toContainText('Imported 1 shape');
    const words = await page.evaluate(() =>
      (
        window as unknown as {
          __MAVISDRAW__: { getActiveElements: () => Array<{ type: string; text?: string }> };
        }
      ).__MAVISDRAW__
        .getActiveElements()
        .flatMap((el) => (el.type === 'text' ? [el.text] : [])),
    );
    expect(words).toEqual(['Ledger']);
  });

  test('imports .mavisdraw file via file input', async ({ page }) => {
    // Create a .mavisdraw test fixture
    const fixture = JSON.stringify({
      type: 'mavisdraw',
      version: 1,
      appVersion: '0.1.0',
      exportedAt: Date.now(),
      scene: {
        diagrams: [
          {
            id: 'test-diagram',
            title: 'Test',
            parentDiagramId: null,
            parentPortalId: null,
            projectId: 'default',
          },
        ],
        elements: [
          {
            id: 'test-rect-1',
            type: 'rectangle',
            x: 100,
            y: 100,
            width: 200,
            height: 150,
            angle: 0,
            strokeColor: '#000000',
            backgroundColor: '#ffffff',
            strokeWidth: 2,
            strokeStyle: 'solid',
            fillStyle: 'solid',
            roughness: 0,
            opacity: 1,
            roundness: 0,
            seed: 12345,
            version: 1,
            groupIds: [],
            diagramId: 'test-diagram',
            isDeleted: false,
            boundElementIds: [],
          },
        ],
        rootDiagramId: 'test-diagram',
      },
    });

    // Write fixture to this test's own output folder (tests run in parallel)
    const fixturePath = test.info().outputPath('test-import.mavisdraw');
    fs.writeFileSync(fixturePath, fixture);

    // Use the hidden file input directly (Ctrl+O may be intercepted by the browser)
    const input = page.locator('#import-file-input');
    await input.setInputFiles(fixturePath);

    await expect(page.getByTestId('toast').filter({ hasText: 'Imported 1 shape' })).toBeVisible();
    // The shape lands in the diagram on screen (this project's), under a new id
    const active = await page.evaluate(() =>
      (
        window as unknown as {
          __MAVISDRAW__: {
            getActiveElements: () => Array<{ id: string; type: string; x: number; y: number }>;
            getActiveDiagramId: () => string;
          };
        }
      ).__MAVISDRAW__.getActiveElements(),
    );
    expect(active.map(({ type, x, y }) => ({ type, x, y }))).toEqual([
      { type: 'rectangle', x: 100, y: 100 },
    ]);
    expect(active[0].id).not.toBe('test-rect-1');
  });
});

// ─── Importing the repository's own architecture map ──────────────

test.describe('Importing a map', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  /** Every connector on screen, and whether each end touches the shape it's joined to. */
  const connectors = (page: import('@playwright/test').Page) =>
    page.evaluate(async () => {
      const { useElementsStore } = await import('/src/stores/elementsStore.ts');
      const { useDiagramStore } = await import('/src/stores/diagramStore.ts');
      const els = useElementsStore.getState().elements;
      const here = useDiagramStore.getState().activeDiagramId;
      const near = (x: number, y: number, id: string | undefined) => {
        const s = id ? els.get(id) : undefined;
        if (!s) return false;
        const m = 12;
        return x > s.x - m && x < s.x + s.width + m && y > s.y - m && y < s.y + s.height + m;
      };
      return Array.from(els.values())
        .filter((e) => e.type === 'arrow' && !e.isDeleted && e.diagramId === here)
        .map((e) => {
          const a = e as unknown as {
            x: number;
            y: number;
            points: number[][];
            startBinding?: { elementId: string };
            endBinding?: { elementId: string };
          };
          const first = a.points[0];
          const last = a.points[a.points.length - 1];
          return (
            near(a.x + first[0], a.y + first[1], a.startBinding?.elementId) &&
            near(a.x + last[0], a.y + last[1], a.endBinding?.elementId)
          );
        });
    });

  for (const file of ['architecture-map.md', 'architecture-map.mavisdraw']) {
    test(`docs/${file}: every connector joins its shapes as soon as it's in`, async ({ page }) => {
      const path = new URL(`../../../docs/${file}`, import.meta.url).pathname;
      await page.locator('#import-file-input').setInputFiles(path);
      await expect(page.getByTestId('toast').filter({ hasText: 'Imported' })).toBeVisible();
      const joined = await connectors(page);
      expect(joined.length).toBeGreaterThan(5);
      expect(joined.every(Boolean)).toBe(true);
    });
  }

  test('a Markdown map is laid out, not left in a grid: its shapes don’t overlap', async ({
    page,
  }) => {
    const path = new URL('../../../docs/architecture-map.md', import.meta.url).pathname;
    await page.locator('#import-file-input').setInputFiles(path);
    await expect(page.getByTestId('toast').filter({ hasText: 'nested diagram' })).toBeVisible();
    const boxes = await page.evaluate(async () => {
      const { useElementsStore } = await import('/src/stores/elementsStore.ts');
      const { useDiagramStore } = await import('/src/stores/diagramStore.ts');
      const here = useDiagramStore.getState().activeDiagramId;
      return Array.from(useElementsStore.getState().elements.values())
        .filter((e) => e.diagramId === here && !e.isDeleted && !['arrow', 'text'].includes(e.type))
        .map((e) => ({ x: e.x, y: e.y, w: e.width, h: e.height }));
    });
    expect(boxes.length).toBeGreaterThan(5);
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        expect(apart).toBe(true);
      }
    }
  });
});

test('a table goes through Markdown, a picture and draw.io whole', async ({ page }) => {
  type Shape = {
    id: string;
    type: string;
    x: number;
    text?: string;
    containerId?: string;
    stencil?: string;
    width: number;
    rows: Record<string, { at: number }>;
    cells: Record<string, { text: string }>;
    endBinding?: { elementId: string } | null;
  };
  const shapes = () =>
    page.evaluate(() =>
      (
        window as unknown as { __MAVISDRAW__: { getActiveElements: () => Shape[] } }
      ).__MAVISDRAW__.getActiveElements(),
    );
  const words = (table: Shape) => Object.values(table.cells).map((c) => c.text);
  const bring = (name: string, text: string) =>
    page
      .locator('#import-file-input')
      .setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
  const take = async (format: string) => {
    await page.keyboard.press('Control+Shift+E');
    await choose(page.getByTestId('export-format'), format);
    const downloading = page.waitForEvent('download');
    await page
      .getByRole('dialog', { name: 'Export' })
      .getByRole('button', { name: 'Export', exact: true })
      .click();
    const path = test.info().outputPath((await downloading).suggestedFilename());
    await (await downloading).saveAs(path);
    await expect(page.getByRole('dialog', { name: 'Export' })).toBeHidden();
    return fs.readFileSync(path, 'utf-8');
  };

  await mockAuthAndOpenEditor(page);
  const said = ['Service', 'On call', 'Checkout', 'Monday to Friday, with the platform team after'];
  await bring(
    'owners.md',
    `# Architecture: Owners\n\n### Elements\n\n- [rectangle] "Gateway" (pattern: gateway)\n- [table] "Service · On call"\n` +
      `  | ${said[0]} | ${said[1]} |\n  | --- | --- |\n  | ${said[2]} | ${said[3]} |\n\n` +
      `### Connections\n\n- "Gateway" --> "Service · On call"\n`,
  );
  await expect(page.getByTestId('toast')).toContainText('Imported 2 shapes');
  const [table] = (await shapes()).filter((el) => el.type === 'table');
  expect(words(table)).toEqual(said);
  expect((await shapes()).find((el) => el.type === 'arrow')?.endBinding?.elementId).toBe(table.id);

  // In a picture: its words, broken where they are on screen
  const svg = await take('SVG Image');
  const drawn = [...svg.matchAll(/<tspan[^>]*>([^<]+)<\/tspan>/g)].map((m) => m[1].trim());
  expect(drawn).toEqual(expect.arrayContaining(['Service', 'On call', 'Checkout']));
  expect(drawn.join(' ')).toContain(said[3]);

  // And to draw.io and back
  const file = await take('draw.io (.drawio)');
  expect(file).toContain('shape=table;');
  await page.evaluate(async () => {
    const { useElementsStore } = await import('/src/stores/elementsStore.ts');
    const { elements, deleteElements } = useElementsStore.getState();
    deleteElements([...elements.keys()]);
  });
  await expect.poll(async () => (await shapes()).length).toBe(0);
  await bring('back.drawio', file);
  await expect
    .poll(async () => (await shapes()).filter((el) => el.type === 'table').length)
    .toBe(1);
  const back = await shapes();
  const again = back.find((el) => el.type === 'table')!;
  expect(words(again)).toEqual(said);
  expect(back.find((el) => el.type === 'arrow')?.endBinding?.elementId).toBe(again.id);
  // A pattern's name keeps clear of its sign
  const gateway = back.find((el) => el.stencil === 'gateway')!;
  const name = back.find((el) => el.containerId === gateway.id)!;
  expect(name.x - gateway.x).toBeGreaterThan(40);
});

// ─── Version History ────────────────────────────────────────────

test.describe('Version History Panel', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('Ctrl+S opens version history panel', async ({ page }) => {
    // Panel should not be visible initially
    await expect(page.getByRole('heading', { name: 'Version history' })).not.toBeVisible();

    // Open with keyboard shortcut
    await page.keyboard.press('Control+s');
    await expect(page.getByRole('heading', { name: 'Version history' })).toBeVisible();

    // Close by pressing Ctrl+S again (toggle)
    await page.keyboard.press('Control+s');
    await expect(page.getByRole('heading', { name: 'Version history' })).not.toBeVisible();
  });

  test('can save a version with a label', async ({ page }) => {
    // Create a shape first
    await drawRectangle(page);

    // Open version history
    await page.keyboard.press('Control+s');
    await expect(page.getByRole('heading', { name: 'Version history' })).toBeVisible();

    // Type a label and save
    const input = page.locator('input[placeholder="Version label..."]');
    await input.fill('Test Version 1');
    await page
      .getByTestId('version-history')
      .getByRole('button', { name: 'Save', exact: true })
      .click();

    // Wait for the snapshot to appear in the list
    await expect(page.getByTestId('version-entry').getByText('Test Version 1')).toBeVisible({
      timeout: 5000,
    });
  });

  test('shows "No versions saved yet" when empty', async ({ page }) => {
    await page.keyboard.press('Control+s');
    await expect(page.locator('text=No versions saved yet.')).toBeVisible({ timeout: 5000 });
  });
});

// ─── Keyboard Shortcuts ─────────────────────────────────────────

test.describe('Keyboard Shortcuts', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('Ctrl+S saves a version, not the web page', async ({ page }) => {
    // The browser saves the page unless the key's default is prevented: see
    // what the key event looks like once the app has handled it
    await page.evaluate(() => {
      window.addEventListener('keydown', (e) => {
        if (e.key.toLowerCase() === 's' && (e.ctrlKey || e.metaKey)) {
          (window as unknown as { saveKeyPrevented?: boolean }).saveKeyPrevented =
            e.defaultPrevented;
        }
      });
    });
    await page.keyboard.press('Control+s');
    await expect(page.getByRole('heading', { name: 'Version history' })).toBeVisible();
    expect(
      await page.evaluate(
        () => (window as unknown as { saveKeyPrevented?: boolean }).saveKeyPrevented,
      ),
    ).toBe(true);
  });

  test('Ctrl+Shift+E opens export dialog', async ({ page }) => {
    await page.keyboard.press('Control+Shift+E');
    await expect(page.locator('h2:has-text("Export")')).toBeVisible();
  });
});

test('the words on a draw.io file’s arrows come in on the arrows', async ({ page }) => {
  await mockAuthAndOpenEditor(page);
  const box = (id: string, name: string, x: number, y: number) =>
    `<mxCell id="${id}" value="${name}" style="rounded=1;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="${x}" y="${y}" width="120" height="60" as="geometry"/></mxCell>`;
  const edge = (id: string, from: string, to: string, value = '') =>
    `<mxCell id="${id}" value="${value}" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;" edge="1" parent="1" source="${from}" target="${to}"><mxGeometry relative="1" as="geometry"/></mxCell>`;
  const xml =
    '<mxfile><diagram id="p" name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
    box('web', 'Web', 40, 160) +
    box('api', 'API', 340, 160) +
    box('db', 'Orders DB', 660, 60) +
    box('bus', 'Events', 660, 280) +
    edge('e1', 'web', 'api', 'REST') +
    edge('e2', 'api', 'db') +
    // As draw.io writes a label once it has been moved or formatted
    '<mxCell id="l2" value="&lt;b&gt;reads&lt;/b&gt;" style="edgeLabel;html=1;align=center;verticalAlign=middle;resizable=0;points=[];" vertex="1" connectable="0" parent="e2"><mxGeometry x="0.02" y="-1" relative="1" as="geometry"><mxPoint as="offset"/></mxGeometry></mxCell>' +
    edge('e3', 'api', 'bus', 'publishes') +
    '</root></mxGraphModel></diagram></mxfile>';
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, xml);
  await expect(page.getByTestId('toast').filter({ hasText: 'Imported 4 shapes' })).toBeVisible();

  const onArrows = await page.evaluate(() => {
    const els = (
      window as unknown as {
        __MAVISDRAW__: {
          getActiveElements: () => {
            id: string;
            type: string;
            text?: string;
            containerId?: string;
            startBinding?: { elementId: string };
          }[];
        };
      }
    ).__MAVISDRAW__.getActiveElements();
    const arrows = new Set(els.filter((e) => e.type === 'arrow').map((e) => e.id));
    return els.filter((e) => arrows.has(e.containerId ?? '')).map((e) => e.text);
  });
  expect(onArrows.sort()).toEqual(['REST', 'publishes', 'reads']);
});

test('a draw.io file’s arrows follow the shapes they join', async ({ page }) => {
  await mockAuthAndOpenEditor(page);
  const cell = (id: string, name: string, x: number) =>
    `<mxCell id="${id}" value="${name}" vertex="1" parent="1"><mxGeometry x="${x}" width="120" height="60" as="geometry"/></mxCell>`;
  await page.locator('#import-file-input').setInputFiles({
    name: 'two.drawio',
    mimeType: 'application/xml',
    buffer: Buffer.from(
      `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cell('a', 'Alpha', 0)}${cell('b', 'Beta', 300)}` +
        '<mxCell id="e" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell></root></mxGraphModel>',
    ),
  });
  type El = { type: string; x: number; y: number; width: number; height: number; points?: [number, number][] }; // prettier-ignore
  const all = () => hook<El[], El>(page, (h) => h.getActiveElements());
  const beta = async () => (await all()).filter((e) => e.type === 'rectangle')[1];
  const end = async () => {
    const { x, y, points } = (await all()).find((e) => e.type === 'arrow')!;
    const [dx, dy] = points!.at(-1)!;
    return [x + dx, y + dy];
  };
  await expect.poll(async () => (await all()).length).toBeGreaterThanOrEqual(5);
  await viewIsStill(page);

  await page.keyboard.press('Escape');
  const at = await beta();
  const [x, y] = await onPage(page, at.x + 20, at.y + 15);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 20, y + 160, { steps: 8 });
  await page.mouse.up();
  const moved = await beta();
  expect(moved.y).toBeGreaterThan(at.y + 60);
  const [ex, ey] = await end();
  expect(ex).toBeGreaterThan(moved.x - 10);
  expect(ex).toBeLessThan(moved.x + moved.width + 10);
  expect(ey).toBeGreaterThan(moved.y - 10);
  expect(ey).toBeLessThan(moved.y + moved.height + 10);
});

test('dropped files: a picture with its diagram inside is the diagram; others are pictures, one undo', async ({
  page,
}) => {
  await mockAuthAndOpenEditor(page);
  const canvas = page.locator('canvas').last();
  await expect(canvas).toBeVisible();
  const drop = (files: Array<{ name: string; type: string; text: string }>) =>
    page.evaluate((files) => {
      const data = new DataTransfer();
      for (const { name, type, text } of files) data.items.add(new File([text], name, { type }));
      const target = document.querySelector('canvas')!;
      const { left, top } = target.getBoundingClientRect();
      const at = { clientX: left + 500, clientY: top + 300, bubbles: true, cancelable: true };
      target.dispatchEvent(new DragEvent('drop', { ...at, dataTransfer: data }));
    }, files);
  const types = () =>
    page.evaluate(() =>
      (
        window as unknown as { __MAVISDRAW__: { getActiveElements: () => Array<{ type: string }> } }
      ).__MAVISDRAW__
        .getActiveElements()
        .map((el) => el.type)
        .sort(),
    );

  const picture = (inside = '') =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"${inside}><rect width="80" height="60" fill="teal"/></svg>`;
  const svg = (name: string, text: string) => ({ name, type: 'image/svg+xml', text });
  await drop([svg('one.svg', picture()), svg('two.svg', picture())]);
  await expect.poll(types).toEqual(['image', 'image']);
  await page.keyboard.press('Control+z');
  await expect.poll(types).toEqual([]);

  const model =
    `<mxfile><diagram name="P"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>` +
    `<mxCell id="a" value="API" style="rounded=1;" vertex="1" parent="1"><mxGeometry x="40" y="40" width="120" height="60" as="geometry"/></mxCell>` +
    `<mxCell id="b" value="Worker" vertex="1" parent="1"><mxGeometry x="240" y="40" width="120" height="60" as="geometry"/></mxCell>` +
    `<mxCell id="c" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>` +
    `</root></mxGraphModel></diagram></mxfile>`;
  const attribute = model.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  await drop([svg('system.drawio.svg', picture(` content="${attribute}"`))]);
  await expect.poll(types).toEqual(['arrow', 'rectangle', 'rectangle', 'text', 'text']);
});
