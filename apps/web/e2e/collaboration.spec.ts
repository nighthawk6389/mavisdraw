import { test, expect } from '@playwright/test';
import { mockAuthAndOpenEditor, TEST_PROJECT } from './helpers/auth';
import { choose } from './helpers/select';

test.describe('Collaboration UI', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('the editor opens for a signed-in user, not live without a collaboration server', async ({
    page,
  }) => {
    await expect(page.locator('canvas').first()).toBeVisible();
    await expect(page.getByText('Root Diagram').first()).toBeVisible();
    // No presence indicator: nobody is connected live
    await expect(page.locator('[title="Connected"]')).toHaveCount(0);
  });

  test('the Share dialog creates a link to copy, says when it expires, and lists it until revoked', async ({
    page,
  }) => {
    const permissions: Array<Record<string, unknown>> = [];
    let created: unknown = null;
    await page.route(`**/api/projects/${TEST_PROJECT.id}/permissions`, (route) =>
      route.fulfill({ status: 200, json: { permissions } }),
    );
    await page.route(`**/api/projects/${TEST_PROJECT.id}/invites`, (route) =>
      route.fulfill({ status: 200, json: { invites: [] } }),
    );
    await page.route(`**/api/projects/${TEST_PROJECT.id}/share`, (route) => {
      created = route.request().postDataJSON();
      const expiresAt = new Date(Date.now() + 7 * 24 * 3600_000 - 60_000).toISOString();
      const share = { id: 'perm-1', shareToken: 'tok-0123456789abcdef', role: 'editor', expiresAt };
      permissions.push({ ...share, userId: null, email: null, name: null, createdAt: '' });
      return route.fulfill({
        status: 201,
        json: { share: { ...share, projectId: TEST_PROJECT.id } },
      });
    });
    await page.route('**/api/permissions/perm-1', (route) => {
      permissions.splice(0);
      return route.fulfill({ status: 200, json: { message: 'Permission revoked' } });
    });

    await page.getByRole('button', { name: 'Share' }).click();
    await expect(page.getByRole('heading', { name: 'Share Project' })).toBeVisible();
    await choose(page.getByRole('combobox', { name: 'Link role' }), 'Can edit');
    // Links last a month unless chosen otherwise
    const lifetime = page.getByRole('combobox', { name: 'Link expires' });
    await expect(lifetime).toHaveText('Expires in 30 days');
    await choose(lifetime, 'Expires in 7 days');
    await page.getByRole('button', { name: 'Create Link' }).click();

    const origin = new URL(page.url()).origin;
    await expect(page.locator('input[readonly]')).toHaveValue(
      `${origin}/share/tok-0123456789abcdef`,
    );
    expect(created).toEqual({ role: 'editor', expiresInDays: 7 });
    await expect(page.getByText('Link (editor)')).toBeVisible();
    await expect(page.getByTestId('share-link-item')).toContainText('Expires in 7 days');
    await expect(page.getByText('...89abcdef')).toBeVisible();

    await page.getByRole('button', { name: 'Revoke' }).click();
    await expect(page.getByText('Link (editor)')).toHaveCount(0);
  });
});

test.describe('Collaboration Components Structure', () => {
  test('a teammate’s selection border turns with a turned shape', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    const canvas = page.locator('canvas').nth(1);
    const b = (await canvas.boundingBox())!;
    await page.keyboard.press('r');
    await page.mouse.move(b.x + 200, b.y + 200);
    await page.mouse.down();
    await page.mouse.move(b.x + 400, b.y + 300, { steps: 6 });
    await page.mouse.up();
    await page.keyboard.press('Escape');
    await page.mouse.move(b.x + 700, b.y + 500);
    // Turned an eighth, and selected by a teammate
    const box = await page.evaluate(async () => {
      const { useElementsStore } = await import('/src/stores/elementsStore.ts');
      const { useCollaborationStore } = await import('/src/stores/collaborationStore.ts');
      const { useDiagramStore } = await import('/src/stores/diagramStore.ts');
      const el = Array.from(useElementsStore.getState().elements.values()).find(
        (e) => e.type === 'rectangle' && !e.isDeleted,
      )!;
      useElementsStore.getState().updateElement(el.id, { angle: Math.PI / 4 });
      const teammate = {
        id: 'teammate',
        name: 'Ana',
        color: '#e03131',
        cursor: null,
        selectedElementIds: [el.id],
        viewport: null,
        diagramId: useDiagramStore.getState().activeDiagramId,
        editingElementId: null,
      };
      // In the room for the rest of the test (there's no server here to say so)
      const stay = () => {
        if (!useCollaborationStore.getState().connectedUsers.some((u) => u.id === teammate.id)) {
          useCollaborationStore.setState({ connectedUsers: [teammate] });
        }
      };
      useCollaborationStore.subscribe(stay);
      stay();
      return { x: el.x, y: el.y, width: el.width, height: el.height };
    });
    // Red pixels on the overlay around a point (canvas units are CSS pixels here)
    const redAround = (x: number, y: number) =>
      page.evaluate(
        ([px, py]) => {
          const c = document.querySelectorAll('canvas')[1] as HTMLCanvasElement;
          const r = c.width / c.clientWidth;
          const d = c
            .getContext('2d')!
            .getImageData(Math.round((px - 3) * r), Math.round((py - 3) * r), 6 * r, 6 * r).data;
          let red = 0;
          for (let i = 0; i < d.length; i += 4) {
            if (d[i] > 150 && d[i + 1] < 120 && d[i + 3] > 80) red++;
          }
          return red;
        },
        [x, y],
      );
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const above = box.height / 2 + 4;
    // The middle of the border's top edge, turned with the shape...
    const turn = Math.SQRT1_2;
    await expect.poll(() => redAround(cx + above * turn, cy - above * turn)).toBeGreaterThan(0);
    // ...and nothing where an upright border's would be
    expect(await redAround(cx, cy - above)).toBe(0);
  });

  test('CursorOverlay renders nothing when no remote cursors', async ({ page }) => {
    await mockAuthAndOpenEditor(page);

    // The CursorOverlay renders an absolute div with these classes only when
    // there are remote cursors. Use a more specific selector to avoid matching
    // toolbar tooltips that share pointer-events-none + z-50.
    const cursorOverlay = page.locator('canvas.pointer-events-none.z-50');
    const count = await cursorOverlay.count();
    // Should be 0 since no collaboration is active
    expect(count).toBe(0);
  });

  test('PresenceAvatars not visible when not connected', async ({ page }) => {
    await mockAuthAndOpenEditor(page);

    // The presence dot indicator should not be visible
    const greenDot = page.locator('[title="Connected"]');
    const count = await greenDot.count();
    expect(count).toBe(0);
  });
});
