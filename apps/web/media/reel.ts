import fs from 'node:fs';
import path from 'node:path';
import type { CDPSession, Locator, Page } from '@playwright/test';

/**
 * Films the app a frame at a time: its clock and its animations stand still
 * while a frame is taken, then move on by exactly one frame. So the film is
 * smooth whatever the computer, and shows only what the app really does.
 * The pointer is drawn on (a browser without a screen has none).
 */

export const FPS = 30;
const FRAME = 1000 / FPS;

const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10);

export class Reel {
  private frame = 0;
  private x = 0;
  private y = 0;
  private cdp!: CDPSession;
  /** Runs before each frame: what somebody else does meanwhile. */
  meanwhile: ((frame: number) => Promise<void>) | null = null;

  private constructor(
    readonly page: Page,
    private readonly dir: string,
  ) {}

  /** Before the page is opened, so everything in it goes by the clock we hold. */
  static async holdClock(page: Page) {
    await page.clock.install();
  }

  /** The page as it is now is the first frame. The pointer starts at `from`. */
  static async start(page: Page, dir: string, from: { x: number; y: number }): Promise<Reel> {
    const reel = new Reel(page, dir);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    await page.evaluate(() => {
      const pointer = document.createElement('div');
      pointer.id = 'film-pointer';
      pointer.innerHTML =
        '<i></i><svg width="30" height="30" viewBox="0 0 30 30"><path d="M6 3.2v19.4l5.1-4.7 3 7.1 3.7-1.6-3-6.9 7-.6z" fill="#111827" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></svg><b></b>';
      const style = document.createElement('style');
      style.textContent = `
        #film-pointer { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none; }
        #film-pointer svg { position: absolute; left: -6px; top: -3px; filter: drop-shadow(0 1px 2px rgb(0 0 0 / .3)); }
        #film-pointer b { position: absolute; left: -10px; top: -10px; width: 20px; height: 20px; display: none;
          background: linear-gradient(#111827,#111827) center/20px 1.6px no-repeat, linear-gradient(#111827,#111827) center/1.6px 20px no-repeat; }
        #film-pointer.cross svg { display: none } #film-pointer.cross b { display: block }
        #film-pointer i { position: absolute; left: -22px; top: -22px; width: 44px; height: 44px; border-radius: 50%;
          background: rgb(37 99 235 / .28); transform: scale(0); opacity: 0; }`;
      document.documentElement.append(style, pointer);
    });
    reel.cdp = await page.context().newCDPSession(page);
    await reel.cdp.send('Animation.enable');
    await reel.cdp.send('Animation.setPlaybackRate', { playbackRate: 0 });
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(now + 50);
    reel.x = from.x;
    reel.y = from.y;
    await page.mouse.move(from.x, from.y);
    await reel.draw(0);
    return reel;
  }

  private async draw(press: number) {
    await this.page.evaluate(
      ([x, y, press, dt]) => {
        const pointer = document.getElementById('film-pointer')!;
        pointer.style.transform = `translate(${x}px, ${y}px)`;
        const over = document.elementFromPoint(x, y);
        const cross = over ? getComputedStyle(over).cursor === 'crosshair' : false;
        pointer.classList.toggle('cross', cross);
        const ring = pointer.querySelector('i')!;
        ring.style.transform = `scale(${press ? 0.35 + 0.65 * press : 0})`;
        ring.style.opacity = `${press ? 1 - press * press : 0}`;
        for (const animation of document.getAnimations()) {
          const end = Number(animation.effect?.getComputedTiming().endTime ?? 0);
          const at = Number(animation.currentTime ?? 0) + dt;
          if (at >= end && Number.isFinite(end)) animation.finish();
          else animation.currentTime = at;
        }
      },
      [this.x, this.y, press, FRAME],
    );
  }

  private press = 0;

  /** One frame on. */
  async step() {
    if (this.meanwhile) await this.meanwhile(this.frame);
    await this.page.clock.runFor(FRAME);
    if (this.press) this.press = this.press >= 1 ? 0 : Math.min(1, this.press + 0.09);
    await this.draw(this.press);
    const name = String(this.frame++).padStart(4, '0');
    await this.page.screenshot({
      path: path.join(this.dir, `${name}.jpg`),
      type: 'jpeg',
      quality: 96,
      animations: 'allow',
      caret: 'initial',
    });
  }

  /** Let it run. */
  async wait(ms: number) {
    for (let i = 0; i < Math.round(ms / FRAME); i++) await this.step();
  }

  /** The pointer goes somewhere, the way a hand moves it. */
  async move(to: { x: number; y: number }, ms = 600) {
    const from = { x: this.x, y: this.y };
    const frames = Math.max(1, Math.round(ms / FRAME));
    for (let i = 1; i <= frames; i++) {
      const t = ease(i / frames);
      // A little off the straight line, as an arm swings
      const bow = Math.sin(Math.PI * t) * Math.hypot(to.x - from.x, to.y - from.y) * 0.04;
      this.x = from.x + (to.x - from.x) * t;
      this.y = from.y + (to.y - from.y) * t - bow;
      await this.page.mouse.move(this.x, this.y);
      await this.step();
    }
  }

  /** The pointer goes onto a control. */
  async over(control: Locator, ms = 600) {
    const box = (await control.boundingBox())!;
    await this.move({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, ms);
  }

  /** Frames until something real (the server's answer) has happened. */
  async until(done: () => Promise<boolean>, most = 90) {
    for (let i = 0; i < most; i++) {
      if (await done()) return;
      await this.step();
    }
    throw new Error('waited for something that never came');
  }

  /** Time runs by itself again, and the pointer goes. */
  async stop() {
    await this.page.evaluate(() => document.getElementById('film-pointer')?.remove());
    await this.cdp.send('Animation.setPlaybackRate', { playbackRate: 1 });
    await this.cdp.detach();
    await this.page.clock.resume();
  }

  async down() {
    await this.page.mouse.down();
    this.press = 0.01;
  }

  async up() {
    await this.page.mouse.up();
  }

  async click() {
    await this.down();
    await this.step();
    await this.step();
    await this.up();
  }

  async doubleClick() {
    this.press = 0.01;
    await this.page.mouse.dblclick(this.x, this.y);
  }

  /** Words typed, a key at a time. */
  async type(words: string, msPerKey = 70) {
    for (const key of words) {
      await this.page.keyboard.type(key);
      await this.wait(msPerKey);
    }
  }
}
