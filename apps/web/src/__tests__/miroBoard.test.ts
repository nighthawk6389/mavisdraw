import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { miroBoardIn } from '../import/miroLink';
import {
  readMiroBoard,
  stayedBehind,
  withShapeNames,
  type MiroProgress,
} from '../import/miroBoard';
import { ApiError } from '../services/api';

vi.mock('../services/miro', () => ({ apiGetMiroPart: vi.fn(), apiGetMiroPicture: vi.fn() }));
const miro = await import('../services/miro');
const parts = vi.mocked(miro.apiGetMiroPart);
const picture = vi.mocked(miro.apiGetMiroPicture);

const BOARD = { id: 'uXjVNwXbyXg=', name: 'Checkout' };
const page = (data: unknown[], cursor: string | null = null, total = data.length) => ({
  data,
  cursor,
  total,
});

describe('miroBoardIn', () => {
  it.each([
    'https://miro.com/app/board/uXjVNwXbyXg=/',
    'https://miro.com/app/board/uXjVNwXbyXg=/?moveToWidget=3458&cot=14',
    'https://miro.com/app/board/uXjVNwXbyXg%3D',
    '  miro.com/app/board/uXjVNwXbyXg=  ',
    'https://eu01.miro.com/app/board/uXjVNwXbyXg=/',
    'https://miro.com/app/live-embed/uXjVNwXbyXg=/?embedMode=view_only_without_ui',
  ])('%s is a board', (link) => expect(miroBoardIn(link)).toBe(BOARD.id));

  it.each([
    '',
    'checkout',
    'https://miro.com/app/dashboard/',
    'https://miro.com/pricing',
    'https://notmiro.com/app/board/uXjVNwXbyXg=/',
    'https://miro.com.example.com/app/board/uXjVNwXbyXg=/',
    'https://miro.com/app/board/../../etc/',
  ])('%s isn’t one', (text) => expect(miroBoardIn(text)).toBeNull());
});

describe('reading a board', () => {
  const read = (signal = new AbortController().signal) => {
    const progress: MiroProgress[] = [];
    const board = readMiroBoard(BOARD, { signal, onProgress: (p) => progress.push(p) });
    return { board, progress };
  };
  beforeEach(() => {
    vi.useFakeTimers();
    parts.mockReset().mockResolvedValue(page([]));
    picture.mockReset();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reads every page of everything, and says how far it is', async () => {
    parts.mockImplementation(async (_id, part, cursor) => {
      if (part === 'items') {
        return cursor ? page([{ id: '2' }], null, 2) : page([{ id: '1' }], 'next', 2);
      }
      if (part === 'connectors') return page([{ id: 'c' }]);
      if (part === 'groups') return page([{ id: 7, data: { items: [1, 2] } }, { id: 8 }, null]);
      return page([]);
    });
    const { board, progress } = read();
    expect(await board).toMatchObject({
      name: 'Checkout',
      items: [{ id: '1' }, { id: '2' }],
      connectors: [{ id: 'c' }],
      groups: [{ id: '7', items: ['1', '2'] }],
    });
    expect(progress.at(-1)).toEqual({ reading: 'board', done: 3, total: 3 });
  });

  it('never goes round and round', async () => {
    parts.mockImplementation(async (_id, part) =>
      part === 'items' ? page([{ id: '1' }], 'same') : page([]),
    );
    expect((await read().board).items).toHaveLength(2);
  });

  it('waits as long as Miro asks, and tries again when it didn’t answer', async () => {
    let asked = 0;
    parts.mockImplementation(async (_id, part) => {
      if (part !== 'items') return page([]);
      asked++;
      if (asked === 1) throw new ApiError('Miro asks for a pause', 429, undefined, 20);
      if (asked === 2) throw new ApiError('Miro isn’t answering', 502);
      return page([{ id: '1' }]);
    });
    const { board, progress } = read();
    await vi.advanceTimersByTimeAsync(19_000);
    expect(asked).toBe(1);
    // (And says that it's waiting, for as long as it is)
    expect(progress.at(-1)).toMatchObject({ waiting: true });
    await vi.advanceTimersByTimeAsync(5_000);
    expect((await board).items).toHaveLength(1);
    expect(asked).toBe(3);
    expect(progress.at(-1)).toEqual({ reading: 'board', done: 1, total: 1 });
  });

  it('gives up on what it can’t read, and at once when it’s called off', async () => {
    parts.mockRejectedValue(new ApiError('There’s no such board', 404));
    await expect(read().board).rejects.toThrow('no such board');

    parts.mockRejectedValue(new ApiError('Miro asks for a pause', 429, undefined, 60));
    const stop = new AbortController();
    const { board } = read(stop.signal);
    const ended = expect(board).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(1_000);
    stop.abort();
    await ended;
  });

  it('fetches its pictures, and comes without one that can’t be had', async () => {
    vi.useRealTimers();
    const image = (id: string, imageUrl?: string) => ({ id, type: 'image', data: { imageUrl } });
    parts.mockImplementation(async (_id, part) =>
      part === 'items' ? page([image('a', 'A'), image('b', 'B'), image('c')]) : page([]),
    );
    picture.mockImplementation(async (_id, url) => {
      if (url === 'B') throw new ApiError('There’s no such picture', 404);
      return new Blob(['hi'], { type: 'image/png' });
    });
    const { board, progress } = read();
    expect(Object.fromEntries((await board).pictures!)).toEqual({
      a: 'data:image/png;base64,aGk=',
    });
    expect(progress.at(-1)).toEqual({ reading: 'pictures', done: 2, total: 2 });
  });
});

describe('the names of flowchart shapes', () => {
  const shape = (id: string, name?: string) => ({ id, type: 'shape', data: { shape: name } });
  it('come from the list that has them, and so does what’s only there', () => {
    const note = { id: 'n', type: 'sticky_note' };
    expect(
      withShapeNames(
        [shape('a', 'circle'), shape('b'), note],
        [shape('a', 'circle'), shape('b', 'flow_chart_decision'), shape('c', 'flow_chart_merge')],
      ),
    ).toEqual([
      shape('a', 'circle'),
      shape('b', 'flow_chart_decision'),
      note,
      shape('c', 'flow_chart_merge'),
    ]);
  });
});

describe('what stayed behind', () => {
  it('is said in words, the most first, the same thing once', () => {
    expect(
      stayedBehind({
        kanban: 1,
        table: 2,
        data_table_format: 1,
        'loose-arrow': 12,
        text: 4,
        new_gadget: 2,
      }),
    ).toEqual([
      '12 arrows with a loose end',
      '3 tables',
      '2 “new gadget” things',
      '1 kanban board',
    ]);
    expect(stayedBehind({})).toEqual([]);
  });
});
