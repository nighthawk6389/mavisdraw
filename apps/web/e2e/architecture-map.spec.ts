import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { mockAuthAndOpenEditor, collectErrors } from './helpers/auth';
import { choose } from './helpers/select';
import { fromMore } from './helpers/topBar';

type El = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  label?: string;
  containerId?: string | null;
  targetDiagramId?: string;
  diagramId: string;
};

type Hooks = {
  getActiveElements: () => El[];
  getActiveDiagramId: () => string;
  getSelectedIds: () => string[];
};

const h = {
  els: (page: Page) =>
    page.evaluate(() =>
      (window as unknown as { __MAVISDRAW__: Hooks }).__MAVISDRAW__.getActiveElements(),
    ),
  diagram: (page: Page) =>
    page.evaluate(() =>
      (window as unknown as { __MAVISDRAW__: Hooks }).__MAVISDRAW__.getActiveDiagramId(),
    ),
  selected: (page: Page) =>
    page.evaluate(() =>
      (window as unknown as { __MAVISDRAW__: Hooks }).__MAVISDRAW__.getSelectedIds(),
    ),
};

const MERMAID = `flowchart LR
  user((Customer)) -->|HTTPS| web[Web App]
  web --> api
  subgraph backend [Checkout Backend]
    api[API Gateway] -->|gRPC| orders[Orders Service]
    orders --> db[(Orders DB)]
  end`;

/** Paste text onto the canvas the way the browser would on Ctrl/⌘+V. */
async function pasteText(page: Page, text: string) {
  const box = (await page.locator('canvas').last().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate((t) => {
    const data = new DataTransfer();
    data.setData('text/plain', t);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, text);
}

const labels = (els: El[]) =>
  els
    .filter((e) => e.type === 'text')
    .map((e) => e.text)
    .sort();

test.describe('Living architecture map', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('a component deleted takes its nested diagram out of the diagram list; undo puts it back', async ({
    page,
  }) => {
    await pasteText(page, MERMAID);
    await expect(page.getByTestId('toast')).toContainText('1 nested diagram');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Alt+1');
    const tree = page.getByTestId('diagram-tree-sidebar');
    await expect(tree.getByText('Checkout Backend')).toBeVisible();

    // The portal selected and deleted, as from the keyboard
    await page.evaluate(async () => {
      const { useElementsStore } = await import('/src/stores/elementsStore.ts');
      const { useSelectionStore } = await import('/src/stores/selectionStore.ts');
      const portal = Array.from(useElementsStore.getState().elements.values()).find(
        (e) => e.type === 'portal' && !e.isDeleted,
      )!;
      useSelectionStore.getState().select(portal.id);
    });
    await page.locator('canvas').last().focus();
    await page.keyboard.press('Delete');
    await expect(tree.getByText('Checkout Backend')).toHaveCount(0);

    // Nor in ⌘K's jump list
    await page.keyboard.press('Control+k');
    await page.keyboard.type('Checkout');
    await expect(page.getByRole('option', { name: /Checkout Backend/ })).toHaveCount(0);
    await page.keyboard.press('Escape');

    // Undo: back in the list
    await page.locator('canvas').last().focus();
    await page.keyboard.press('Control+z');
    await expect(tree.getByText('Checkout Backend')).toBeVisible();
  });

  test('pasting Mermaid builds a layered, nested map', async ({ page }) => {
    const errors = collectErrors(page);
    await pasteText(page, MERMAID);

    await expect(page.getByTestId('toast')).toContainText('1 nested diagram');
    const top = await h.els(page);
    // Top level: Customer, Web App, and a portal into the subgraph
    expect(top.filter((e) => e.type === 'portal').map((e) => e.label)).toEqual([
      'Checkout Backend',
    ]);
    expect(labels(top)).toEqual(['Customer', 'HTTPS', 'Web App']);
    // web --> api crosses into the subgraph: drawn to the portal
    const portal = top.find((e) => e.type === 'portal')!;
    const arrows = top.filter((e) => e.type === 'arrow');
    expect(arrows).toHaveLength(2);

    // Layout is left-to-right: Customer, Web App, portal
    const byLabel = (t: string) => {
      const label = top.find((e) => e.text === t)!;
      return top.find((e) => e.id === label.containerId)!;
    };
    expect(byLabel('Customer').x).toBeLessThan(byLabel('Web App').x);
    expect(byLabel('Web App').x).toBeLessThan(portal.x);

    // Drill into the subgraph
    await page.keyboard.press('Escape');
    const vp = await page.evaluate(() =>
      (
        window as unknown as {
          __MAVISDRAW__: { getViewport: () => { zoom: number; scrollX: number; scrollY: number } };
        }
      ).__MAVISDRAW__.getViewport(),
    );
    const box = (await page.locator('canvas').last().boundingBox())!;
    await page.mouse.dblclick(
      box.x + (portal.x + portal.width / 2) * vp.zoom + vp.scrollX,
      box.y + (portal.y + portal.height / 2) * vp.zoom + vp.scrollY,
    );
    await expect.poll(() => h.diagram(page)).toBe(portal.targetDiagramId);
    await expect
      .poll(async () => labels(await h.els(page)))
      .toEqual(['API Gateway', 'Orders DB', 'Orders Service', 'gRPC']);
    await expect(page).toHaveURL(new RegExp(`/d/${portal.targetDiagramId}$`));

    // The browser's Back button goes back up a level (not out of the project)…
    const root = top[0].diagramId;
    await page.goBack();
    await expect.poll(() => h.diagram(page)).toBe(root);
    await expect(page).toHaveURL(/\/p\/test-project-id$/);
    // …and Forward drills back in
    await page.goForward();
    await expect.poll(() => h.diagram(page)).toBe(portal.targetDiagramId);
    expect(errors).toEqual([]);
  });

  test('a nested system’s card lists what’s inside it', async ({ page }) => {
    await pasteText(page, MERMAID);
    await expect(page.getByTestId('toast')).toContainText('1 nested diagram');
    await page.keyboard.press('Escape');
    const portal = (await h.els(page)).find((e) => e.type === 'portal')!;
    // Text's pixels (grey) in the card's body, below its name, on the shapes' canvas
    const inkInBody = (el: El) =>
      page.evaluate((p) => {
        type Vp = { zoom: number; scrollX: number; scrollY: number };
        const hooks = (window as unknown as { __MAVISDRAW__: { getViewport: () => Vp } })
          .__MAVISDRAW__;
        const vp = hooks.getViewport();
        const canvas = document.querySelector('canvas.mavis-canvas-layer') as HTMLCanvasElement;
        const dpr = canvas.width / canvas.clientWidth;
        const x = (p.x + 12) * vp.zoom + vp.scrollX;
        const y = (p.y + 44) * vp.zoom + vp.scrollY;
        const w = (p.width - 24) * vp.zoom;
        const h = (p.height - 52) * vp.zoom;
        const px = (v: number) => Math.round(v * dpr);
        const data = canvas.getContext('2d')!.getImageData(px(x), px(y), px(w), px(h)).data;
        let ink = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] > 200 && data[i] + data[i + 1] + data[i + 2] < 450) ink++;
        }
        return ink;
      }, el);
    await expect.poll(() => inkInBody(portal)).toBeGreaterThan(40);

    // A nested system with nothing inside yet: an empty body
    const box = (await page.locator('canvas').last().boundingBox())!;
    await page.keyboard.press('o');
    await page.mouse.move(box.x + 120, box.y + box.height - 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 340, box.y + box.height - 70, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.press('Escape');
    const empty = (await h.els(page)).find((e) => e.type === 'portal' && e.id !== portal.id)!;
    expect(await inkInBody(empty)).toBeLessThan(10);
  });

  test('a map exports as Mermaid that pastes back as the same map', async ({ page }) => {
    await pasteText(page, MERMAID);
    await expect(page.getByTestId('toast')).toContainText('1 nested diagram');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+Shift+E');
    await choose(page.getByTestId('export-format'), 'Mermaid (.mmd)');
    const downloading = page.waitForEvent('download');
    await page
      .getByRole('dialog', { name: 'Export' })
      .getByRole('button', { name: 'Export', exact: true })
      .click();
    const file = await downloading;
    expect(file.suggestedFilename()).toMatch(/\.mmd$/);
    const text = fs.readFileSync((await file.path())!, 'utf8');
    expect(text.startsWith('flowchart LR')).toBe(true);
    // The nested level is a subgraph holding its own shapes and links
    expect(text).toContain('subgraph checkout_backend ["Checkout Backend"]');
    expect(text).toMatch(/orders_db\[\("Orders DB"\)\]/);
    expect(text).toMatch(/customer -->\|"HTTPS"\| web_app/);
    expect(text).toMatch(/api_gateway -->\|"gRPC"\| orders_service/);

    // Pasted into an empty project, it builds the same levels
    if (await page.getByRole('dialog', { name: 'Export' }).isVisible()) {
      await page.keyboard.press('Escape');
    }
    await expect(page.getByRole('dialog', { name: 'Export' })).toHaveCount(0);
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    expect(await h.els(page)).toEqual([]);
    await pasteText(page, text);
    await expect.poll(async () => (await h.els(page)).length).toBeGreaterThan(0);
    const top = await h.els(page);
    const portals = top.filter((e) => e.type === 'portal').map((e) => e.label);
    expect(portals).toEqual(['Checkout Backend']);
    expect(labels(top)).toEqual(['Customer', 'HTTPS', 'Web App']);
  });

  test('a draw.io export keeps nested systems: a box that opens its page', async ({ page }) => {
    await pasteText(page, MERMAID);
    await expect(page.getByTestId('toast')).toContainText('1 nested diagram');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+Shift+E');
    await choose(page.getByTestId('export-format'), 'draw.io (.drawio)');
    const downloading = page.waitForEvent('download');
    await page
      .getByRole('dialog', { name: 'Export' })
      .getByRole('button', { name: 'Export', exact: true })
      .click();
    const xml = fs.readFileSync((await (await downloading).path())!, 'utf8');
    const portal = (await h.els(page)).find((e) => e.type === 'portal')!;
    const link = `link="data:page/id,${portal.targetDiagramId}"`;
    expect(xml).toContain(`<UserObject id="${portal.id}" label="Checkout Backend" ${link}>`);
    // No connector on any page points at something that isn't there
    for (const page of xml.split('</diagram>').slice(0, -1)) {
      const ids = new Set([...page.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
      for (const m of page.matchAll(/ (?:source|target)="([^"]+)"/g)) {
        expect(ids.has(m[1])).toBe(true);
      }
    }

    // Imported back into an empty level, the box opens its page again
    if (await page.getByRole('dialog', { name: 'Export' }).isVisible()) {
      await page.keyboard.press('Escape');
    }
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    expect(await h.els(page)).toEqual([]);
    const file = path.join(test.info().outputDir, 'map.drawio');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, xml);
    page.once('dialog', (d) => void d.dismiss());
    await page.locator('#import-file-input').setInputFiles(file);
    await expect
      .poll(async () => (await h.els(page)).filter((e) => e.type === 'portal').map((e) => e.label))
      .toEqual(['Checkout Backend']);
    const back = (await h.els(page)).find((e) => e.type === 'portal')!;
    expect(back.targetDiagramId).not.toBe(portal.targetDiagramId);
    const nested = await page.evaluate(async (id) => {
      const m = await import('/src/stores/diagramStore.ts');
      return m.useDiagramStore.getState().diagrams.get(id)?.parentPortalId;
    }, back.targetDiagramId as string);
    expect(nested).toBe(back.id);
  });

  test('a bad Mermaid paste explains what went wrong', async ({ page }) => {
    await pasteText(page, 'graph TD\n  subgraph Unclosed\n  A --> B');
    await expect(page.getByTestId('toast')).toContainText("Couldn't import Mermaid");
    expect(await h.els(page)).toHaveLength(0);
  });

  test('Ctrl+O opens Import: a .mavisdraw file pasted as JSON comes in with its nested level', async ({
    page,
  }) => {
    await pasteText(page, MERMAID);
    await expect.poll(async () => (await h.els(page)).length).toBeGreaterThan(5);
    // The page's own map, as the JSON a .mavisdraw file holds
    const json = await page.evaluate(async () => {
      const [{ useDiagramStore }, { useElementsStore }] = await Promise.all([
        import('/src/stores/diagramStore.ts'),
        import('/src/stores/elementsStore.ts'),
      ]);
      const { diagrams, activeDiagramId } = useDiagramStore.getState();
      return JSON.stringify({
        type: 'mavisdraw',
        version: 1,
        scene: {
          rootDiagramId: activeDiagramId,
          diagrams: [...diagrams.values()],
          elements: [...useElementsStore.getState().elements.values()],
        },
      });
    });
    const before = await h.els(page);

    await page.keyboard.press('Control+o');
    const dialog = page.getByRole('dialog', { name: 'Import' });
    await expect(dialog.getByRole('textbox', { name: 'Diagram to import' })).toBeFocused();
    await dialog
      .getByRole('textbox', { name: 'Diagram to import' })
      .fill('```json\n' + json + '\n```');
    await dialog.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(
      page.getByTestId('toast').filter({ hasText: 'Imported 6 shapes and 1 nested diagram' }),
    ).toBeVisible();

    // A second copy, its own: what came in is selected, its portal opens a new level
    const after = await h.els(page);
    expect(after).toHaveLength(before.length * 2);
    const portals = after.filter((e) => e.type === 'portal');
    expect(portals).toHaveLength(2);
    expect(portals[0].targetDiagramId).not.toBe(portals[1].targetDiagramId);
    const fresh = after.filter((e) => !before.some((b) => b.id === e.id));
    const selected = await h.selected(page);
    expect(selected.length).toBeGreaterThan(0);
    expect(selected.every((id) => fresh.some((e) => e.id === id))).toBe(true);
  });

  test('the Import dialog says what it reads, and chooses a file too', async ({ page }) => {
    await fromMore(page, /Import/);
    const dialog = page.getByRole('dialog', { name: 'Import' });
    await dialog.getByRole('textbox', { name: 'Diagram to import' }).fill('{"hello": "world"}');
    await dialog.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(page.getByTestId('toast')).toContainText('Nothing to import');
    // Still open, to fix what was pasted
    await expect(dialog).toBeVisible();
    const chooser = page.waitForEvent('filechooser');
    await dialog.getByRole('button', { name: 'Choose a file…' }).click();
    await chooser;
    await expect(dialog).toHaveCount(0);
  });

  test('a map in MavisDraw Markdown pasted on the canvas comes in laid out', async ({ page }) => {
    await pasteText(
      page,
      [
        '# Architecture: Checkout',
        '',
        '### Elements',
        '',
        '- [rectangle] "Shopper" (pattern: person)',
        '- [rectangle] "API Gateway" (pattern: gateway)',
        '- [portal] "Orders" → drills into "Orders"',
        '- [rectangle] "order.placed" (pattern: topic)',
        '- [rectangle] "Billing"',
        '',
        '### Connections',
        '',
        '- "Shopper" --> "API Gateway"',
        '- "API Gateway" -->[REST] "Orders"',
        '- "Orders" -->[publishes] "order.placed"',
        '- "order.placed" --> "Billing"',
        '',
        '## Orders',
        '',
        '### Elements',
        '',
        '- [rectangle] "Orders API"',
        '- [cylinder] "Orders DB"',
        '',
        '### Connections',
        '',
        '- "Orders API" -->[SQL] "Orders DB"',
      ].join('\n'),
    );
    await expect
      .poll(async () => (await h.els(page)).filter((e) => e.type === 'arrow').length)
      .toBe(4);
    const els = await h.els(page);
    expect(labels(els)).toEqual(
      expect.arrayContaining(['API Gateway', 'Billing', 'Shopper', 'order.placed']),
    );
    // Laid out: no shape on another
    const shapes = els.filter((e) => e.type === 'rectangle' || e.type === 'portal');
    expect(shapes).toHaveLength(5);
    for (const a of shapes) {
      for (const b of shapes) {
        if (a === b) continue;
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        expect(apart, `${a.id} on ${b.id}`).toBe(true);
      }
    }
    // One undo step takes it all back
    await page.getByTestId('toast').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await h.els(page)).length).toBe(0);
  });

  test('a Mermaid import is one undo step', async ({ page }) => {
    await pasteText(page, MERMAID);
    await expect.poll(async () => (await h.els(page)).length).toBeGreaterThan(5);
    await page.getByTestId('toast').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await h.els(page)).length).toBe(0);
  });

  test('⌘K jumps to a shape anywhere in the hierarchy', async ({ page }) => {
    await pasteText(page, MERMAID);
    await expect.poll(async () => (await h.els(page)).length).toBeGreaterThan(5);
    const rootId = await h.diagram(page);

    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
    const palette = page.getByRole('dialog', { name: 'Command palette' });
    await expect(palette).toBeVisible();
    await page.keyboard.type('orders db');
    await expect(palette.getByRole('option').first()).toContainText('Orders DB');
    await expect(palette.getByRole('option').first()).toContainText('Checkout Backend');
    await page.keyboard.press('Enter');

    await expect.poll(() => h.diagram(page)).not.toBe(rootId);
    const els = await h.els(page);
    const dbLabel = els.find((e) => e.text === 'Orders DB')!;
    await expect.poll(() => h.selected(page)).toEqual([dbLabel.containerId]);
  });

  test('search has the keys from the moment it shows, and gives them back', async ({ page }) => {
    // (What has focus as soon as it's on the page: keys pressed then go there)
    await page.evaluate(() => {
      const seen: (string | null)[] = [];
      Object.assign(window, { seen });
      let there = false;
      new MutationObserver(() => {
        const shown = !!document.querySelector('[role=dialog][aria-label="Command palette"]');
        if (shown && !there) seen.push(document.activeElement!.getAttribute('role'));
        there = shown;
      }).observe(document.body, { childList: true, subtree: true });
    });
    const search = page.getByRole('button', { name: 'Search' });
    const palette = page.getByRole('dialog', { name: 'Command palette' });
    // The first time its code is loaded; the second it's there already
    for (let time = 0; time < 2; time++) {
      await search.click();
      await expect(palette).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(palette).toHaveCount(0);
    }
    await expect(search).toBeFocused();
    expect(await page.evaluate(() => (window as unknown as { seen: unknown }).seen)).toEqual([
      'combobox',
      'combobox',
    ]);
  });

  test('the command palette runs the Mermaid importer', async ({ page }) => {
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByRole('combobox', { name: /Search shapes/ })).toBeFocused();
    await page.keyboard.type('mermaid');
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Import' });
    await dialog.getByRole('button', { name: 'Use an example' }).click();
    await dialog.getByRole('button', { name: 'Import' }).click();
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(async () => (await h.els(page)).filter((e) => e.type === 'portal').length)
      .toBe(1);
  });

  test('Tidy up untangles overlapping connected shapes', async ({ page }) => {
    const box = (await page.locator('canvas').last().boundingBox())!;
    const rect = async (x: number, y: number) => {
      await page.keyboard.press('r');
      await page.mouse.move(box.x + x, box.y + y);
      await page.mouse.down();
      await page.mouse.move(box.x + x + 120, box.y + y + 70, { steps: 4 });
      await page.mouse.up();
    };
    // Three overlapping boxes connected in a chain
    await rect(200, 200);
    await rect(240, 220);
    await rect(280, 240);
    const [a, b, c] = await h.els(page);
    const arrow = async (from: El, to: El) => {
      await page.keyboard.press('a');
      await page.mouse.move(box.x + from.x + 10, box.y + from.y + 10);
      await page.mouse.down();
      await page.mouse.move(box.x + to.x + to.width - 10, box.y + to.y + to.height - 10, {
        steps: 4,
      });
      await page.mouse.up();
    };
    await arrow(a, b);
    await arrow(b, c);

    await page.keyboard.press('Escape');
    await page.keyboard.press('Shift+Alt+T');

    await expect
      .poll(async () => {
        const shapes = (await h.els(page)).filter((e) => e.type === 'rectangle');
        // No two shapes overlap after tidying
        for (let i = 0; i < shapes.length; i++) {
          for (let j = i + 1; j < shapes.length; j++) {
            const p = shapes[i];
            const q = shapes[j];
            const overlap =
              p.x < q.x + q.width &&
              q.x < p.x + p.width &&
              p.y < q.y + q.height &&
              q.y < p.y + p.height;
            if (overlap) return false;
          }
        }
        return true;
      })
      .toBe(true);
  });

  test('Ctrl/Cmd+↑ zooms back out to the parent diagram (Backspace doesn’t)', async ({ page }) => {
    await pasteText(page, MERMAID);
    await expect.poll(async () => (await h.els(page)).length).toBeGreaterThan(5);
    const rootId = await h.diagram(page);
    const portal = (await h.els(page)).find((e) => e.type === 'portal')!;

    await page.keyboard.press('Escape');
    // Select the portal and press Enter to drill in
    const vp = await page.evaluate(() =>
      (
        window as unknown as {
          __MAVISDRAW__: { getViewport: () => { zoom: number; scrollX: number; scrollY: number } };
        }
      ).__MAVISDRAW__.getViewport(),
    );
    const box = (await page.locator('canvas').last().boundingBox())!;
    await page.mouse.click(
      box.x + (portal.x + 6) * vp.zoom + vp.scrollX,
      box.y + (portal.y + 6) * vp.zoom + vp.scrollY,
    );
    await page.keyboard.press('Enter');
    await expect.poll(() => h.diagram(page)).toBe(portal.targetDiagramId);

    await page.keyboard.press('Escape');
    // Backspace with nothing selected stays put (it used to leave)
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(200);
    expect(await h.diagram(page)).toBe(portal.targetDiagramId);
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowUp' : 'Control+ArrowUp');
    await expect.poll(() => h.diagram(page)).toBe(rootId);
  });

  test('undoing a change made on another level goes there to show it', async ({ page }) => {
    await pasteText(page, MERMAID);
    await expect(page.getByTestId('toast')).toContainText('1 nested diagram');
    const rootId = await h.diagram(page);
    const portal = (await h.els(page)).find((e) => e.type === 'portal')!;
    await page.keyboard.press('Escape');
    // A box drawn on the top level, below the map: the last step
    const before = (await h.els(page)).length;
    const area = (await page.locator('canvas').last().boundingBox())!;
    await page.keyboard.press('r');
    await page.mouse.move(area.x + 80, area.y + area.height - 140);
    await page.mouse.down();
    await page.mouse.move(area.x + 200, area.y + area.height - 70, { steps: 4 });
    await page.mouse.up();
    await expect.poll(async () => (await h.els(page)).length).toBe(before + 1);
    await page.keyboard.press('Escape');

    // Drill in (Enter on the selected system)
    const vp = await page.evaluate(() =>
      (
        window as unknown as {
          __MAVISDRAW__: { getViewport: () => { zoom: number; scrollX: number; scrollY: number } };
        }
      ).__MAVISDRAW__.getViewport(),
    );
    const box = (await page.locator('canvas').last().boundingBox())!;
    await page.mouse.click(
      box.x + (portal.x + 6) * vp.zoom + vp.scrollX,
      box.y + (portal.y + 6) * vp.zoom + vp.scrollY,
    );
    await page.keyboard.press('Enter');
    await expect.poll(() => h.diagram(page)).toBe(portal.targetDiagramId);
    await page.keyboard.press('Escape');

    // Undo takes the box back, on the top level: the editor goes there to show it
    await page.keyboard.press('Control+z');
    await expect.poll(() => h.diagram(page)).toBe(rootId);
    await expect(
      page.getByTestId('toast').filter({ hasText: 'where that change was' }),
    ).toBeVisible();
    await expect.poll(async () => (await h.els(page)).length).toBe(before);
  });
});
