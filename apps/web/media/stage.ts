import { createHmac } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  expect,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
} from '@playwright/test';
import {
  API_URL,
  apiCreateProject,
  connectGitHub,
  getActiveElements,
  isConnected,
  openProject,
  registerUser,
  screenCenterOf,
  shareLink,
  type TestUser,
} from '../e2e-real/helpers';
import { fromMore } from '../e2e/helpers/topBar';
import { GITHUB_APP_WEBHOOK_SECRET, GITHUB_URL } from '../playwright.real.config';
import { after, before } from './ferry-repo';

/** Setting up the app for its pictures: people, their look and theme, and the maps. */

const here = path.dirname(fileURLToPath(import.meta.url));
export const media = (...parts: string[]) => path.join(here, ...parts);
export const OUT = process.env.MEDIA_OUT ?? media('out');

export interface Person {
  context: BrowserContext;
  user: TestUser;
  page: Page;
}

export interface Scene {
  width?: number;
  height?: number;
  scale?: number;
  theme?: 'light' | 'dark';
  look?: 'paper' | 'board';
  /** On a phone: its screen, touch and browser. */
  phone?: Pick<BrowserContextOptions, 'viewport' | 'userAgent' | 'isMobile' | 'hasTouch'>;
}

/** The size of the window in the film. */
export const FILM: Scene = { width: 1280, height: 720, scale: 1.5 };

/** Someone with an account, signed in on their own browser. */
export async function person(browser: Browser, name: string, scene: Scene = {}): Promise<Person> {
  const { width = 1120, height = 700, scale = 2, theme = 'light', look = 'board', phone } = scene;
  const context = await browser.newContext({
    baseURL: `http://localhost:${process.env.E2E_WEB_PORT ?? '3100'}`,
    viewport: { width, height },
    deviceScaleFactor: scale,
    colorScheme: theme,
    ...phone,
  });
  const user = await registerUser(context, name);
  await context.request.patch(`${API_URL}/api/auth/me/preferences`, {
    headers: { Authorization: `Bearer ${user.accessToken}` },
    data: { canvasStyle: look },
  });
  await context.addInitScript((t) => localStorage.setItem('mavisdraw_theme', t), theme);
  return { context, user, page: await context.newPage() };
}

/** A new project made from a map file, open in the editor. */
export async function openMap(who: Person, name: string, file: string) {
  const project = await apiCreateProject(who.context.request, who.user, name);
  await who.page.goto(`/p/${project.id}`);
  await who.page.locator('canvas').first().waitFor();
  await who.page.locator('#import-file-input').setInputFiles(file);
  await who.page.getByTestId('toast').first().waitFor();
  return project;
}

/** Wait for the messages at the bottom to go. */
export async function clearToasts(page: Page) {
  for (const close of await page
    .getByTestId('toast')
    .getByRole('button', { name: /close|dismiss/i })
    .all())
    await close.click().catch(() => {});
  await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 15_000 });
}

/** Where a shape is on screen, by the words on it. */
export async function at(page: Page, label: string) {
  const elements = await getActiveElements(page);
  const words = elements.find((e) => e.type === 'text' && e.text === label && e.containerId);
  const shape =
    elements.find((e) => e.label === label) ??
    elements.find((e) => e.id === words?.containerId) ??
    elements.find((e) => e.text === label);
  if (!shape) throw new Error(`no “${label}” on this level`);
  return screenCenterOf(page, shape);
}

const REPO = 'northsea/ferry-tickets';

/** The ferry system's repository on GitHub, and the dialog that maps it open with it found. */
export async function readyToMap({ page, context, user }: Person) {
  const changed = Object.keys(after).filter((p) => after[p] !== before[p]);
  await context.request.post(`${GITHUB_URL}/__test/repo`, {
    data: {
      repo: REPO,
      trees: Object.fromEntries(['HEAD', 'main', 'base'].map((r) => [r, Object.keys(before)])),
      contents: { HEAD: before, main: before, base: before, head: after },
      pulls: {
        128: changed.map((p) => ({ filename: p, status: p in before ? 'modified' : 'added' })),
      },
    },
  });
  await connectGitHub(context.request, user);
  await apiCreateProject(context.request, user, 'Ferry tickets');
  await openProject(page, 'Ferry tickets');
  await fromMore(page, 'Map a repository…');
  const picker = page.getByTestId('repo-picker');
  const repository = picker.getByRole('option', { name: REPO }).getByRole('button');
  await repository.waitFor();
  return {
    find: picker.getByRole('searchbox', { name: 'Find a repository' }),
    repository,
    mapIt: page.getByRole('button', { name: 'Map it' }),
  };
}

/** Someone opens a pull request: the map hears of it, and has an update to review. */
export async function pullRequestOpened({ page, context }: Person) {
  await clearToasts(page);
  await isConnected(page);
  const payload = JSON.stringify({
    action: 'opened',
    installation: { id: 99 },
    repository: { full_name: REPO, name: REPO.split('/')[1], owner: { login: 'northsea' } },
    pull_request: {
      number: 128,
      title: 'Tell crew about cancelled sailings',
      html_url: `https://github.com/${REPO}/pull/128`,
      base: { sha: 'base' },
      head: { sha: 'head' },
    },
  });
  const signature = createHmac('sha256', GITHUB_APP_WEBHOOK_SECRET).update(payload).digest('hex');
  const sent = await context.request.post(`${API_URL}/api/github-app/webhook`, {
    headers: {
      'content-type': 'application/json',
      'x-github-event': 'pull_request',
      'x-hub-signature-256': `sha256=${signature}`,
    },
    data: payload,
  });
  expect(sent.status()).toBe(202);
  const proposals = page.getByRole('button', { name: 'Proposals · 1' });
  await proposals.waitFor({ timeout: 15_000 });
  await clearToasts(page);
  return { proposals, card: page.getByTestId('proposal') };
}

/** Somebody else on the same map, in a browser of their own. */
export async function teammate(
  browser: Browser,
  owner: Person,
  projectId: string,
  name: string,
  scene?: Scene,
): Promise<Person> {
  const token = await shareLink(owner.context, owner.user, projectId, 'editor');
  const mate = await person(browser, name, scene);
  await mate.page.goto(`/share/${token}`);
  await mate.page.locator('canvas').first().waitFor();
  await isConnected(mate.page);
  await isConnected(owner.page);
  return mate;
}

/** The whole map in view, and nothing else: no selection, tooltip or focus ring. */
export async function fit(page: Page) {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+1');
  await page.mouse.move(1, 1);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.waitForTimeout(700);
}
