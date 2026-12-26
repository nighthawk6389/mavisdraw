import { describe, expect, it } from 'vitest';
import type { TextRun } from '@mavisdraw/types';
import {
  breakLine,
  formatAt,
  formatRange,
  formatted,
  indentList,
  layoutLines,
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
