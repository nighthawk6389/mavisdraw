import { test, expect, type Page } from '@playwright/test';
import {
  API_URL,
  apiCreateProject,
  apiListDiagrams,
  dragOnCanvas,
  getActiveElements,
  interactiveCanvas,
  openProject,
  registerUser,
  twoPeople,
  waitForSaved,
} from './helpers';

async function pasteMermaid(page: Page, lines: string[]) {
  const box = (await interactiveCanvas(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, lines.join('\n'));
}

/** The snippet shown for a tab of the Share dialog's embed section. */
async function snippet(page: Page, tab: 'Website / docs' | 'GitHub README' | 'Link') {
  const section = page.getByTestId('embed-section');
  await section.getByRole('tab', { name: tab }).click();
  return (await section.getByTestId('embed-snippet').textContent())!.trim();
}

test.describe('Embeds', () => {
  test('a published map is viewable anywhere, stays current, and can be withdrawn', async ({
    page,
    context,
    browser,
  }) => {
    const user = await registerUser(context, 'Embed Owner');
    const project = await apiCreateProject(context.request, user, 'Embed Demo');
    await openProject(page, 'Embed Demo');
    await pasteMermaid(page, [
      'flowchart LR',
      '  web[Web App] -->|HTTPS| api',
      '  subgraph platform [Platform]',
      '    api[API] --> db[(Orders DB)]',
      '  end',
    ]);
    await waitForSaved(page);
    await expect
      .poll(async () =>
        (await apiListDiagrams(context.request, user, project.id)).map((d) => d.title).sort(),
      )
      .toContain('Platform');

    // Publish from the Share dialog
    await page.getByRole('button', { name: 'Share' }).click();
    await page.getByRole('button', { name: 'Publish an embed' }).click();
    const section = page.getByTestId('embed-section');
    await expect(section).toContainText('anyone with the link can view');
    const viewerUrl = await snippet(page, 'Link');
    const readme = await snippet(page, 'GitHub README');
    const iframe = await snippet(page, 'Website / docs');
    const imageUrl = /src="([^"]+\/svg)"/.exec(readme)![1];
    expect(viewerUrl).toMatch(/\/embed\.html\?t=[\w-]+$/);
    expect(iframe).toContain(`src="${viewerUrl}"`);
    expect(imageUrl.startsWith(`${API_URL}/api/embed/`)).toBe(true);

    // The README image: the real diagram, safe to open, cacheable
    const anon = await browser.newContext();
    const svg = await anon.request.get(imageUrl);
    expect(svg.status()).toBe(200);
    expect(svg.headers()['content-type']).toContain('image/svg+xml');
    expect(svg.headers()['content-security-policy']).toContain("default-src 'none'");
    expect(svg.headers()['x-content-type-options']).toBe('nosniff');
    const body = await svg.text();
    // What's inside Platform is listed on its card
    for (const label of ['Web App', 'Platform', 'HTTPS', 'Orders DB']) {
      expect(body).toContain(label);
    }
    // Drawn clean, as the editor shows it (a box is a box, not hand-drawn strokes)…
    expect(body).toMatch(/<rect [^>]*width="/);
    // …unless the image asks for the hand-drawn look
    const sketchy = await (await anon.request.get(`${imageUrl}?style=sketchy`)).text();
    expect(sketchy.length).toBeGreaterThan(body.length);
    const again = await anon.request.get(imageUrl, {
      headers: { 'If-None-Match': svg.headers()['etag'] },
    });
    expect(again.status()).toBe(304);
    expect(await (await anon.request.get(`${imageUrl}?theme=dark`)).text()).toContain('#0d1117');

    // The interactive viewer, inside an iframe on someone else's page, signed out
    const reader = await anon.newPage();
    await reader.setContent(`<h1>Our docs</h1>${iframe.replace('height="480"', 'height="520"')}`, {
      waitUntil: 'load',
    });
    const frame = reader.frameLocator('iframe');
    await expect(frame.locator('svg text', { hasText: 'Web App' })).toBeVisible();
    await expect(frame.getByRole('navigation')).toContainText('Embed Demo');
    // Look inside Platform
    await frame.locator('g.portal[data-label="Platform"]').click();
    await expect(frame.getByRole('navigation')).toContainText('Platform');
    await expect(frame.locator('svg text', { hasText: 'Orders DB' })).toBeVisible();
    await expect(frame.locator('svg text', { hasText: 'Web App' })).toHaveCount(0);
    // …and back up
    await frame.getByRole('navigation').getByRole('button', { name: 'Embed Demo' }).click();
    await expect(frame.locator('svg text', { hasText: 'Web App' })).toBeVisible();
    await expect(frame.getByRole('link', { name: 'Open in MavisDraw' })).toHaveAttribute(
      'href',
      new RegExp(`/p/${project.id}$`),
    );

    // The map changes: the image follows
    await page.getByRole('button', { name: 'Done' }).click();
    await pasteMermaid(page, ['flowchart LR', '  cache[(Redis)]']);
    await waitForSaved(page);
    await expect.poll(async () => (await anon.request.get(imageUrl)).text()).toContain('Redis');
    // …and a copy cached before the change is no longer confirmed as current
    const stale = await anon.request.get(imageUrl, {
      headers: { 'If-None-Match': svg.headers()['etag'] },
    });
    expect(stale.status()).toBe(200);

    // A new link breaks the old one
    await page.getByRole('button', { name: 'Share' }).click();
    await page.getByTestId('embed-section').getByRole('button', { name: 'New link' }).click();
    await expect.poll(async () => (await anon.request.get(imageUrl)).status()).toBe(404);
    const newViewerUrl = await snippet(page, 'Link');
    expect(newViewerUrl).not.toBe(viewerUrl);

    // Unpublishing withdraws it everywhere
    await page.getByTestId('embed-section').getByRole('button', { name: 'Unpublish' }).click();
    await expect(page.getByRole('button', { name: 'Publish an embed' })).toBeVisible();
    await reader.goto(newViewerUrl);
    await expect(reader.getByRole('status')).toContainText('This embed is no longer available');

    await anon.close();
  });

  test('only owners and admins can publish', async ({ browser }) => {
    const { ctxA, ctxB, guest, project } = await twoPeople(browser, 'editor');
    const res = await ctxB.request.post(`${API_URL}/api/projects/${project.id}/embed`, {
      headers: { Authorization: `Bearer ${guest.accessToken}` },
      data: {},
    });
    expect(res.status()).toBe(403);
    const unknown = await ctxB.request.get(`${API_URL}/api/embed/not-a-real-token-at-all/svg`);
    expect(unknown.status()).toBe(404);
    await ctxA.close();
    await ctxB.close();
  });
  test('trying again after a failed load doesn’t pile up refreshes', async ({ browser }) => {
    const ctx = await browser.newContext();
    const user = await registerUser(ctx, 'Embed Retry');
    const project = await apiCreateProject(ctx.request, user, `Retry ${Date.now()}`);
    const published = await ctx.request.post(`${API_URL}/api/projects/${project.id}/embed`, {
      headers: { Authorization: `Bearer ${user.accessToken}` },
      data: {},
    });
    const { embed } = (await published.json()) as { embed: { token: string } };

    const viewer = await browser.newContext();
    const page = await viewer.newPage();
    await page.clock.install();
    // The diagram fails to load twice, so the reader tries again twice
    let failures = 2;
    let diagramRequests = 0;
    await page.route(`**/api/embed/${embed.token}/diagrams/**`, (route) => {
      diagramRequests++;
      return failures-- > 0 ? route.fulfill({ status: 503, body: 'busy' }) : route.fallback();
    });
    await page.goto(`/embed.html?t=${embed.token}`);
    for (let i = 0; i < 2; i++) {
      await page.getByRole('button', { name: 'Try again' }).click();
    }
    await expect(page.getByRole('button', { name: 'Fit to view' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);

    // One refresh a minute, not one per attempt
    const loaded = diagramRequests;
    await page.clock.runFor(61_000);
    await expect.poll(() => diagramRequests - loaded).toBe(1);
    await page.clock.runFor(61_000);
    await expect.poll(() => diagramRequests - loaded).toBe(2);
    await ctx.close();
    await viewer.close();
  });

  test('text breaks where it does in the editor, on a straight band of marker pen', async ({
    page,
    context,
  }) => {
    const user = await registerUser(context, 'Writer');
    const project = await apiCreateProject(context.request, user, 'Marked Words');
    await openProject(page, 'Marked Words');
    await page.keyboard.press('t');
    await dragOnCanvas(page, { x: 300, y: 200 }, { x: 520, y: 260 });
    await page.keyboard.type('Everything the checkout service ever talks to, will talk to or did');
    await page.keyboard.press('Control+a');
    const bar = page.getByTestId('text-format-bar');
    await bar.getByRole('button', { name: 'Text colour' }).click();
    await bar.getByRole('button', { name: 'Highlight: Yellow' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Text format' }).click();
    await page.getByTestId('text-format-popover').getByRole('combobox', { name: 'Font' }).click();
    await page.getByRole('option', { name: 'Serif', exact: true }).click();
    await expect
      .poll(async () => (await getActiveElements(page)).map((el) => el.fontFamily))
      .toEqual(['serif']);
    await waitForSaved(page);
    const [text] = (await getActiveElements(page)) as unknown as [
      { height: number; fontSize: number; lineHeight: number },
    ];
    const lines = Math.round(text.height / (text.fontSize * text.lineHeight));
    expect(lines).toBeGreaterThan(2);

    const res = await context.request.post(`${API_URL}/api/projects/${project.id}/embed`, {
      headers: { Authorization: `Bearer ${user.accessToken}` },
      data: {},
    });
    const { embed } = (await res.json()) as { embed: { token: string } };
    await page.goto(`/embed.html?t=${embed.token}&theme=light`);
    const written = page.locator('svg text:not([aria-hidden]) > tspan');
    await expect(written).toHaveCount(lines);

    // Along the top of the first line, above its letters: marker from end to end, none after
    const [left, right, top, size] = await written.first().evaluate((line) => {
      const text = line as SVGTextContentElement;
      const box = text.getBoundingClientRect();
      const { a: scale, d, f } = text.getScreenCTM()!;
      const px = Number(text.closest('text')!.getAttribute('font-size')) * scale;
      return [box.left, box.right, Number(text.getAttribute('y')) * d + f - px * 0.86, px];
    });
    // (Once it's faded in)
    await expect(page.locator('.stage')).toHaveCSS('opacity', '1');
    const shot = (await page.screenshot({ scale: 'css' })).toString('base64');
    const colours = await page.evaluate(
      async ([png, y, ...xs]) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const ctx = document.createElement('canvas').getContext('2d')!;
        ctx.canvas.width = image.width;
        ctx.canvas.height = image.height;
        ctx.drawImage(image, 0, 0);
        return xs.map((x) => ctx.getImageData(Number(x), Number(y), 1, 1).data.join());
      },
      [
        shot,
        top,
        ...Array.from({ length: 40 }, (_, i) => left + 1 + ((right - left - 2) * i) / 39),
        right + size,
      ] as const,
    );
    expect(new Set(colours.slice(0, -1))).toEqual(new Set(['255,236,153,255']));
    expect(colours.at(-1)).toBe('255,255,255,255');
  });
});
