import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium, type Page } from '@playwright/test';
import { movingPicture } from './moving.ts';

/**
 * Makes the README's pictures and film out of what the captures took
 * (media/README.md): `node media/compose.ts [stills] [hero] [film]`.
 * Needs ffmpeg.
 */

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const FROM = process.env.MEDIA_OUT ?? path.join(here, 'out');
const TO = path.resolve(here, '../../../docs/media');
const FONT = path.join(
  here,
  '../node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2',
);
const ORIGIN = 'http://media.test';
/** Pages drawing frames side by side. */
const HANDS = 3;

const SCENES = [
  { dir: 'dive', caption: 'Open a box to see inside.' },
  { dir: 'repo', caption: 'Start from the code you have.' },
  { dir: 'pr', caption: 'Each pull request suggests its own map update.' },
  { dir: 'together', caption: 'Work on it together.' },
  { dir: 'draw', caption: 'Or just draw.' },
];

const frames = (dir: string) =>
  fs
    .readdirSync(path.join(FROM, dir))
    .filter((f) => f.endsWith('.jpg'))
    .sort()
    .map((f) => `${ORIGIN}/${dir}/${f}`);

/** In the page: how things are drawn. Everything's a frame at 30 a second. */
function brushes() {
  const FIELD = '#1d2fd1';
  const SHEETS = ['#5b6bf0', '#93a0ff'];
  const clamp = (t: number) => Math.min(1, Math.max(0, t));
  const ease = (t: number) => {
    const c = clamp(t);
    return c * c * c * (c * (6 * c - 15) + 10);
  };
  const mix = (a: string, b: string, t: number) =>
    `rgb(${[1, 3, 5].map((i) => {
      const [x, y] = [a, b].map((c) => parseInt(c.slice(i, i + 2), 16));
      return Math.round(x + (y - x) * t);
    })})`;

  const pictures = new Map<string, Promise<HTMLImageElement>>();
  const picture = (url: string) => {
    let p = pictures.get(url);
    if (!p) {
      p = new Promise((done, failed) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => done(img);
        img.onerror = () => failed(new Error(url));
        img.src = url;
      });
      pictures.set(url, p);
      if (pictures.size > 6) pictures.delete(pictures.keys().next().value!);
    }
    return p;
  };

  const sheet = (width: number, height: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    return { canvas, ctx };
  };
  type Ctx = CanvasRenderingContext2D;

  const words = (
    ctx: Ctx,
    text: string,
    x: number,
    y: number,
    size: number,
    align: CanvasTextAlign = 'left',
  ) => {
    ctx.font = `600 ${size}px Archivo`;
    ctx.fontStretch = 'expanded';
    ctx.letterSpacing = `${-0.04 * size}px`;
    ctx.textAlign = align;
    ctx.fillStyle = '#fff';
    ctx.fillText(text, x, y);
  };

  /** The mark: a map with a level inside it (components/ui/Logo.tsx, without its tile). */
  const mark = (ctx: Ctx, x: number, y: number, size: number) => {
    ctx.save();
    ctx.translate(x, y);
    // (Its drawing is 14 by 13, from 5, 5.5)
    ctx.scale(size / 13, size / 13);
    ctx.translate(-5, -5.5);
    ctx.strokeStyle = ctx.fillStyle = '#fff';
    ctx.lineWidth = 1.6;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.roundRect(5, 5.5, 8, 6, 1.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(11, 12.5, 8, 6, 1.6);
    ctx.fill();
    ctx.stroke(new Path2D('M9 11.5v3.5h2'));
    ctx.restore();
  };

  /** A sheet in the stack: the window (0), or one peeking out under it (1, 2…). */
  const layer = (ctx: Ctx, at: Box, depth: number, step: number, fill: string | null) => {
    const inset = step * 1.5 * depth;
    ctx.beginPath();
    ctx.roundRect(at.x + inset, at.y + step * depth, at.w - inset * 2, at.h, at.r);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    return { x: at.x + inset, y: at.y + step * depth, w: at.w - inset * 2, h: at.h };
  };
  interface Box {
    x: number;
    y: number;
    w: number;
    h: number;
    r: number;
  }

  const inWindow = (ctx: Ctx, img: HTMLImageElement, at: Box, depth: number, step: number) => {
    ctx.save();
    const b = layer(ctx, at, depth, step, null);
    ctx.clip();
    ctx.drawImage(img, b.x, b.y, b.w, b.h);
    ctx.restore();
  };

  const blob = async (canvas: HTMLCanvasElement, type: string, quality: number) => {
    const made = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!), type, quality));
    const url = await new Promise<string>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result as string);
      reader.readAsDataURL(made);
    });
    return url.slice(url.indexOf(',') + 1);
  };

  /** The moving picture at the top: the headline over the app. */
  async function hero(url: string) {
    const { canvas, ctx } = sheet(1600, 1256);
    const at = { x: 64, y: 240, w: 1472, h: 920, r: 18 };
    ctx.beginPath();
    ctx.roundRect(0, 0, canvas.width, canvas.height, 32);
    ctx.fillStyle = FIELD;
    ctx.fill();
    words(ctx, 'Open the box.', at.x - 6, 176, 136);
    words(ctx, 'MavisDraw', at.x + at.w, 172, 44, 'right');
    mark(ctx, at.x + at.w - ctx.measureText('MavisDraw').width - 66, 134, 40);
    layer(ctx, at, 2, 17, SHEETS[1]);
    layer(ctx, at, 1, 17, SHEETS[0]);
    inWindow(ctx, await picture(url), at, 0, 17);
    return blob(canvas, 'image/png', 1);
  }

  /** A frame of the film. */
  async function film(scenes: { urls: string[]; caption: string }[], n: number) {
    const { canvas, ctx } = sheet(1920, 1080);
    ctx.fillStyle = FIELD;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const step = 18;
    const at = { x: 192, y: 56, w: 1536, h: 864, r: 18 };
    const caption = (text: string, alpha: number) => {
      ctx.globalAlpha = clamp(alpha);
      words(ctx, text, at.x + 2, 1026, 46);
      ctx.globalAlpha = 1;
    };

    // The title, and the first window coming up over it
    const TITLE = 78;
    const [RISE, TURN] = [34, 22];
    if (n < TITLE) {
      const up = ease((n - (TITLE - RISE)) / RISE);
      ctx.globalAlpha = ease(n / 14) * (1 - ease((n - (TITLE - RISE)) / (RISE * 0.6)));
      words(ctx, 'Open the box.', canvas.width / 2, 590 - 40 * up, 190, 'center');
      ctx.globalAlpha = 1;
      caption(scenes[0].caption, (n - (TITLE - 12)) / 12);
      if (up > 0) {
        const rising = { ...at, y: at.y + (canvas.height - at.y + 10) * (1 - up) };
        layer(ctx, rising, 2, step, SHEETS[1]);
        layer(ctx, rising, 1, step, SHEETS[0]);
        inWindow(ctx, await picture(scenes[0].urls[0]), rising, 0, step);
      }
      return blob(canvas, 'image/jpeg', 0.96);
    }
    n -= TITLE;

    for (const [i, { urls, caption: said }] of scenes.entries()) {
      const next = scenes[i + 1];
      if (n < urls.length) {
        layer(ctx, at, 2, step, SHEETS[1]);
        layer(ctx, at, 1, step, SHEETS[0]);
        inWindow(ctx, await picture(urls[n]), at, 0, step);
        caption(said, 1);
        return blob(canvas, 'image/jpeg', 0.96);
      }
      n -= urls.length;
      const last = await picture(urls[urls.length - 1]);
      if (next && n < TURN) {
        // The window lifts away, and the sheet under it comes up with the next scene
        const t = ease((n + 1) / (TURN + 1));
        ctx.globalAlpha = t;
        layer(ctx, at, 3 - t, step, SHEETS[1]);
        ctx.globalAlpha = 1;
        layer(ctx, at, 2 - t, step, mix(SHEETS[1], SHEETS[0], t));
        layer(ctx, at, 1 - t, step, SHEETS[0]);
        ctx.globalAlpha = ease(t / 0.35);
        inWindow(ctx, await picture(next.urls[0]), at, 1 - t, step);
        ctx.globalAlpha = 1 - ease((t - 0.25) / 0.6);
        inWindow(ctx, last, { ...at, y: at.y - 70 * t }, 0, step);
        caption(said, 1 - t / 0.45);
        caption(next.caption, (t - 0.55) / 0.45);
        return blob(canvas, 'image/jpeg', 0.96);
      }
      n -= next ? TURN : 0;
      if (!next) {
        // The windows go, and the name stays
        const down = ease(n / 30);
        const going = { ...at, y: at.y + (canvas.height - at.y + 10) * down };
        const named = ease((n - 18) / 16);
        caption(said, 1 - down * 3);
        if (named > 0) {
          ctx.globalAlpha = named;
          const address = 'github.com/nighthawk6389/mavisdraw';
          words(ctx, address, -9999, 0, 48);
          const x = (canvas.width - ctx.measureText(address).width - 200) / 2 + 200;
          mark(ctx, x - 200, 440, 130);
          words(ctx, 'MavisDraw', x - 6, 566, 150);
          words(ctx, address, x, 668, 48);
          ctx.globalAlpha = 1;
        }
        if (down < 1) {
          layer(ctx, going, 2, step, SHEETS[1]);
          layer(ctx, going, 1, step, SHEETS[0]);
          inWindow(ctx, last, going, 0, step);
        }
        return blob(canvas, 'image/jpeg', 0.96);
      }
    }
    throw new Error('past the end');
  }

  /** A still: the window's corners rounded, and a hairline round it. */
  async function still(url: string) {
    const img = await picture(url);
    const { canvas, ctx } = sheet(img.width, img.height);
    const box = [1, 1, img.width - 2, img.height - 2, 28] as const;
    ctx.beginPath();
    ctx.roundRect(...box);
    ctx.save();
    ctx.clip();
    ctx.drawImage(img, 0, 0);
    ctx.restore();
    ctx.strokeStyle = 'rgb(128 134 150 / .45)';
    ctx.lineWidth = 2;
    ctx.stroke();
    return blob(canvas, 'image/webp', 0.92);
  }

  /** Phones side by side. */
  async function phones(urls: string[]) {
    const images = await Promise.all(urls.map(picture));
    const [rim, gap] = [18, 110];
    const { canvas, ctx } = sheet(
      images.reduce((w, i) => w + i.width + rim * 2, 0) + gap * (images.length - 1),
      images[0].height + rim * 2,
    );
    let x = 0;
    for (const img of images) {
      ctx.beginPath();
      ctx.roundRect(x, 0, img.width + rim * 2, img.height + rim * 2, 84);
      ctx.fillStyle = '#23262f';
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x + rim, rim, img.width, img.height, 68);
      ctx.clip();
      ctx.drawImage(img, x + rim, rim);
      ctx.restore();
      x += img.width + rim * 2 + gap;
    }
    return blob(canvas, 'image/webp', 0.92);
  }

  Object.assign(window, { brush: { hero, film, still, phones } });
}

type Brush = {
  hero: (url: string) => Promise<string>;
  film: (scenes: { urls: string[]; caption: string }[], n: number) => Promise<string>;
  still: (url: string) => Promise<string>;
  phones: (urls: string[]) => Promise<string>;
};
declare const brush: Brush;

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});

/** A page to draw in, with the captures and the headline's face to hand. */
async function easel(): Promise<Page> {
  const page = await browser.newPage();
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/')
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    return route.fulfill({ path: pathname === '/font' ? FONT : path.join(FROM, pathname) });
  });
  await page.goto(ORIGIN);
  await page.evaluate(async () => {
    const face = new FontFace('Archivo', 'url(/font)', { weight: '100 900', stretch: '62% 125%' });
    document.fonts.add(await face.load());
  });
  await page.evaluate(brushes);
  return page;
}

const save = (file: string, base64: string) =>
  fs.writeFileSync(file, Buffer.from(base64, 'base64'));

/** Draw every frame of something, a few pages at once, into files ffmpeg reads. */
async function drawAll(
  name: string,
  count: number,
  draw: (page: Page, n: number) => Promise<string>,
  type: string,
) {
  const dir = path.join(FROM, `${name}-frames`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const each = Math.ceil(count / HANDS);
  await Promise.all(
    Array.from({ length: HANDS }, async (_, hand) => {
      const page = await easel();
      for (let n = hand * each; n < Math.min(count, (hand + 1) * each); n++)
        save(path.join(dir, `${String(n).padStart(5, '0')}.${type}`), await draw(page, n));
      await page.close();
    }),
  );
  return path.join(dir, `%05d.${type}`);
}

const ffmpeg = (...args: string[]) => run('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
const asked = process.argv.slice(2);
const wanted = (part: string) => asked.length === 0 || asked.includes(part);
fs.mkdirSync(TO, { recursive: true });

if (wanted('stills')) {
  const page = await easel();
  for (const theme of ['light', 'dark']) {
    for (const name of ['code', 'review', 'together', 'board', 'board-drawn']) {
      const url = `${ORIGIN}/stills/${name}-${theme}.png`;
      save(path.join(TO, `${name}-${theme}.webp`), await page.evaluate((u) => brush.still(u), url));
    }
    const urls = ['picked', 'inside'].map((n) => `${ORIGIN}/stills/phone-${n}-${theme}.png`);
    save(path.join(TO, `phone-${theme}.webp`), await page.evaluate((u) => brush.phones(u), urls));
  }
  await page.close();
}

if (wanted('hero')) {
  const urls = frames('hero');
  const drawn = await drawAll(
    'hero',
    urls.length,
    (page, n) => page.evaluate((u) => brush.hero(u), urls[n]),
    'png',
  );
  await ffmpeg('-framerate', '30', '-i', drawn, '-c:v', 'libwebp_anim', '-quality', '72', '-compression_level', '6', '-loop', '0', path.join(TO, 'hero.webp')); // prettier-ignore
  // For anyone who'd rather nothing moved
  await ffmpeg('-i', drawn.replace('%05d', '00000'), '-c:v', 'libwebp', '-quality', '90', path.join(TO, 'hero-still.webp')); // prettier-ignore
}

if (wanted('film')) {
  const scenes = SCENES.map(({ dir, caption }) => ({ urls: frames(dir), caption }));
  const count = 78 + scenes.reduce((n, s) => n + s.urls.length, 0) + 22 * (scenes.length - 1) + 120;
  const drawn = await drawAll(
    'film',
    count,
    (page, n) => page.evaluate(([s, n]) => brush.film(s as never, n as number), [scenes, n]),
    'jpg',
  );
  await ffmpeg('-framerate', '30', '-i', drawn, '-c:v', 'libx264', '-preset', 'slow', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(TO, 'film.mp4')); // prettier-ignore
  // (GitHub only downloads a video that's in a repository: it plays this)
  await movingPicture(drawn, count, path.join(TO, 'film.webp'), {
    width: 1280,
    height: 720,
    fps: 20,
    quality: 62,
  });
}

await browser.close();
