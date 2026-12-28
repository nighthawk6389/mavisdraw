import { describe, expect, it } from 'vitest';
import {
  fromMarkdownTable,
  fromTsv,
  looksLikeCells,
  markdownTableAt,
  toMarkdownTable,
  toTsv,
} from '../index';

describe('cells as a spreadsheet copies them', () => {
  it('go there and back, lines, tabs and quotes in them included', () => {
    const rows = [
      ['Name', 'Notes', ''],
      ['API', 'two\nlines', 'a "quoted" word'],
      ['', 'a\ttab', '"'],
    ];
    expect(fromTsv(toTsv(rows))).toEqual(rows);
  });

  it('are read as Excel ends them, and evened out', () => {
    expect(fromTsv('a\tb\r\nc\r\n')).toEqual([
      ['a', 'b'],
      ['c', ''],
    ]);
    // A quote that isn't around the cell is just a quote
    expect(fromTsv('5" pipe\t"half" done')).toEqual([['5" pipe', '"half" done']]);
  });

  it('are told from words and code', () => {
    expect(looksLikeCells('a\tb\nc\td')).toBe(true);
    expect(looksLikeCells('a\t"b\nmore"\nc\td')).toBe(true);
    expect(looksLikeCells('just a line')).toBe(false);
    expect(looksLikeCells('one\tline')).toBe(false);
    expect(looksLikeCells('\tif (x) {\n\treturn;\n\t}')).toBe(false);
    expect(looksLikeCells('a\tb\nno tabs')).toBe(false);
  });
});

describe('Markdown tables', () => {
  it('go there and back, bars and lines in them included', () => {
    const rows = [
      ['Service', 'Owner'],
      ['a | b', 'two\nlines'],
      ['back\\slash', ''],
    ];
    expect(fromMarkdownTable(toMarkdownTable(rows))).toEqual(rows);
  });

  it('are read as people write them', () => {
    expect(fromMarkdownTable('a | b\n:--|--:\n1 | 2 | 3\n4')).toBeNull();
    expect(fromMarkdownTable('a | b\n:--|--:\n1 | 2 | 3\n| 4 |')).toEqual([
      ['a', 'b'],
      ['1', '2'],
      ['4', ''],
    ]);
  });

  it('aren’t seen where there are none', () => {
    expect(fromMarkdownTable('a | b\nc | d')).toBeNull();
    expect(fromMarkdownTable('a\n---')).toBeNull();
    expect(markdownTableAt(['x', '| a | b |', '|---|---|', '| 1 | 2 |', '', 'y'], 1)).toEqual({
      rows: [
        ['a', 'b'],
        ['1', '2'],
      ],
      lines: 3,
    });
  });
});
