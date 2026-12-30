import { devices, expect, test, type Page } from '@playwright/test';
import { API_URL } from '../e2e-real/helpers';
import {
  at,
  clearToasts,
  fit,
  media,
  openMap,
  OUT,
  person,
  pullRequestOpened,
  readyToMap,
  teammate,
} from './stage';

/** The README's still pictures, each in the light and dark themes. */

test.use({ actionTimeout: 8000 });
test.describe.configure({ mode: 'parallel' });

const FERRIES = media('maps/ferries.mavisdraw');
const BOARD = media('maps/storm-day.mavisdraw');

async function take(page: Page, name: string) {
  await page.waitForTimeout(2500); // "Saved" has been said
  await page.screenshot({ path: `${OUT}/stills/${name}.png` });
}

for (const theme of ['light', 'dark'] as const) {
  test(`code, ${theme}`, async ({ browser }) => {
    const maya = await person(browser, 'Maya Lindqvist', { theme });
    const { page } = maya;
    const { find, repository, mapIt } = await readyToMap(maya);
    await find.fill('ferry');
    await repository.click();
    await mapIt.click();
    await expect(page.getByTestId('repo-dialog')).toBeHidden({ timeout: 30_000 });
    await clearToasts(page);
    await fit(page);
    await take(page, `code-${theme}`);

    const { proposals, card } = await pullRequestOpened(maya);
    await proposals.click();
    await card.waitFor();
    await fit(page);
    await take(page, `review-${theme}`);
    await card.getByRole('button', { name: 'Apply' }).click();
    await page.getByTestId('change-flash').waitFor();
    await fit(page);
    await page.screenshot({ path: `${OUT}/stills/applied-${theme}.png` });
  });

  test(`together, ${theme}`, async ({ browser }) => {
    const maya = await person(browser, 'Maya Lindqvist', { theme });
    const { page } = maya;
    const project = await openMap(maya, 'Ferry tickets', FERRIES);
    await clearToasts(page);
    await fit(page);
    const [sam, noor] = await Promise.all([
      teammate(browser, maya, project.id, 'Sam Okafor'),
      teammate(browser, maya, project.id, 'Noor Haddad'),
    ]);
    await Promise.all([fit(sam.page), fit(noor.page)]);
    // Noor asks about the crew's app; Sam has Boarding in hand
    const crew = await at(noor.page, 'Crew app');
    await noor.page.keyboard.press('c');
    await noor.page.mouse.click(crew.x, crew.y);
    await noor.page.getByTestId('comment-input').fill('Should crew hear about cancellations too?');
    await noor.page.keyboard.press('Enter');
    const boarding = await at(sam.page, 'Boarding');
    await sam.page.mouse.click(boarding.x, boarding.y);
    await sam.page.mouse.move(boarding.x + 20, boarding.y + 12, { steps: 4 });
    const payments = await at(noor.page, 'Payments');
    await noor.page.mouse.move(payments.x + 40, payments.y + 46, { steps: 4 });
    await page.getByTestId('comment-pin').first().click();
    await page.getByTestId('comment-reply').fill('Yes. Adding that topic now.');
    await page.keyboard.press('Enter');
    await page.mouse.move(1, 1);
    await take(page, `together-${theme}`);
  });

  test(`board, ${theme}`, async ({ browser }) => {
    const maya = await person(browser, 'Maya Lindqvist', { theme });
    const { page } = maya;
    await openMap(maya, 'Storm day', BOARD);
    await clearToasts(page);
    await fit(page);
    await take(page, `board-${theme}`);
    // The same, as if by hand on paper
    await maya.context.request.patch(`${API_URL}/api/auth/me/preferences`, {
      headers: { Authorization: `Bearer ${maya.user.accessToken}` },
      data: { canvasStyle: 'paper' },
    });
    await page.reload();
    await page.locator('canvas').first().waitFor();
    await page.getByRole('button', { name: 'View options' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Hand-drawn style' }).click();
    await page.keyboard.press('Escape');
    await fit(page);
    await page.waitForTimeout(3000);
    await take(page, `board-drawn-${theme}`);
  });

  test(`phone, ${theme}`, async ({ browser }) => {
    const { viewport, userAgent, isMobile, hasTouch } = devices['iPhone 14'];
    const maya = await person(browser, 'Maya Lindqvist', {
      theme,
      phone: { viewport, userAgent, isMobile, hasTouch },
    });
    const { page } = maya;
    await openMap(maya, 'Ferry tickets', FERRIES);
    await clearToasts(page);
    await page.waitForTimeout(2500);
    await fit(page);
    await page.screenshot({ path: `${OUT}/stills/phone-map-${theme}.png` });
    // Into a box
    const bookings = await at(page, 'Bookings');
    await page.touchscreen.tap(bookings.x, bookings.y);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/stills/phone-picked-${theme}.png` });
    await page.getByTestId('selection-toolbar').getByRole('button', { name: 'Open' }).tap();
    await page.waitForTimeout(1500);
    await fit(page);
    await page.screenshot({ path: `${OUT}/stills/phone-inside-${theme}.png` });
  });
}
