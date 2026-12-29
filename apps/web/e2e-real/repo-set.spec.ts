import { test, expect, type Page } from '@playwright/test';
import { GITHUB_URL } from '../playwright.real.config';
import {
  API_URL,
  apiCreateProject,
  connectGitHub,
  getActiveElements,
  openProject,
  registerUser,
  screenCenterOf,
} from './helpers';
import { fromMore } from '../e2e/helpers/topBar';

type El = Awaited<ReturnType<typeof getActiveElements>>[number];
const pkg = (o: Record<string, unknown>) => JSON.stringify(o, null, 2);

/** Three services in three repositories, as a small company has them. */
function repositories(ledgerConsumes = false): Record<string, Record<string, string>> {
  return {
    orders: {
      'package.json': pkg({ name: 'orders', scripts: { start: 'node .' } }),
      'docker-compose.yml': `services:
  orders:
    build: .
    environment:
      DATABASE_URL: postgres://app:s3cret@db:5432/orders
      KAFKA_BROKERS: kafka:9092
      ORDERS_PRODUCER_TOPIC: order-placed
      LEDGER_URL: http://ledger:8080
  db:
    image: postgres:16
  kafka:
    image: bitnami/kafka:3.7
`,
    },
    billing: {
      'package.json': pkg({
        name: '@acme/billing',
        scripts: { start: 'node .' },
        dependencies: { '@acme/ledger-client': '^3', kafkajs: '^2' },
      }),
      '.env.example': 'KAFKA_BROKERS=kafka:9092\nORDERS_CONSUMER_TOPIC=order-placed\n',
    },
    ledger: {
      'package.json': pkg({
        name: 'ledger',
        private: true,
        workspaces: ['packages/*', 'services/*'],
      }),
      'packages/client/package.json': pkg({ name: '@acme/ledger-client' }),
      'services/api/package.json': pkg({ name: 'ledger-api', scripts: { start: 'node .' } }),
      'docker-compose.yml': `services:
  ledger:
    build: ./services/api
    environment:
      DATABASE_URL: postgres://ledger@ledger-db:5432/ledger
${ledgerConsumes ? '      KAFKA_BROKERS: kafka:9092\n      ORDERS_CONSUMER_TOPIC: order-placed\n' : ''}  ledger-db:
    image: postgres:16
`,
    },
  };
}

const labels = (els: El[], diagramId?: string) => {
  const text = new Map(
    els.filter((e) => e.type === 'text').map((e) => [e.containerId as string, e.text as string]),
  );
  return els
    .filter(
      (e) => e.type !== 'text' && e.type !== 'arrow' && (!diagramId || e.diagramId === diagramId),
    )
    .map((e) => (e.type === 'portal' ? `⧉ ${e.label}` : text.get(e.id)))
    .sort();
};
const arrows = (els: El[]) => {
  const name = (id: string) => {
    const el = els.find((e) => e.id === id);
    if (el?.type === 'portal') return `⧉ ${el.label}`;
    return els.find((e) => e.type === 'text' && e.containerId === id)?.text;
  };
  return els
    .filter((e) => e.type === 'arrow')
    .map(
      (a) =>
        `${name((a.startBinding as { elementId: string }).elementId)} -${
          els.find((e) => e.type === 'text' && e.containerId === a.id)?.text ?? ''
        }-> ${name((a.endBinding as { elementId: string }).elementId)}`,
    )
    .sort();
};

async function openCodeDialog(page: Page) {
  await fromMore(page, 'Map a repository…');
  await expect(page.getByTestId('repo-dialog')).toBeVisible();
}

test('a map of several repositories: where they meet at the top, each one inside, kept in line with all of them', async ({
  page,
  context,
}) => {
  const org = `acme-${Date.now().toString(36)}`;
  const publish = async (name: string, files: Record<string, string>, archived = false) =>
    expect(
      (
        await context.request.post(`${GITHUB_URL}/__test/repo`, {
          data: {
            repo: `${org}/${name}`,
            archived,
            trees: { HEAD: Object.keys(files), main: Object.keys(files) },
            contents: { HEAD: files, main: files },
          },
        })
      ).status(),
    ).toBe(200);
  for (const [name, files] of Object.entries(repositories())) await publish(name, files);
  await publish('old-website', { 'package.json': pkg({ name: 'old-website' }) }, true);

  const user = await registerUser(context, 'Platform Lead');
  const project = await apiCreateProject(context.request, user, 'Acme');
  await connectGitHub(context.request, user);
  await openProject(page, 'Acme');

  // ── Pick the organization's repositories (the archived one stays out)
  await openCodeDialog(page);
  await page.getByRole('button', { name: 'Several' }).click();
  const picker = page.getByTestId('repo-set-picker');
  await picker.getByLabel('Organization').fill(org);
  await picker.getByRole('button', { name: 'List its repositories' }).click();
  await expect(picker).toContainText(`4 repositories of ${org} · 3 picked`);
  await expect(picker.getByRole('checkbox', { name: `${org}/old-website` })).not.toBeChecked();
  await picker.getByRole('button', { name: 'Map 3 repositories' }).click();
  await expect(
    page.getByTestId('toast').filter({ hasText: `Mapped ${org} (3 repositories)` }),
  ).toBeVisible({
    timeout: 15_000,
  });

  // The top level: a level per repository, where they meet, how they call each other
  const top = await getActiveElements(page);
  expect(labels(top)).toEqual(['order-placed (Kafka topic)', '⧉ billing', '⧉ ledger', '⧉ orders']);
  // Where they meet is drawn as what it is: Kafka keeps a log
  const topicLabel = top.find((e) => e.type === 'text' && e.text === 'order-placed (Kafka topic)')!;
  expect(top.find((e) => e.id === topicLabel.containerId)).toMatchObject({
    type: 'rectangle',
    stencil: 'event-log',
  });
  expect(arrows(top)).toEqual([
    'order-placed (Kafka topic) -consumed by-> ⧉ billing',
    '⧉ billing -uses-> ⧉ ledger',
    '⧉ orders -calls-> ⧉ ledger',
    '⧉ orders -publishes-> order-placed (Kafka topic)',
  ]);

  // Each repository's box opens it on the GitHub it's from (here, the company's own)
  const boxes = top.filter((e) => e.type === 'portal');
  expect(boxes.map((e) => e.link).sort()).toEqual([
    `${GITHUB_URL}/${org}/billing`,
    `${GITHUB_URL}/${org}/ledger`,
    `${GITHUB_URL}/${org}/orders`,
  ]);
  await expect(page.locator(`a[href="${GITHUB_URL}/${org}/ledger"]`)).toBeVisible();

  // Inside orders: its own map, with the topic and the ledger service it calls
  const ordersRepo = top.find((e) => e.type === 'portal' && e.label === 'orders')!;
  const at = await screenCenterOf(page, ordersRepo);
  await page.mouse.dblclick(at.x, at.y);
  await expect
    .poll(async () => labels(await getActiveElements(page)))
    .toEqual([
      'ledger › ledger-api',
      'order-placed (Kafka topic)',
      'orders (PostgreSQL database)',
      '⧉ orders',
    ]);
  const inside = await getActiveElements(page);
  const service = inside.find((e) => e.type === 'portal' && e.label === 'orders')!;
  expect(service).toMatchObject({
    codePath: '.',
    githubLink: { owner: org, repo: 'orders', path: '' },
  });
  const serviceAt = await screenCenterOf(page, service);
  await page.mouse.click(serviceAt.x, serviceAt.y);
  await expect(page.getByRole('link', { name: 'Open on GitHub' })).toHaveAttribute(
    'href',
    new RegExp(`^${GITHUB_URL}/${org}/orders`),
  );
  expect(arrows(inside)).toEqual([
    '⧉ orders -calls-> ledger › ledger-api',
    '⧉ orders -publishes-> order-placed (Kafka topic)',
    '⧉ orders -reads/writes-> orders (PostgreSQL database)',
  ]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Alt+ArrowUp');

  // Saved with the project: all three, each one's own model, those that can be pushed to
  const saved = (await (
    await context.request.get(`${API_URL}/api/projects/${project.id}`, {
      headers: { Authorization: `Bearer ${user.accessToken}` },
    })
  ).json()) as {
    project: {
      repoSource: {
        repos: Array<{ owner: string; repo: string }>;
        repoModels: Record<string, unknown>;
        pushRepos?: string[];
      };
    };
  };
  expect(saved.project.repoSource.repos.map((r) => r.repo)).toEqual([
    'orders',
    'billing',
    'ledger',
  ]);
  expect(Object.keys(saved.project.repoSource.repoModels).sort()).toEqual([
    `${org}/billing`,
    `${org}/ledger`,
    `${org}/orders`,
  ]);
  expect(saved.project.repoSource.pushRepos).toHaveLength(3);
  expect(JSON.stringify(saved)).not.toContain('s3cret');

  // ── Later: ledger starts consuming the topic orders publishes
  await publish('ledger', repositories(true).ledger);
  await openCodeDialog(page);
  await expect(page.getByTestId('repo-linked')).toContainText(
    `Mapped from ${org} (3 repositories)`,
  );
  await page.getByRole('button', { name: 'Check against the code' }).click();
  const items = page.getByTestId('drift-item');
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText(
    'ledger › ledger-api now consumes order-placed (Kafka topic)',
  );
  await items.first().getByRole('button', { name: 'Connect' }).click();
  await expect(items.first()).toContainText('Done ✓');

  // Drawn where the ledger service is, and where the repositories meet
  await page.getByRole('button', { name: 'Close' }).click();
  expect(arrows(await getActiveElements(page))).toContain(
    'order-placed (Kafka topic) -consumed by-> ⧉ ledger',
  );
});
