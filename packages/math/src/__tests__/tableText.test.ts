import { describe, expect, it } from 'vitest';
import {
  fromMarkdownTable,
  fromTsv,
  looksLikeCells,
  markdownTableAt,
  markdownWords,
  plainMarkdown,
  textRuns,
  toMarkdownTable,
  toTsv,
  writtenAreas,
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

describe('words in a Markdown table', () => {
  const read = (written: string) => textRuns(markdownWords(written));

  it('are read with their formats', () => {
    expect(read('**now** or `later`, *not* ~~never~~')).toEqual([
      { text: 'now', bold: true },
      { text: ' or ' },
      { text: 'later', code: true },
      { text: ', ' },
      { text: 'not', italic: true },
      { text: ' ' },
      { text: 'never', strike: true },
    ]);
    expect(read('[**docs**](https://x.example/a_(b))')).toEqual([
      { text: 'docs', bold: true, link: 'https://x.example/a_(b)' },
    ]);
  });

  it('that only look like it are left alone', () => {
    for (const plain of ['2 * 3 * 4', '__init__.py', 'a[0](x y)', '**', 'a ~ b', '']) {
      expect(markdownWords(plain)).toEqual({ text: plain });
    }
  });

  it('that no link should open, open nothing', () => {
    expect(read('[x](javascript:alert)')).toEqual([{ text: 'x' }]);
  });

  it('written plain are read as they were', () => {
    for (const words of ['*args and **kwargs**', '`x`', '[a](b)', 'plain', 'a | b']) {
      expect(markdownWords(plainMarkdown(words))).toEqual({ text: words });
    }
    expect(plainMarkdown('2 * 3')).toBe('2 * 3');
  });

  it('take no time to read, however they’re written', () => {
    const start = performance.now();
    for (const part of ['[a](', '[', '**', '*a ', '`', '~~x', '[a](x(', '(']) {
      markdownWords(part.repeat(20_000));
    }
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe('merged cells in Markdown', () => {
  it('are marked left and up, and only when they make a rectangle', () => {
    expect(
      writtenAreas([
        ['a', '<', 'b'],
        ['^', '<', 'c'],
        ['^', 'd', '<'],
      ]),
    ).toEqual([
      // (An L is no cell: they're apart)
      [{ words: 'a' }, { words: '' }, { words: 'b' }],
      [{ words: '' }, { words: '' }, { words: 'c' }],
      [{ words: '' }, { words: 'd', over: [1, 2] }, { words: '' }],
    ]);
    expect(writtenAreas([['<', '^']])).toEqual([[{ words: '' }, { words: '' }]]);
    expect(plainMarkdown('<')).toBe('&#60;');
    expect(markdownWords('&#94;').text).toBe('^');
    expect(plainMarkdown('a < b')).toBe('a < b');
  });
});
