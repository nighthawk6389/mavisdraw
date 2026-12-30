import { describe, it, expect } from 'vitest';
import { readTypedKey, TYPING_BURST_MS, type TypedWord } from '../editor/typedWord';

const TOOLS = new Set(['a', 'p', 'r', 'e', 'd', 'b']);

/** Keys typed onto shape `s` at the given times; what each one did. */
function typeOnto(keys: Array<[string, number]>, selected: string | null = 's') {
  let word: TypedWord | null = null;
  return keys.map(([key, at]) => {
    const read = readTypedKey(word, key, TOOLS.has(key), selected, at);
    word = read.action === 'tool' ? read.word : null;
    return read;
  });
}

describe('what a letter typed onto a selected shape means', () => {
  it('a letter that isn’t a tool’s starts the label', () => {
    expect(typeOnto([['n', 0]])).toEqual([{ action: 'label', id: 's', text: 'n' }]);
  });

  it('a tool’s letter picks the tool; another letter right after makes it a word', () => {
    const [first, second] = typeOnto([
      ['a', 0],
      ['p', TYPING_BURST_MS - 50],
    ]);
    expect(first).toEqual({ action: 'tool', word: { id: 's', keys: 'a', at: 0 } });
    expect(second).toEqual({ action: 'label', id: 's', text: 'ap' });
  });

  it('a slow typist’s word keeps its first letters', () => {
    // a … p … i, a second or more apart: the third letter isn't a tool's
    const reads = typeOnto([
      ['a', 0],
      ['p', 1200],
      ['i', 2600],
    ]);
    expect(reads.map((r) => r.action)).toEqual(['tool', 'tool', 'label']);
    expect(reads[2]).toEqual({ action: 'label', id: 's', text: 'api' });
    // …and once it's two tool letters quickly
    expect(
      typeOnto([
        ['d', 0],
        ['b', 900],
        ['a', 1000],
      ])[2],
    ).toEqual({ action: 'label', id: 's', text: 'dba' });
  });

  it('R, a pause, then E: the ellipse tool, still a word if a letter follows', () => {
    const [, second] = typeOnto([
      ['r', 0],
      ['e', 1000],
    ]);
    expect(second).toEqual({ action: 'tool', word: { id: 's', keys: 're', at: 1000 } });
  });

  it('a one-letter word is one: what comes after its space is the next', () => {
    // (Space itself pans the canvas: useKeyboard keeps it with the word)
    const word = { id: 's', keys: 'a ', at: 0 };
    expect(readTypedKey(word, 'm', true, 's', 900)).toEqual({
      action: 'label',
      id: 's',
      text: 'a m',
    });
  });

  it('nothing typeable selected: nothing to do with labels', () => {
    expect(typeOnto([['a', 0]], null)).toEqual([{ action: 'pass' }]);
  });

  it('a word on a shape that’s no longer selected is over', () => {
    const word = { id: 'old', keys: 'a', at: 0 };
    expect(readTypedKey(word, 'n', false, 'new', 100)).toEqual({
      action: 'label',
      id: 'new',
      text: 'n',
    });
    expect(readTypedKey(word, 'n', false, null, 100)).toEqual({ action: 'pass' });
  });
});
