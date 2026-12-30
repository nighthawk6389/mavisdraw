import { test, type Browser } from '@playwright/test';
import {
  at,
  clearToasts,
  FILM,
  fit,
  media,
  openMap,
  OUT,
  person,
  pullRequestOpened,
  readyToMap,
  teammate,
  type Scene,
} from './stage';
import { Reel } from './reel';

/** The scenes of the film, and the moving picture at the top of the README. */

test.use({ actionTimeout: 8000 });
test.describe.configure({ mode: 'parallel' });

const FERRIES = media('maps/ferries.mavisdraw');
const spot = (page: { x: number; y: number }, dx: number, dy: number) => ({
  x: page.x + dx,
  y: page.y + dy,
});

/** Opening a box, and a box inside it, then back up to the whole. */
async function dive(browser: Browser, scene: Scene | undefined, name: string) {
  const maya = await person(browser, 'Maya Lindqvist', scene);
  const { page } = maya;
  await Reel.holdClock(page);
  await openMap(maya, 'Ferry tickets', FERRIES);
  await clearToasts(page);
  await fit(page);
  await page.waitForTimeout(2500); // "Saved" has been said

  const from = spot(await at(page, 'Bookings'), 210, 200);
  const reel = await Reel.start(page, `${OUT}/${name}`, from);
  await reel.wait(700);
  await reel.move(await at(page, 'Bookings'), 750);
  await reel.wait(120);
  await reel.doubleClick();
  await reel.wait(1900);
  await reel.move(await at(page, 'Booking API'), 700);
  await reel.wait(120);
  await reel.doubleClick();
  await reel.wait(2300);
  const home = page.getByRole('navigation', { name: 'Where you are' }).getByRole('button').first();
  await reel.over(home, 750);
  await reel.wait(100);
  await reel.click();
  await reel.wait(700);
  await reel.move(from, 800);
  await reel.wait(300);
}
test('dive, for the README', ({ browser }) => dive(browser, undefined, 'hero'));
test('dive, for the film', ({ browser }) => dive(browser, FILM, 'dive'));

test('a map from the code, kept true by a pull request', async ({ browser }) => {
  const maya = await person(browser, 'Maya Lindqvist', FILM);
  const { page } = maya;
  await Reel.holdClock(page);
  const { find, repository, mapIt } = await readyToMap(maya);

  let reel = await Reel.start(page, `${OUT}/repo`, { x: 700, y: 640 });
  await reel.wait(300);
  await reel.over(find, 550);
  await reel.click();
  await reel.type('ferry', 60);
  await reel.over(repository, 350);
  await reel.click();
  await reel.over(mapIt, 450);
  await reel.click();
  await reel.until(() => page.getByTestId('repo-dialog').isHidden());
  await reel.wait(400);
  await reel.move({ x: 1130, y: 520 }, 700);
  await reel.wait(2200);
  await reel.stop();

  const { proposals, card } = await pullRequestOpened(maya);
  await fit(page);
  reel = await Reel.start(page, `${OUT}/pr`, { x: 1130, y: 520 });
  await reel.wait(400);
  await reel.over(proposals, 650);
  await reel.click();
  await reel.until(() => card.isVisible());
  await reel.wait(150);
  const apply = card.getByRole('button', { name: 'Apply' });
  const box = (await apply.boundingBox())!;
  await reel.move({ x: box.x + 150, y: box.y + 60 }, 600);
  await reel.wait(1500);
  await reel.over(apply, 450);
  await reel.click();
  await reel.until(() => page.getByTestId('toast').filter({ hasText: 'Applied' }).isVisible());
  await reel.wait(200);
  await reel.move({ x: box.x + 150, y: box.y + 200 }, 600);
  await reel.wait(2400);
});

test('two people on one map', async ({ browser }) => {
  const maya = await person(browser, 'Maya Lindqvist', FILM);
  const { page } = maya;
  await Reel.holdClock(page);
  const project = await openMap(maya, 'Ferry tickets', FERRIES);
  await clearToasts(page);
  await fit(page);
  const sam = await teammate(browser, maya, project.id, 'Sam Okafor', FILM);
  await fit(sam.page);
  const boarding = await at(sam.page, 'Boarding');
  const crew = await at(sam.page, 'Crew app');
  const topic = await at(sam.page, 'booking.confirmed');
  await sam.page.mouse.move(topic.x + 60, topic.y + 180);
  await page.waitForTimeout(3000);

  const reel = await Reel.start(page, `${OUT}/together`, { x: 700, y: 620 });
  // What Sam does, frame by frame of Maya's screen
  let pinned = false;
  const glide = (from: { x: number; y: number }, to: typeof from, t: number) => {
    const e = t * t * (3 - 2 * t);
    return sam.page.mouse.move(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e);
  };
  const start = { x: topic.x + 60, y: topic.y + 180 };
  const grab = spot(boarding, 20, 14);
  const drop = spot(grab, 0, -34);
  reel.meanwhile = async (f) => {
    if (f >= 8 && f <= 28) await glide(start, grab, (f - 8) / 20);
    if (f === 31) await sam.page.mouse.down();
    if (f >= 32 && f <= 58) await glide(grab, drop, (f - 32) / 26);
    if (f === 60) await sam.page.mouse.up();
    if (f === 64) await sam.page.keyboard.press('Escape');
    if (f >= 66 && f <= 100) await glide(drop, crew, (f - 66) / 34);
    if (f === 104) {
      await sam.page.keyboard.press('c');
      await sam.page.mouse.click(crew.x, crew.y);
      const input = sam.page.getByTestId('comment-input');
      await input.fill('Should crew hear about cancellations too?');
      await input.press('Enter');
      pinned = true;
    }
    await new Promise((r) => setTimeout(r, 25));
  };
  await reel.wait(900);
  await reel.move(spot(await at(page, 'Bookings'), 10, 120), 1100);
  await reel.until(async () => pinned && page.getByTestId('comment-pin').isVisible(), 150);
  await reel.wait(350);
  await reel.over(page.getByTestId('comment-pin').first(), 700);
  await reel.click();
  await reel.until(() => page.getByTestId('comment-reply').isVisible());
  await reel.wait(700);
  await reel.over(page.getByTestId('comment-reply'), 450);
  await reel.click();
  await reel.type('Yes. Adding that topic now.', 45);
  await reel.wait(250);
  await page.keyboard.press('Enter');
  await reel.move({ x: 700, y: 640 }, 600);
  await reel.wait(1300);
});

test('a board: shapes, notes, tables, and any look', async ({ browser }) => {
  const maya = await person(browser, 'Maya Lindqvist', FILM);
  const { page } = maya;
  await Reel.holdClock(page);
  await openMap(maya, 'Storm day', media('maps/storm-day.mavisdraw'));
  await clearToasts(page);
  // As it was a moment before: a step and a note still to come
  await page.evaluate(async () => {
    const { useElementsStore } = await import('/src/stores/elementsStore.ts');
    const { elements, deleteElements } = useElementsStore.getState();
    const all = [...elements.values()].filter((e) => !e.isDeleted);
    const gone = all
      .filter((e) => e.type === 'text' && /^(Refund|Cancelled)/.test((e as { text: string }).text))
      .map((e) => (e as { containerId: string }).containerId);
    const arrows = all.filter((e) =>
      gone.includes((e as { endBinding?: { elementId: string } }).endBinding?.elementId ?? ''),
    );
    deleteElements([...gone, ...arrows.map((e) => e.id)]);
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(2500);

  const cancel = await at(page, 'Cancel sailing');
  const last = await at(page, 'Crew phones lose signal');
  const reel = await Reel.start(page, `${OUT}/draw`, { x: 420, y: 610 });
  await reel.wait(300);
  await reel.move(spot(cancel, 40, 4), 550);
  await reel.move(spot(cancel, 113, 0), 450);
  await reel.wait(150);
  await reel.click();
  await reel.wait(250);
  await reel.type('Refund everyone', 45);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await reel.wait(150);
  await reel.over(page.getByRole('button', { name: 'Sticky note', exact: true }), 700);
  await reel.click();
  await reel.move(spot(last, 86, -69), 800);
  await reel.down();
  await reel.move(spot(last, 224, 69), 500);
  await reel.up();
  await reel.wait(120);
  await reel.type('Cancelled after midnight', 40);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await reel.wait(250);
  await reel.over(page.getByRole('button', { name: 'View options' }), 800);
  await reel.click();
  await reel.wait(250);
  await reel.over(page.getByRole('menuitemcheckbox', { name: 'Hand-drawn style' }), 450);
  await reel.click();
  await reel.wait(1300);
  await reel.over(page.getByRole('menuitemcheckbox', { name: /^Dark mode/ }), 350);
  await reel.click();
  await reel.wait(700);
  await reel.move(spot(last, -90, -190), 650);
  await reel.click();
  await reel.wait(1600);
});
