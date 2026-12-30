import { describe, expect, it } from 'vitest';
import type { TextRun } from '@mavisdraw/types';
import {
  breakLine,
  connectorLabelRoom,
  formatAt,
  formatRange,
  formatted,
  indentList,
  layoutLines,
  linkAt,
  linkInk,
  lineOffsets,
  listKind,
  listMarker,
  plainText,
  rangeFormat,
  replaceRange,
  textRuns,
  toggleList,
} from '../index';

const plain = (text: string): TextRun[] => textRuns({ text });

describe('links and code in a text', () => {
  const link = 'https://acme.com/';
  const runs: TextRun[] = [{ text: 'see ' }, { text: 'docs', link }, { text: ' now' }];

  it('are kept with the words, and taken off again', () => {
    expect(formatted(formatRange(plain('see docs now'), { link }, 4, 8)).runs).toEqual(runs);
    expect(formatted(formatRange(runs, { link: null }, 0, 12)).runs).toBeUndefined();
    expect(formatRange(runs, { code: true }, 6, 8)[2]).toEqual({ text: 'cs', link, code: true });
  });

  it('a link takes in what is typed within it, not beside it', () => {
    expect(formatAt(runs, 6).link).toBe(link);
    expect(formatAt(runs, 8).link).toBeNull();
    expect(formatAt(runs, 4).link).toBeNull();
    expect(replaceRange(runs, 8, 8, 's')[2].text).toBe('s now');
    // …and what's typed over it goes where it went
    expect(replaceRange(runs, 4, 8, 'guide')[1]).toEqual({ text: 'guide', link });
  });

  it('is found from anywhere in it, whatever else its words are', () => {
    const mixed = formatRange(runs, { bold: true }, 6, 12);
    expect(linkAt(mixed, 5)).toEqual({ from: 4, to: 8, link });
    expect(linkAt(mixed, 8)).toEqual({ from: 4, to: 8, link });
    expect(linkAt(mixed, 9)).toBeNull();
    expect(rangeFormat(mixed, 4, 8)).toMatchObject({ link, bold: false });
    expect(rangeFormat(mixed).link).toBeNull();
  });

  it('a list marker is no part of either', () => {
    const { runs: list } = toggleList([{ text: 'docs', link, strike: true, bold: true }], 'bullet');
    expect(list[0]).toEqual({ text: '• ', bold: true });
  });

  it('is blue in dark ink, and the text’s own colour in any other', () => {
    expect(linkInk('#1e1e1e')).toBe('#1971c2');
    expect(linkInk('#e03131')).toBe('#e03131');
    expect(linkInk('#e6e6e6')).toBe('#74c0fc');
  });
});

describe('colours in a text', () => {
  it('are kept on their words, and one says so only when all of it has it', () => {
    let runs = formatRange(plain('pay and ship'), { color: '#E03131' }, 0, 3);
    runs = formatRange(runs, { highlight: '#ffec99' }, 0, 7);
    expect(runs).toEqual([
      { text: 'pay', color: '#e03131', highlight: '#ffec99' },
      { text: ' and', highlight: '#ffec99' },
      { text: ' ship' },
    ]);
    expect(rangeFormat(runs, 0, 7)).toMatchObject({ color: null, highlight: '#ffec99' });
    expect(rangeFormat(runs, 0, 3).color).toBe('#e03131');
    expect(formatRange(runs, { color: null, highlight: null })).toEqual(plain('pay and ship'));
  });

  it('are only ever colours: a file can’t put anything else in a style', () => {
    const color = 'red;background:url(//x)' as string;
    expect(textRuns({ text: 'a', runs: [{ text: 'a', color, highlight: '"><script>' }] })).toEqual(
      plain('a'),
    );
  });

  it('a list’s marker is in the colour of its words, not on their marker pen', () => {
    const words = [{ text: 'one', color: '#e03131', highlight: '#ffec99', underline: true }];
    expect(toggleList(words, 'bullet').runs[0]).toEqual({ text: '• ', color: '#e03131' });
  });
});

describe('formatted text', () => {
  it('keeps nothing beside the words when nothing is formatted', () => {
    expect(formatted([{ text: 'Orders ' }, { text: 'API', bold: false }])).toEqual({
      text: 'Orders API',
      runs: undefined,
    });
  });

  it('makes a range bold, and all of it plain again', () => {
    const bold = formatRange(plain('Orders service'), { bold: true }, 7, 14);
    expect(formatted(bold)).toEqual({
      text: 'Orders service',
      runs: [{ text: 'Orders ' }, { text: 'service', bold: true }],
    });
    expect(rangeFormat(bold, 7, 14).bold).toBe(true);
    expect(rangeFormat(bold, 5, 14).bold).toBe(false);
    expect(formatted(formatRange(bold, { bold: false })).runs).toBeUndefined();
  });

  it('gives what is typed the look of what it follows', () => {
    const runs = formatRange(plain('ab cd'), { italic: true }, 0, 2);
    expect(formatAt(runs, 2).italic).toBe(true);
    expect(textRuns(formatted(replaceRange(runs, 2, 2, 'x')))[0]).toMatchObject({
      text: 'abx',
      italic: true,
    });
  });

  it('follows words changed elsewhere, by something that knows no formats', () => {
    const runs = [{ text: 'Orders ' }, { text: 'service', bold: true }];
    expect(plainText(textRuns({ text: 'Payments service', runs }))).toBe('Payments service');
    expect(plainText(textRuns({ text: '', runs }))).toBe('');
    expect(plainText(textRuns({ text: 'x', runs: 'no' as unknown as TextRun[] }))).toBe('x');
    expect(plainText(textRuns({ text: 'x', runs: [null] as unknown as TextRun[] }))).toBe('x');
  });
});

describe('lists', () => {
  const toggled = (text: string, kind: 'bullet' | 'number') =>
    plainText(toggleList(plain(text), kind).runs);

  it('makes a list of lines, another kind of it, and lines again', () => {
    expect(toggled('pay\nship', 'bullet')).toBe('• pay\n• ship');
    expect(toggled('• pay\n• ship', 'number')).toBe('1. pay\n2. ship');
    expect(toggled('1. pay\n2. ship', 'number')).toBe('pay\nship');
  });

  it('knows a list when every line is of one kind', () => {
    expect(listKind('• pay\n• ship')).toBe('bullet');
    expect(listKind('• pay\nship')).toBeNull();
    expect(listMarker('2024 plan')).toBeNull();
  });

  it('goes on with the next item, and ends at an empty one', () => {
    const next = breakLine(plain('1. pay'), 6);
    expect(plainText(next.runs)).toBe('1. pay\n2. ');
    expect(next.moved(6)).toBe(10);
    expect(plainText(breakLine(next.runs, 10).runs)).toBe('1. pay\n');
  });

  it('puts an item inside the one above, and numbers what is left', () => {
    const edit = indentList(plain('1. a\n2. b\n3. c'), 1, 7, 7)!;
    expect(plainText(edit.runs)).toBe('1. a\n   1. b\n2. c');
    expect(indentList(plain('a\nb'), 1, 0, 0)).toBeNull();
  });
});

describe('the room for a connector’s label', () => {
  const perLetter = (from: number, to: number) => (to - from) * 10;
  const words = (text: string, room: Parameters<typeof layoutLines>[1]) =>
    layoutLines(text, room, perLetter).map(({ from, to }) => text.slice(from, to));
  const across = (length: number, labelOffset?: [number, number]) =>
    connectorLabelRoom({
      points: [
        [0, 0],
        [length, 40],
      ],
      ...(labelOffset ? { labelOffset } : {}),
    });

  it('is narrow on its line, for the line to be seen, and as wide as that is beside it', () => {
    expect(across(600).width).toBe(200);
    expect(across(600, [0, 0]).width).toBe(200);
    expect(across(600, [0, -20]).width).toBe(576);
    expect(across(-600, [0, -20]).width).toBe(576);
    // (Beside a short one, or straight to one side of one that goes down, as on it)
    expect(across(80, [0, -20]).width).toBe(200);
    expect(across(600, [-90, 0]).width).toBe(200);
  });

  it('keeps a long name in one piece, a little wider than the rest', () => {
    const name = 'createRemoteClusterInvitation';
    expect(words(`call ${name}`, across(100))).toEqual(['call', name]);
    // …up to a point: an address that goes on and on is broken
    expect(words('a'.repeat(50), across(100))).toEqual(['a'.repeat(32), 'a'.repeat(18)]);
    // Given just a width, anything wider is
    expect(words(name, 200)).toEqual([name.slice(0, 20), name.slice(20)]);
  });
});

describe('laying out lists', () => {
  const perLetter = (from: number, to: number) => (to - from) * 10;

  it('lines up the later lines of an item with its words', () => {
    const lines = layoutLines('• pays for it', 90, perLetter);
    expect(lines.length).toBe(2);
    expect(lines[0].hang).toBe(0);
    expect(lines[1].hang).toBe(20);
  });

  it('keeps a centred list in one column', () => {
    const lines = layoutLines('Title\n• a\n• longer', 200, perLetter);
    const [title, a, longer] = lineOffsets(lines, 200, 'center');
    expect(title).toBe(75);
    expect(a).toBe(longer);
    expect(longer).toBe(60);
  });
});
