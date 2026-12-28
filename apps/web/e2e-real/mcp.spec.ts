import { test, expect, type Page } from '@playwright/test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  API_URL,
  apiCreateProject,
  apiGetDiagram,
  apiListDiagrams,
  getActiveElements,
  interactiveCanvas,
  isConnected,
  openProject,
  screenCenterOf,
  registerUser,
  runSql,
  twoPeople,
  waitForSaved,
} from './helpers';

/** A coding agent connected the way Claude Code connects: MCP over HTTP with a bearer token. */
async function connectAgent(token: string): Promise<Client> {
  const client = new Client({ name: 'e2e-agent', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${API_URL}/api/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

async function callTool(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = (await client.callTool({ name, arguments: args })) as {
    content: Array<{ type: string; text: string }>;
    isError?: boolean;
  };
  return { text: result.content.map((c) => c.text).join('\n'), isError: !!result.isError };
}

/** Paste a Mermaid flowchart onto the canvas (subgraphs become nested diagrams). */
async function pasteMermaid(page: Page, lines: string[]) {
  const box = (await interactiveCanvas(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, lines.join('\n'));
}

const labelsOf = (elements: Array<Record<string, unknown>>) =>
  elements
    .filter((e) => !e.isDeleted)
    .map((e) =>
      e.type === 'portal' ? (e.label as string) : e.type === 'text' ? (e.text as string) : null,
    )
    .filter((l): l is string => !!l)
    .sort();

test.describe('Coding agents (MCP)', () => {
  test('an agent reads the map, finds a component, and its proposal is applied in the editor', async ({
    page,
    context,
  }) => {
    const user = await registerUser(context, 'Agent Owner');
    const project = await apiCreateProject(context.request, user, 'Shop Map');

    // Draw the map the usual way: paste a Mermaid flowchart
    await openProject(page, 'Shop Map');
    await pasteMermaid(page, [
      'flowchart LR',
      '  web[Web App] -->|HTTPS| api',
      '  subgraph platform [Platform]',
      '    api[API] --> orders[Orders]',
      '  end',
    ]);
    await waitForSaved(page);
    const platform = async () =>
      (await apiListDiagrams(context.request, user, project.id)).find(
        (d) => d.title === 'Platform',
      );
    await expect.poll(async () => (await platform())?.id ?? null).not.toBeNull();
    const platformId = (await platform())!.id;
    await expect
      .poll(async () =>
        labelsOf((await apiGetDiagram(context.request, user, platformId)).diagram?.elements ?? []),
      )
      .toEqual(['API', 'Orders']);

    // Create a token from the dashboard, as a new user would
    await page.getByRole('button', { name: 'Projects', exact: true }).click();
    await page.getByRole('button', { name: 'Connect a coding agent' }).click();
    const dialog = page.getByRole('dialog', { name: 'Connect a coding agent' });
    // How to add the plugin that checks a checkout against the map
    await expect(dialog.getByTestId('plugin-install')).toHaveText(
      'claude plugin marketplace add nighthawk6389/mavisdraw\nclaude plugin install mavisdraw@mavisdraw',
    );
    await dialog.getByLabel('Token name').fill('Claude Code (e2e)');
    await dialog.getByRole('button', { name: 'Create token' }).click();
    const token = (await dialog.getByTestId('new-token').textContent())!.trim();
    expect(token).toMatch(/^mdw_/);
    await expect(dialog.getByTestId('setup-claude-code')).toContainText(
      `claude mcp add --transport http mavisdraw ${API_URL}/api/mcp --header "Authorization: Bearer ${token}"`,
    );
    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(dialog.getByRole('list', { name: 'Access tokens' })).toContainText(
      'Claude Code (e2e)',
    );
    await dialog.getByRole('button', { name: 'Close' }).click();

    // The agent explores
    const agent = await connectAgent(token);
    const { tools } = await agent.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'check_code',
      'create_map',
      'find_component',
      'get_component',
      'list_projects',
      'propose_map',
      'propose_update',
      'read_architecture',
    ]);
    expect((await callTool(agent, 'list_projects')).text).toContain('**Shop Map**');
    const map = await callTool(agent, 'read_architecture', { project: 'Shop Map' });
    expect(map.isError).toBe(false);
    for (const name of ['Web App', 'Platform', 'API', 'Orders']) expect(map.text).toContain(name);
    const found = await callTool(agent, 'find_component', { query: 'orders' });
    expect(found.text).toContain('### Orders — project "Shop Map"');
    expect(found.text).toContain('Platform');
    // The component across levels, by the id find_component gave
    const componentId = /component id: `([^`]+)`/.exec(found.text)![1];
    const component = await callTool(agent, 'get_component', {
      project: 'Shop Map',
      component: componentId,
    });
    expect(component.isError).toBe(false);
    expect(component.text).toContain(`### Orders (`);
    expect(component.text).toContain('- part of: Platform');

    // The owner has the map open while the agent proposes an update
    await openProject(page, 'Shop Map');
    await isConnected(page);
    const proposed = await callTool(agent, 'propose_update', {
      project: 'Shop Map',
      diagram: 'Platform',
      description: 'Orders now charge cards through Stripe',
      add: [{ name: 'Payments' }, { name: 'Stripe', kind: 'system' }],
      connect: [
        { from: 'Orders', to: 'Payments', label: 'charges' },
        { from: 'Payments', to: 'Stripe' },
      ],
    });
    expect(proposed.isError, proposed.text).toBe(false);
    expect(proposed.text).toContain('waiting for review');

    // It shows up live, without a reload
    const button = page.getByRole('button', { name: 'Proposals · 1' });
    await expect(button).toBeVisible({ timeout: 10_000 });
    await button.click();
    const card = page.getByTestId('proposal');
    await expect(card).toContainText('Orders now charge cards through Stripe');
    await expect(card).toContainText('Claude Code (e2e)');
    await expect(card).toContainText('On “Platform”');
    await expect(card).toContainText('"Orders" → "Payments" (charges)');

    await card.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByTestId('toast')).toContainText('Applied: 2 added, 2 connected');
    // Applied where it was proposed: inside Platform
    await expect(page.getByRole('navigation')).toContainText('Platform');
    await expect
      .poll(async () => labelsOf(await getActiveElements(page)))
      .toEqual(['API', 'Orders', 'Payments', 'Stripe', 'charges']);
    await expect(page.getByTestId('proposals-panel')).toContainText('Nothing waiting for review');

    // …and saved for everyone
    await expect
      .poll(
        async () =>
          labelsOf(
            (await apiGetDiagram(context.request, user, platformId)).diagram?.elements ?? [],
          ),
        { timeout: 20_000 },
      )
      .toEqual(['API', 'Orders', 'Payments', 'Stripe', 'charges']);

    // Across levels. Web App is only on the top level, so from inside
    // Platform a connection to it is recorded in the model…
    const recordOnly = await callTool(agent, 'propose_update', {
      project: 'Shop Map',
      diagram: 'Platform',
      description: 'Orders pushes order updates to the web app',
      connect: [{ from: 'Orders', to: 'Web App', label: 'order updates' }],
    });
    expect(recordOnly.isError, recordOnly.text).toBe(false);
    const card2 = page.getByTestId('proposal');
    await expect(card2).toContainText('recorded: one end is on another diagram', {
      timeout: 10_000,
    });
    await card2.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByTestId('toast').filter({ hasText: '1 recorded' })).toBeVisible();

    // …and it can be shown here as the same component, not a copy
    const showHere = await callTool(agent, 'propose_update', {
      project: 'Shop Map',
      diagram: 'Platform',
      description: 'Show the web app next to Payments',
      add: [{ name: 'Web App' }],
      connect: [{ from: 'Payments', to: 'Web App', label: 'receipts' }],
    });
    expect(showHere.isError, showHere.text).toBe(false);
    const card3 = page.getByTestId('proposal');
    await expect(card3).toContainText('Show "Web App" here too (already on', {
      timeout: 10_000,
    });
    await card3.getByRole('button', { name: 'Apply' }).click();
    await expect(
      page.getByTestId('toast').filter({ hasText: 'Applied: 1 added, 1 connected' }),
    ).toBeVisible();

    const model = async () => {
      const res = await context.request.get(`${API_URL}/api/projects/${project.id}/model`, {
        headers: { Authorization: `Bearer ${user.accessToken}` },
      });
      return (
        (await res.json()) as {
          model: {
            components: Array<{ id: string; name: string; appearances: unknown[] }>;
            relationships: Array<{
              sourceId: string;
              targetId: string;
              description: string | null;
            }>;
          };
        }
      ).model;
    };
    // One Web App, drawn on both levels; Orders → Web App recorded with its description
    await expect
      .poll(
        async () =>
          (await model()).components
            .filter((c) => c.name === 'Web App')
            .map((c) => c.appearances.length),
        { timeout: 15_000 },
      )
      .toEqual([2]);
    const m = await model();
    const web = m.components.find((c) => c.name === 'Web App')!;
    const ordersC = m.components.find((c) => c.name === 'Orders')!;
    expect(m.relationships).toContainEqual(
      expect.objectContaining({
        sourceId: ordersC.id,
        targetId: web.id,
        description: 'order updates',
      }),
    );

    // Revoking the token cuts the agent off at once
    await page.keyboard.press('Escape');
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByLabel('Search shapes, diagrams and commands').fill('coding agent');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Revoke Claude Code (e2e)' }).click();
    await expect(
      page.getByTestId('toast').filter({ hasText: 'can no longer connect' }),
    ).toBeVisible();
    await expect(callTool(agent, 'list_projects')).rejects.toThrow();
  });

  test('an agent creates a map from Markdown, then proposes changes to it as edited Markdown', async ({
    page,
    context,
  }) => {
    const user = await registerUser(context, 'Map Drawer');
    const res = await context.request.post(`${API_URL}/api/tokens`, {
      headers: { Authorization: `Bearer ${user.accessToken}` },
      data: { name: 'Claude Code (draw-map)' },
    });
    expect(res.status()).toBe(201);
    const { token } = (await res.json()) as { token: string };
    const agent = await connectAgent(token);

    // What the draw-map skill writes
    const created = await callTool(agent, 'create_map', {
      name: 'Checkout',
      markdown: [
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
    });
    expect(created.isError, created.text).toBe(false);
    expect(created.text).toMatch(/Created "Checkout": \S+\/p\/\S+/);
    expect(created.text).toContain('- Checkout: 5 shapes, 4 connectors');

    // A project of the person's, laid out, each part as what it is
    await openProject(page, 'Checkout');
    await isConnected(page);
    const top = await getActiveElements(page);
    expect(labelsOf(top)).toEqual(
      ['API Gateway', 'Billing', 'Orders', 'REST', 'Shopper', 'order.placed', 'publishes'].sort(),
    );
    const shapeNamed = (els: typeof top, name: string) => {
      const label = els.find((e) => e.type === 'text' && e.text === name)!;
      return els.find((e) => e.id === label.containerId)!;
    };
    expect(shapeNamed(top, 'order.placed').stencil).toBe('topic');
    expect(shapeNamed(top, 'API Gateway').stencil).toBe('gateway');
    const boxes = top.filter((e) => e.type === 'rectangle' || e.type === 'portal');
    for (const a of boxes) {
      for (const b of boxes) {
        if (a === b) continue;
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        expect(apart, `${a.id} on ${b.id}`).toBe(true);
      }
    }
    // Its nested level belongs to its portal
    const portalId = top.find((e) => e.type === 'portal')!.id;
    const project = (
      (await (
        await context.request.get(`${API_URL}/api/projects`, {
          headers: { Authorization: `Bearer ${user.accessToken}` },
        })
      ).json()) as { projects: Array<{ id: string; name: string }> }
    ).projects.find((p) => p.name === 'Checkout')!;
    const orders = (await apiListDiagrams(context.request, user, project.id)).find(
      (d) => d.title === 'Orders',
    )!;
    expect((orders as unknown as { parentPortalId: string }).parentPortalId).toBe(portalId);
    expect(
      labelsOf((await apiGetDiagram(context.request, user, orders.id)).diagram?.elements ?? []),
    ).toEqual(['Orders API', 'Orders DB', 'SQL']);

    // Later: the map as it is, edited, proposed back
    const read = await callTool(agent, 'read_architecture', { project: 'Checkout' });
    const edited = read.text
      .replace(
        '- [rectangle] "Billing"',
        '- [rectangle] "Billing" (pattern: function)\n- [rectangle] "Stripe" (pattern: external-system)',
      )
      .replace('### Connections\n\n', '### Connections\n\n- "Billing" -->[charges] "Stripe"\n');
    const proposed = await callTool(agent, 'propose_map', {
      project: 'Checkout',
      description: 'Billing is a function that charges through Stripe',
      markdown: edited,
    });
    expect(proposed.isError, proposed.text).toBe(false);
    expect(proposed.text).toContain('Proposed 1 update to "Checkout"');
    expect(proposed.text).toContain('Checkout: 1 to add, 1 to restyle, 1 connection to add');

    const button = page.getByRole('button', { name: 'Proposals · 1' });
    await expect(button).toBeVisible({ timeout: 10_000 });
    await button.click();
    const card = page.getByTestId('proposal');
    await expect(card).toContainText('Billing is a function that charges through Stripe');
    await card.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByTestId('toast')).toContainText('Applied: 1 added');
    await expect
      .poll(async () => labelsOf(await getActiveElements(page)))
      .toEqual(
        [
          'API Gateway',
          'Billing',
          'Orders',
          'REST',
          'Shopper',
          'Stripe',
          'charges',
          'order.placed',
          'publishes',
        ].sort(),
      );
    const after = await getActiveElements(page);
    expect(shapeNamed(after, 'Billing').stencil).toBe('function');
    expect(shapeNamed(after, 'Stripe').stencil).toBe('external-system');

    // Proposing the same again: nothing left to do
    const again = await callTool(agent, 'propose_map', {
      project: 'Checkout',
      description: 'Again',
      markdown: edited,
    });
    expect(again.text).toContain('nothing to propose');
  });

  test('an agent renames, redraws and opens up what’s on a map, in one go', async ({
    context,
    page,
  }) => {
    const user = await registerUser(context, 'Map Redrawer');
    const res = await context.request.post(`${API_URL}/api/tokens`, {
      headers: { Authorization: `Bearer ${user.accessToken}` },
      data: { name: 'Claude Code' },
    });
    const { token } = (await res.json()) as { token: string };
    const agent = await connectAgent(token);
    const made = await callTool(agent, 'create_map', {
      name: 'Storefront',
      markdown: `# Architecture: Storefront

### Elements

- [rectangle] "Web"
- [rectangle] "Orders"
- [rectangle] "Payments"
- [rectangle] "Orders DB"

### Connections

- "Web" --> "Orders"
- "Orders" --> "Payments"
- "Orders" --> "Orders DB"
`,
    });
    expect(made.isError, made.text).toBe(false);
    await openProject(page, 'Storefront');
    await isConnected(page);
    await expect.poll(async () => (await getActiveElements(page)).length).toBeGreaterThan(6);
    const before = await getActiveElements(page);
    const shapeNamed = (els: typeof before, name: string) => {
      const label = els.find((e) => e.type === 'text' && e.text === name)!;
      return els.find((e) => e.id === label.containerId)!;
    };
    const orders = shapeNamed(before, 'Orders').id;
    const payments = shapeNamed(before, 'Payments').id;

    // As read, then: Payments has a new name, the database looks like one,
    // Orders opens, and there's a new system with things inside
    const read = await callTool(agent, 'read_architecture', { project: 'Storefront' });
    const edited =
      read.text
        .replaceAll('"Payments"', '"Payment Service"')
        .replace(
          '- [rectangle] "Orders DB"',
          '- [cylinder] "Orders DB"\n  - link: https://acme.example/orders-db',
        )
        .replace('- "Orders" --> "Orders DB"', '$&\n  - link: https://acme.example/schema')
        .replace(/- \[rectangle\] "Orders" .*\n/, '')
        .replace(
          '\n### Connections',
          '- [portal] "Orders" → drills into "Orders"\n- [portal] "Shipping" → drills into "Shipping"\n\n### Connections',
        )
        .trimEnd() +
      `
- "Orders" -->[books] "Shipping"

## Orders

### Elements

- [rectangle] "Orders API"
- [queue] "Fulfilment Jobs"
  - link: "Shipping" › "UPS"

### Connections

- "Orders API" --> "Fulfilment Jobs"

## Shipping

### Elements

- [rectangle] "Labels"
  - link: "Storefront" › "Payment Service"
- [rectangle] "UPS" (pattern: external-system)

### Connections

- "Labels" --> "UPS"
`;
    const proposed = await callTool(agent, 'propose_map', {
      project: 'Storefront',
      description: 'Orders and shipping, opened up',
      markdown: edited,
      renamed: [{ component: 'Payments', to: 'Payment Service' }],
    });
    expect(proposed.isError, proposed.text).toBe(false);
    expect(proposed.text).toContain(
      'Storefront: 1 to add, 1 to rename, 2 to restyle, 2 links to change, 1 connection to add',
    );
    expect(proposed.text).not.toContain('Notes:');

    await page.getByRole('button', { name: 'Proposals · 1' }).click();
    const card = page.getByTestId('proposal');
    await expect(card).toContainText('Add "Shipping" (nested system)');
    await expect(card).toContainText('With 2 shapes inside: Labels, UPSOpensPayments');
    await expect(card).toContainText('Fulfilment JobsOpensShipping › UPS');
    await expect(card).toContainText('Rename "Payments" to "Payment Service"');
    await expect(card).toContainText('Draw "Orders DB" as a datastore');
    await expect(card).toContainText('Draw "Orders" as a nested system');
    await expect(card).toContainText('Link "Orders DB"');
    await expect(card).toContainText('acme.example/orders-db');
    await expect(card).toContainText('Link "Orders → Orders DB"');
    await card.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByTestId('toast')).toContainText('Applied: 1 added');

    const after = await getActiveElements(page);
    const byId = (id: string) => after.find((e) => e.id === id)!;
    // The same shapes, changed: not others in their place
    expect(shapeNamed(after, 'Payment Service').id).toBe(payments);
    expect(shapeNamed(after, 'Orders DB').type).toBe('cylinder');
    expect(byId(orders).type).toBe('portal');
    await expect(page.getByTestId('link-badge')).toHaveCount(2);

    // What's inside is on the server, for the agent to read back
    await expect
      .poll(
        async () => (await callTool(agent, 'read_architecture', { project: 'Storefront' })).text,
      )
      .toMatch(/"Labels" --> "UPS"/);
    const again = await callTool(agent, 'propose_map', {
      project: 'Storefront',
      description: 'Again',
      markdown: edited,
    });
    expect(again.text).toContain('nothing to propose');
    // Links out of the new systems too: to the rest of the map, and to each other
    const now = await callTool(agent, 'read_architecture', { project: 'Storefront' });
    expect(now.text).toMatch(/"Labels"[^\n]*\n\s*- link: "Storefront" › "Payment Service"/);
    expect(now.text).toMatch(/"Fulfilment Jobs"[^\n]*\n\s*- link: "Shipping" › "UPS"/);

    // And it opens
    await page.getByRole('button', { name: 'Close proposals' }).click();
    const spot = await screenCenterOf(page, byId(orders));
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
    await page.mouse.dblclick(spot.x, spot.y);
    await expect
      .poll(async () => labelsOf(await getActiveElements(page)))
      .toEqual(['Fulfilment Jobs', 'Orders API']);
    // …with the link going on, to the shape on the other new system
    await page.getByTestId('link-badge').click();
    await expect
      .poll(async () => labelsOf(await getActiveElements(page)))
      .toEqual(['Labels', 'UPS']);
  });

  test('an agent formats names, writes under them and changes labels, reviewed and applied', async ({
    context,
    page,
  }) => {
    const user = await registerUser(context, 'Copy Editor');
    const res = await context.request.post(`${API_URL}/api/tokens`, {
      headers: { Authorization: `Bearer ${user.accessToken}` },
      data: { name: 'Claude Code' },
    });
    const { token } = (await res.json()) as { token: string };
    const agent = await connectAgent(token);
    const made = await callTool(agent, 'create_map', {
      name: 'Shop',
      markdown: `# Architecture: Shop

### Elements

- [rectangle] "Orders API"
  - text: • takes orders
- [cylinder] "Orders DB"
- [rectangle] "Web"
- [portal] "Billing v1"

### Connections

- "Orders API" -->[SQL] "Orders DB"
- "Web" --> "Orders API"
`,
    });
    expect(made.isError, made.text).toBe(false);
    await openProject(page, 'Shop');
    await isConnected(page);
    await expect.poll(async () => (await getActiveElements(page)).length).toBeGreaterThan(6);
    const before = await getActiveElements(page);

    const proposed = await callTool(agent, 'propose_update', {
      project: 'Shop',
      description: 'Say more',
      rename: [
        { component: 'Orders API', to: '**Orders** API' },
        { component: 'Billing v1', to: 'Billing `v1`' },
      ],
      relabel: [
        { component: 'Orders API', text: '- takes [orders](https://acme.example/o)\n- `ships`' },
        { from: 'Orders API', to: 'Orders DB', text: 'reads, *writes*' },
        { from: 'Web', to: 'Orders API', text: 'HTTPS' },
      ],
    });
    expect(proposed.isError, proposed.text).toBe(false);
    expect(proposed.text).toContain('2 to rename, 3 labels to change');

    await page.getByRole('button', { name: 'Proposals · 1' }).click();
    const card = page.getByTestId('proposal');
    await expect(card).toContainText('Format "Billing v1" as "Billing v1"');
    await expect(card.locator('code', { hasText: 'v1' })).toBeVisible();
    await expect(card).toContainText('Format "Orders API" as "Orders API"');
    await expect(card.locator('strong', { hasText: 'Orders' })).toBeVisible();
    await expect(card).toContainText('takes orders (acme.example/o)');
    await expect(card).toContainText('Label "Orders API → Orders DB": "reads, writes"');
    await expect(card).toContainText('Label "Web → Orders API": "HTTPS"');
    await card.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByTestId('toast')).toContainText('Applied');

    // The same shapes and connectors, saying something else
    const after = await getActiveElements(page);
    const ids = (els: typeof before, type: string) =>
      els
        .filter((e) => e.type === type)
        .map((e) => e.id)
        .sort();
    for (const type of ['rectangle', 'cylinder', 'portal', 'arrow'])
      expect(ids(after, type)).toEqual(ids(before, type));
    expect(labelsOf(after)).toEqual(
      expect.arrayContaining(['Orders API\n• takes orders\n• ships', 'reads, writes', 'HTTPS']),
    );
    const read = () => callTool(agent, 'read_architecture', { project: 'Shop' });
    await expect.poll(async () => (await read()).text).toContain('- [rectangle] "**Orders** API"');
    const { text } = await read();
    expect(text).toContain(
      '  - text: • takes [orders](https://acme.example/o)\n  - text: • `ships`',
    );
    expect(text).toContain('- "Orders API" -->[reads, *writes*] "Orders DB"');
    expect(text).toContain('- [portal] "Billing `v1`"');

    // The same again changes nothing
    const again = await callTool(agent, 'propose_map', {
      project: 'Shop',
      description: 'Again',
      markdown: text,
    });
    expect(again.text).toContain('nothing to propose');
  });

  test('an agent changes a board, moves its cards and adds a table, reviewed and applied', async ({
    context,
    page,
  }) => {
    const user = await registerUser(context, 'Board Keeper');
    const res = await context.request.post(`${API_URL}/api/tokens`, {
      headers: { Authorization: `Bearer ${user.accessToken}` },
      data: { name: 'Claude Code' },
    });
    const { token } = (await res.json()) as { token: string };
    const agent = await connectAgent(token);
    const made = await callTool(agent, 'create_map', {
      name: 'Delivery',
      markdown: `# Architecture: Delivery

### Elements

- [table] "Team · Doing · Done"
  | Team | Doing | Done |
  | --- | --- | --- |
  | Core |  |  |
  | Web |  |  |
  - in "Core", "Doing": "Refunds", "Taxes"
- [rectangle] "Refunds"
- [rectangle] "Taxes"
- [rectangle] "API"

### Connections

- "API" --> "Team · Doing · Done" › "Web"
`,
    });
    expect(made.isError, made.text).toBe(false);
    await openProject(page, 'Delivery');
    await isConnected(page);
    await expect.poll(async () => (await getActiveElements(page)).length).toBeGreaterThan(6);
    const read = async () =>
      (await callTool(agent, 'read_architecture', { project: 'Delivery' })).text;

    // As read, then: a team more, a card done, and what Web is doing in bold
    const edited = (await read())
      .replace('| Web |  |  |', '| Mobile |  |  |\n  | Web | **Search** |  |')
      .replace(/- in "Core", "Doing": .*/, '- in "Core", "Doing": "Taxes"\n  - in "Core", "Done": "Refunds"\n  - style: striped\n  - style row "Web": fill: light red, text: #123456\n  - widths: "Team" 260'); // prettier-ignore
    const first = await callTool(agent, 'propose_map', {
      project: 'Delivery',
      description: 'This week on the board',
      markdown: edited,
    });
    expect(first.isError, first.text).toBe(false);
    expect(first.text).toContain('Delivery: 1 table to change');

    await page.getByRole('button', { name: 'Proposals · 1' }).click();
    const card = page.getByTestId('proposal');
    await expect(card).toContainText('Change the table "Team · Doing · Done"');
    await expect(card).toContainText('Mobile');
    await expect(card).toContainText('"Refunds" in "Core", "Done"');
    await expect(card).toContainText('row "Web": light red fill, #123456 text');
    await expect(card).toContainText(/column "Team" 260 wide \(now \d+\)/);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/agent-1.png` });
    await card.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByTestId('toast')).toContainText('Applied');
    await expect.poll(read).toContain('| Web | **Search** |  |');
    expect(await read()).toContain('- in "Core", "Done": "Refunds"');
    expect(await read()).toContain(
      '- style: striped\n  - style row "Web": fill: light red, text: #123456',
    );
    const again = await callTool(agent, 'propose_map', {
      project: 'Delivery',
      description: 'Again',
      markdown: edited,
    });
    expect(again.text).toContain('nothing to propose');

    // Then a table of its own, joined to a row of the board
    const second = await callTool(agent, 'propose_update', {
      project: 'Delivery',
      description: 'Who leads each team',
      add: [{ name: 'Pager' }],
      tables: [
        {
          markdown:
            '| Lead | On call |\n| --- | --- |\n| Ada |  |\n| Grace | Weekends |\n- style row 1: fill: light blue\n- in "Ada", "On call": "Pager"',
        },
      ],
      connect: [
        { from: 'Lead · On call', fromRow: 'Ada', to: 'Team · Doing · Done', toRow: 'Mobile' },
      ],
    });
    expect(second.isError, second.text).toBe(false);
    await expect(card).toContainText('Lead · On call');
    await expect(card).toContainText('In its cells: Pager');
    await expect(card.locator('td').first()).toHaveCSS('background-color', 'rgb(165, 216, 255)');
    await expect(card).toContainText('"Lead · On call" › "Ada"');
    await expect(card).toContainText('"Team · Doing · Done" › "Mobile"');
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/agent-2.png` });
    await card.getByRole('button', { name: 'Apply' }).click();
    await expect.poll(read).toContain('- in "Ada", "On call": "Pager"');
    expect(await read()).toContain('- style row 1: fill: light blue');
    expect(await read()).toContain(
      '- "Lead · On call" › "Ada" --> "Team · Doing · Done" › "Mobile"',
    );
    if (process.env.SHOT) {
      await page.getByRole('button', { name: 'Close proposals' }).click();
      await page.keyboard.press('Shift+1');
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${process.env.SHOT}/agent-3.png` });
    }

    // Each is one step to take back
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(read).not.toContain('Pager');
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(read).toContain('- in "Core", "Doing": "Refunds", "Taxes"');
    expect(await read()).not.toContain('Mobile');
  });

  test('an agent creates at most 20 maps a day', async ({ context }) => {
    const user = await registerUser(context, 'Busy Agent Owner');
    const res = await context.request.post(`${API_URL}/api/tokens`, {
      headers: { Authorization: `Bearer ${user.accessToken}` },
      data: { name: 'Looping agent' },
    });
    const { token } = (await res.json()) as { token: string };
    // 19 made by agents in the last day, one the day before (no longer counted)
    runSql(
      `INSERT INTO projects (id, name, owner_id, created_by_agent, created_at)
       SELECT 'seed-' || g || '-' || u.id, 'Earlier map ' || g, u.id, 'Earlier agent',
              CASE WHEN g = 0 THEN now() - interval '25 hours' ELSE now() - interval '1 hour' END
       FROM users u, generate_series(0, 19) g WHERE u.email = $1`,
      [user.email],
    );
    const agent = await connectAgent(token);
    const markdown = '# Architecture: One\n\n### Elements\n\n- [rectangle] "API"\n';
    const twentieth = await callTool(agent, 'create_map', { name: 'Twentieth', markdown });
    expect(twentieth.isError, twentieth.text).toBe(false);
    const more = await callTool(agent, 'create_map', { name: 'One too many', markdown });
    expect(more.isError).toBe(true);
    expect(more.text).toContain('have created 20 maps in the last 24 hours');
    expect(more.text).toMatch(/after \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/);
    // Proposing changes to a map is still open
    const proposed = await callTool(agent, 'propose_map', {
      project: 'Twentieth',
      description: 'Add a database',
      markdown: `${markdown}- [cylinder] "API DB"\n`,
    });
    expect(proposed.isError, proposed.text).toBe(false);
    const list = (await (
      await context.request.get(`${API_URL}/api/projects`, {
        headers: { Authorization: `Bearer ${user.accessToken}` },
      })
    ).json()) as { projects: Array<{ name: string }> };
    expect(list.projects.map((p) => p.name)).not.toContain('One too many');
  });

  test('a viewer’s agent can read the map but not propose changes', async ({ browser }) => {
    const { ctxA, ctxB, guest, owner, project } = await twoPeople(browser, 'viewer');
    const res = await ctxB.request.post(`${API_URL}/api/tokens`, {
      headers: { Authorization: `Bearer ${guest.accessToken}` },
      data: { name: 'Viewer agent' },
    });
    expect(res.status()).toBe(201);
    const { token } = (await res.json()) as { token: string };

    const agent = await connectAgent(token);
    const read = await callTool(agent, 'read_architecture', { project: project.id });
    expect(read.isError).toBe(false);
    const proposed = await callTool(agent, 'propose_update', {
      project: project.id,
      description: 'Add a cache',
      add: [{ name: 'Redis', kind: 'datastore' }],
    });
    expect(proposed.isError).toBe(true);
    expect(proposed.text).toContain('but not change it');

    // Nothing reached the review queue
    const list = await ctxA.request.get(`${API_URL}/api/projects/${project.id}/proposals`, {
      headers: { Authorization: `Bearer ${owner.accessToken}` },
    });
    expect(((await list.json()) as { proposals: unknown[] }).proposals).toEqual([]);

    await ctxA.close();
    await ctxB.close();
  });

  test('the endpoint refuses requests without a valid token', async ({ request }) => {
    const res = await request.post(`${API_URL}/api/mcp`, {
      headers: { Accept: 'application/json, text/event-stream' },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    });
    expect(res.status()).toBe(401);
    expect(res.headers()['www-authenticate']).toContain('Bearer');
    const wrong = await request.post(`${API_URL}/api/mcp`, {
      headers: {
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer mdw_${'x'.repeat(43)}`,
      },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    });
    expect(wrong.status()).toBe(401);
  });
});
