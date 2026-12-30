import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** The most frames in a piece (at 30 a second). */
const LONGEST = 90;
const HANDS = 4;

/**
 * Where each piece starts: at the frame where a large change has settled (a
 * fade, a level opening), so nothing of it stays behind.
 */
async function pieces(frames: string, count: number): Promise<Array<[from: number, to: number]>> {
  const [w, h] = [160, 90];
  const { stdout } = await run('ffmpeg', ['-loglevel', 'error', '-i', frames, '-vf', `scale=${w}:${h}`, '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 2 ** 28 }); // prettier-ignore
  const changing = (n: number) => {
    let changed = 0;
    for (let i = n * w * h; i < (n + 1) * w * h; i++)
      if (stdout[i] !== stdout[i - w * h]) changed++;
    return changed > w * h * 0.04;
  };
  const starts = [0];
  let before = false;
  for (let n = 1; n < count; n++) {
    const now = changing(n);
    // (On a frame that's shown at 20 a second as well as at 30)
    const at = Math.ceil(n / 3) * 3;
    const last = starts[starts.length - 1];
    if (((before && !now) || at - last >= LONGEST) && at > last && at < count) starts.push(at);
    before = now;
  }
  return starts.map((from, i) => [from, starts[i + 1] ?? count]);
}

/** The parts of a WebP file: what each is, and what's in it. */
function parts(file: Buffer): Array<{ kind: string; data: Buffer }> {
  const found = [];
  for (let at = 12; at + 8 <= file.length;) {
    const size = file.readUInt32LE(at + 4);
    const kind = file.toString('latin1', at, at + 4);
    found.push({ kind, data: file.subarray(at + 8, at + 8 + size) });
    at += 8 + size + (size % 2);
  }
  return found;
}

function part(kind: string, ...data: Buffer[]): Buffer {
  const all = Buffer.concat(data);
  const head = Buffer.alloc(8);
  head.write(kind, 'latin1');
  head.writeUInt32LE(all.length, 4);
  return Buffer.concat([head, all, Buffer.alloc(all.length % 2)]);
}

const int24 = (n: number) => Buffer.from([n & 255, (n >> 8) & 255, (n >> 16) & 255]);

/**
 * A film as an animated WebP, which GitHub plays (it only downloads a video).
 *
 * The encoder leaves alone what hardly changed since the frame before, so in a
 * slow fade it never clears what was there. The film is made in pieces, each
 * starting from a whole frame, and they're joined here.
 */
export async function movingPicture(
  frames: string,
  count: number,
  to: string,
  { width, height, fps, quality }: { width: number; height: number; fps: number; quality: number },
): Promise<void> {
  const folder = fs.mkdtempSync(path.join(path.dirname(frames), 'pieces-'));
  const all = await pieces(frames, count);
  const file = (from: number) => path.join(folder, `${from}.webp`);
  const waiting = [...all];
  await Promise.all(
    Array.from({ length: HANDS }, async () => {
      for (let piece = waiting.shift(); piece; piece = waiting.shift()) {
        const [from, end] = piece;
        await run('ffmpeg', ['-y', '-loglevel', 'error', '-threads', '1', '-framerate', '30', '-start_number', `${from}`, '-t', `${(end - from) / 30}`, '-i', frames, '-vf', `fps=${fps},scale=${width}:${height}:flags=lanczos`, '-c:v', 'libwebp_anim', '-quality', `${quality}`, '-compression_level', '4', file(from)]); // prettier-ignore
      }
    }),
  );
  const size = Buffer.concat([int24(width - 1), int24(height - 1)]);
  const shown = all.flatMap(([from, end]) => {
    const read = parts(fs.readFileSync(file(from)));
    const moving = read.filter((p) => p.kind === 'ANMF');
    if (moving.length) return moving.map((p) => part('ANMF', p.data));
    // A piece in which nothing moved is a still picture
    const ms = Math.round(((end - from) / 30) * 1000);
    const still = read.filter((p) => ['ALPH', 'VP8 ', 'VP8L'].includes(p.kind));
    return [part('ANMF', int24(0), int24(0), size, int24(ms), Buffer.from([2]), ...still.map((p) => part(p.kind, p.data)))]; // prettier-ignore
  });
  const body = Buffer.concat([
    Buffer.from('WEBP', 'latin1'),
    // Animated, and with see-through parts: that's how a frame says "as before"
    part('VP8X', Buffer.from([0x12, 0, 0, 0]), size),
    part('ANIM', Buffer.from([255, 255, 255, 255, 0, 0])),
    ...shown,
  ]);
  const head = Buffer.alloc(8);
  head.write('RIFF', 'latin1');
  head.writeUInt32LE(body.length, 4);
  fs.writeFileSync(to, Buffer.concat([head, body]));
  fs.rmSync(folder, { recursive: true });
}
