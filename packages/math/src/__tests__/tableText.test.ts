import type { TextRun } from '@mavisdraw/types';
import { describe, expect, it } from 'vitest';
import {
  formatted,
  fromMarkdownTable,
  fromTsv,
  looksLikeCells,
  markdownTableAt,
  markdownWords,
  plainMarkdown,
  plainText,
  textRuns,
  toMarkdown,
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
    expect(fromMarkdownTable(toMarkdownTable(rows))?.rows).toEqual(rows);
  });

  it('are read as people write them', () => {
    expect(fromMarkdownTable('a | b\n:--|--:\n1 | 2 | 3\n4')).toBeNull();
    const read = fromMarkdownTable('a | b\n:--|--:\n1 | 2 | 3\n| 4 |');
    expect(read?.aligned).toEqual([undefined, 'right']);
    expect(read?.rows).toEqual([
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

describe('a cell’s formats in Markdown', () => {
  const said: [string, TextRun[]][] = [
    ['**Bold** and *italic*', [{ text: 'Bold', bold: true }, { text: ' and ' }, { text: 'italic', italic: true }]],
    ['**_both_** ~~gone~~', [{ text: 'both', bold: true, italic: true }, { text: ' ' }, { text: 'gone', strike: true }]],
    ['`a*b` c', [{ text: 'a*b', code: true }, { text: ' c' }]],
    ['[Runbook](https://acme.com/x) here', [{ text: 'Runbook', link: 'https://acme.com/x' }, { text: ' here' }]],
  ]; // prettier-ignore

  it('are written, and read back', () => {
    for (const [written, runs] of said) {
      expect(toMarkdown(formatted(runs))).toBe(written);
      expect(textRuns(markdownWords(written))).toEqual(runs);
    }
  });

  it('close round the words, line by line', () => {
    const two = formatted([{ text: 'one \ntwo', bold: true }, { text: ' three' }]);
    expect(toMarkdown(two)).toBe('**one** \n**two** three');
  });

  it('leave out what Markdown can’t say', () => {
    const runs = [
      { text: 'a', underline: true },
      { text: 'b', color: '#e03131', link: 'diagram:x' },
    ];
    expect(toMarkdown(formatted(runs))).toBe('ab');
  });

  it('are the same after any number of rounds, whatever the words', () => {
    const words = [
      'a',
      'b*',
      '*',
      '_x_',
      'snake_case',
      '`',
      '~~',
      '[a](b)',
      ' ',
      '\n',
      '<',
      '**',
      '|',
      '&#42;',
      '\\',
    ];
    const looks = ['bold', 'italic', 'strike', 'code'] as const; // prettier-ignore
    let seed = 7;
    const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    // (One `expect` for all of them: thousands take longer than the work)
    const wrong: string[] = [];
    for (let i = 0; i < 3000; i++) {
      const runs = Array.from({ length: 1 + pick(4) }, (): TextRun => {
        const run: TextRun = { text: Array.from({ length: 1 + pick(3) }, () => words[pick(words.length)]).join('') };
        for (const look of looks) if (pick(4) === 0) run[look] = true;
        if (pick(8) === 0) run.link = 'https://acme.com/a_(b)';
        return run;
      }); // prettier-ignore
      const once = toMarkdown(formatted(runs));
      const read = markdownWords(once);
      const twice = toMarkdown(read);
      const same = twice === once && toMarkdown(markdownWords(twice)) === once;
      if (read.text !== plainText(runs) || !same) wrong.push(once);
    }
    expect(wrong).toEqual([]);
  }, 30_000);

  it('a column’s alignment goes there and back', () => {
    const written = toMarkdownTable(
      [
        ['a', 'b', 'c'],
        ['1', '2', '3'],
      ],
      ['left', 'center', 'right'],
    );
    expect(written.split('\n')[1]).toBe('| --- | :---: | ---: |');
    expect(fromMarkdownTable(written)?.aligned).toEqual([undefined, 'center', 'right']);
    expect(fromMarkdownTable('| a |\n| --- |')).toEqual({ rows: [['a']], lines: 2 });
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
