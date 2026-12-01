import { test, expect, type Page } from '@playwright/test';
import { interactiveCanvas, twoPeople } from './helpers';

const activeDiagram = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__?: { getActiveDiagramId: () => string } }
    ).__MAVISDRAW__?.getActiveDiagramId(),
  );

async function pasteMermaid(page: Page, text: string) {
  const box = (await interactiveCanvas(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate((t) => {
    const data = new DataTransfer();
    data.setData('text/plain', t);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, text);
}

/** Open a level by its title, as the diagram tree or a portal would. */
const openLevel = (page: Page, title: string) =>
  page.evaluate(async (name) => {
    const { useDiagramStore } = await import('/src/stores/diagramStore.ts');
    const store = useDiagramStore.getState();
    const level = Array.from(store.diagrams.values()).find((d) => d.title === name)!;
    store.navigateToDiagram(level.id);
    return level.id;
  }, title);

const following = (page: Page) =>
  page.evaluate(async () => {
    const { useCollaborationStore } = await import('/src/stores/collaborationStore.ts');
    return useCollaborationStore.getState().followingUserId;
  });

test('following someone follows them into a nested level and back out', async ({ browser }) => {
  const { ctxA, ctxB, a, b } = await twoPeople(browser, 'editor', {
    owner: 'Olivia Owner',
    guest: 'Eddie Editor',
  });
  await pasteMermaid(
    a,
    [
      'flowchart LR',
      '  client[Mobile App] --> gw',
      '  subgraph platform [Platform]',
      '    gw[Gateway] --> svc[Orders]',
      '  end',
      '  subgraph storage [Storage]',
      '    db[(Postgres)]',
      '  end',
    ].join('\n'),
  );
  await expect(a.getByTestId('toast').filter({ hasText: 'nested diagram' })).toBeVisible();
  const root = await activeDiagram(a);

  // Eddie follows Olivia from her avatar
  const follow = b.getByRole('button', { name: 'Follow Olivia Owner' });
  await follow.click();
  await expect(b.getByRole('button', { name: 'Unfollow Olivia Owner' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // She goes into Platform: so does he, still following her
  const platform = await openLevel(a, 'Platform');
  await expect.poll(() => activeDiagram(b), { timeout: 15_000 }).toBe(platform);
  await expect(b.getByRole('button', { name: 'Unfollow Olivia Owner' })).toBeVisible({
    timeout: 15_000,
  });

  // ...and back out to the top
  await a.evaluate(async () => {
    const { useDiagramStore } = await import('/src/stores/diagramStore.ts');
    useDiagramStore.getState().navigateToRoot();
  });
  await expect.poll(() => activeDiagram(b), { timeout: 15_000 }).toBe(root);

  // Going somewhere on his own stops it
  await expect(b.getByRole('button', { name: 'Unfollow Olivia Owner' })).toBeVisible({
    timeout: 15_000,
  });
  await openLevel(b, 'Storage');
  await expect.poll(() => following(b)).toBeNull();

  await ctxA.close();
  await ctxB.close();
});
