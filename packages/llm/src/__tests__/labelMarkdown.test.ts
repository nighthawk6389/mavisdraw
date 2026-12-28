import type {
  FrameElement,
  MavisElement,
  PortalElement,
  TextElement,
  TextRun,
} from '@mavisdraw/types';
import { formatted, textRuns, type FormattedText } from '@mavisdraw/math';
import { describe, expect, it } from 'vitest';
import {
  checkMarkdown,
  deserializeScene,
  getBoundLabel,
  namedAs,
  nameKey,
  readLabel,
  readName,
  relabelled,
  serializeScene,
  writtenDetails,
  writtenLabel,
  writtenName,
  writtenOnConnection,
} from '../index';

const runs = (...parts: (string | TextRun)[]): FormattedText =>
  formatted(parts.map((part) => (typeof part === 'string' ? { text: part } : part)));

describe('a name with its formats', () => {
  it.each<[string, FormattedText, string]>([
    ['plain', runs('Orders API'), 'Orders API'],
    ['bold', runs('Orders ', { text: 'API', bold: true }), 'Orders **API**'],
    [
      'a link',
      runs({ text: 'Orders', link: 'https://acme.com/a_(b)' }, ' API'),
      '[Orders](https://acme.com/a_%28b%29) API',
    ],
    ['several lines', runs('Orders\n', { text: '(Java)', italic: true }), 'Orders<br>*(Java)*'],
    ['code', runs({ text: 'orders-api', code: true }), '`orders-api`'],
    ['a name that has marks', runs('*.acme.com and *'), '*.acme.com and *'],
    ['a name that looks formatted', runs('_orders_'), '&#95;orders&#95;'],
    ['a tag that is in the name', runs('the <br> tag'), 'the &#60;br> tag'],
    ['a list’s items, in a note', runs('To do\n• pay\n   • card'), 'To do<br>• pay<br>   • card'],
  ])('%s', (_, label, written) => {
    expect(writtenLabel(label)).toBe(written);
    expect(readLabel(written).text).toBe(label.text);
    expect(writtenLabel(readLabel(written))).toBe(written);
    // …and it's called the same wherever it's said
    expect(readName(written)).toBe(readName(writtenName(label.text)));
  });

  it('can’t have the quotes it’s written in', () => {
    expect(writtenLabel(runs('The ', { text: '"big"', bold: true }, ' one'))).toBe(
      "The **'big'** one",
    );
  });

  it('is the same name however it’s written', () => {
    for (const written of [
      'Orders API',
      '**Orders** API',
      'orders<br>api',
      ' [Orders](x) `API` ',
    ]) {
      expect(nameKey(written)).toBe('orders api');
    }
    expect(nameKey('snake_case_name')).toBe('snake_case_name');
    expect(readName('**')).toBe('**');
  });
});

describe('what a connection says', () => {
  it.each<[string, FormattedText, string]>([
    ['bold', runs({ text: 'REST', bold: true }), '**REST**'],
    [
      'a link',
      runs('see ', { text: 'docs', link: 'https://a.co/x' }),
      'see [docs](https://a.co/x)',
    ],
    ['brackets in pairs', runs('GET /orders/[id]'), 'GET /orders/[id]'],
    ['one alone', runs('a ] b'), 'a &#93; b'],
    ['one in bold words', runs({ text: 'x[', bold: true }), '**x&#91;**'],
  ])('%s', (_, label, written) => {
    expect(writtenOnConnection(label)).toBe(written);
    const scene = deserializeScene(
      `### Elements\n\n- [rectangle] "A"\n- [rectangle] "B"\n\n### Connections\n\n- "A" -->[${written}] "B"`,
    );
    const byId = new Map(scene.elements.map((el) => [el.id, el]));
    const arrow = scene.elements.find((el) => el.type === 'arrow')!;
    const said = getBoundLabel(arrow, byId)!;
    expect(said.text).toBe(label.text);
    expect(writtenOnConnection(said)).toBe(written);
  });
});

describe('the name of a nested system or a frame', () => {
  const portal = (more: Partial<PortalElement> = {}) =>
    ({ id: 'p', type: 'portal', portalStyle: 'card', label: 'Billing', ...more }) as PortalElement;

  it('is written with its formats, and plain wherever else it’s said', () => {
    const scene = deserializeScene(
      '### Elements\n\n- [portal] "*Billing* `v2`"\n- [rectangle] "Web"\n\n### Connections\n\n- "Web" --> "Billing v2"',
    );
    const read = scene.elements.find((el) => el.type === 'portal') as PortalElement;
    expect(read).toMatchObject({
      label: 'Billing v2',
      runs: [{ text: 'Billing', italic: true }, { text: ' ' }, { text: 'v2', code: true }],
    });
    const written = serializeScene(scene);
    expect(written).toContain('- [portal] "*Billing* `v2`"');
    expect(written).toContain('- "Web" --> "Billing v2"');
    const frame = { ...read, id: 'f', type: 'frame', name: 'Team A' } as unknown as FrameElement;
    const runs = [{ text: 'Team ' }, { text: 'A', bold: true }];
    expect(
      serializeScene({ ...scene, elements: [...scene.elements, { ...frame, runs }] }),
    ).toContain('- [frame] "Team **A**"');
  });

  it('changes with its formats: those not said stay, and those Markdown can’t say', () => {
    const was = portal({
      runs: [
        { text: 'Bill', color: '#e03131' },
        { text: 'ing', italic: true },
      ],
    });
    expect(namedAs(was, { name: 'Billing API' })).toEqual({
      label: 'Billing API',
      runs: [
        { text: 'Bill', color: '#e03131' },
        { text: 'ing API', italic: true },
      ],
    });
    expect(namedAs(was, { written: 'Billing **v2**' })).toEqual({
      label: 'Billing v2',
      runs: [
        { text: 'Bill', color: '#e03131', bold: false },
        { text: 'ing ', bold: false },
        { text: 'v2' },
      ],
    });
    expect(namedAs(portal(), { written: 'Orders' })).toEqual({ label: 'Orders' });
  });
});

describe('a map’s labels', () => {
  const markdown = [
    '# Architecture: Shop',
    '',
    '### Elements',
    '',
    '- [rectangle] "**Orders** API<br>(Java)" → connected to "Orders DB", "Say, what"',
    '  - text: • takes [payments](https://acme.com/pay)',
    '  - text:    • by *card*',
    '- [cylinder] "`Orders` DB"',
    '- [rectangle] "Ask **Sam**<br>• about X" (pattern: sticky-note)',
    '- [rectangle] "Say, what"',
    '- [portal] "Billing **v2**"',
    '',
    '### Connections',
    '',
    '- "Orders API (Java)" -->[**SQL**, _slow_] "Orders DB"',
    '- "Orders API (Java)" --> "Say, what"',
    '',
  ].join('\n');

  it('come back as they were written', () => {
    const scene = deserializeScene(markdown);
    const once = serializeScene(scene);
    expect(once.split('\n').slice(0, 11)).toEqual(markdown.split('\n').slice(0, 11));
    expect(once).toContain('-->[**SQL**, *slow*] "Orders DB"');
    expect(serializeScene(deserializeScene(once))).toBe(once);
    expect(checkMarkdown(markdown)).toEqual([]);
  });

  it('are joined and linked by name, in formats or not', () => {
    const scene = deserializeScene(
      [
        '### Elements',
        '- [rectangle] "**Orders**"',
        '  - link: "Untitled" › "*Ledger*"',
        '- [rectangle] "Ledger"',
        '- [table] "Team · Now"',
        '  | Team | Now |',
        '  | --- | --- |',
        '  | **Pay** |  |',
        '  - in "**Pay**", "Now": "**Ledger**"',
        '### Connections',
        '- "**Orders**" --> "Ledger"',
        '- "Orders" --> "Team · Now" › "**Pay**"',
      ].join('\n'),
    );
    const written = serializeScene(scene);
    expect(written).toContain('- "Orders" --> "Ledger"');
    expect(written).toContain('- "Orders" --> "Team · Now" › "Pay"');
    expect(written).toContain('- link: "Untitled" › "Ledger"');
    expect(written).toContain('- in "Pay", "Now": "Ledger"');
  });

  it('are read quickly, whatever they say', () => {
    const long = 20_000;
    for (const hostile of [
      '['.repeat(long),
      '[]'.repeat(long),
      '**'.repeat(long),
      '<br>'.repeat(long),
      '[a](b'.repeat(long),
      '_ '.repeat(long),
    ]) {
      const from = performance.now();
      deserializeScene(
        `### Elements\n- [rectangle] "${hostile}"\n  - text: ${hostile}\n### Connections\n- "A" -->[${hostile}] "B"`,
      );
      expect(performance.now() - from).toBeLessThan(2_000);
    }
  });

  it('say what they said, whatever formats they had', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const words = ['API', '*', '_x_', 'a[b]', '`c`', ' ', 'and ', '~~', ']', '&#42;', '1. ', '('];
    for (let i = 0; i < 400; i++) {
      const label = formatted(
        Array.from({ length: 1 + random(5) }, () => ({
          text: words[random(words.length)],
          ...(random(3) === 0 && { bold: true }),
          ...(random(4) === 0 && { italic: true }),
          ...(random(5) === 0 && { strike: true }),
          ...(random(6) === 0 && { link: 'https://acme.com/' }),
        })),
      );
      for (const write of [writtenLabel, writtenOnConnection]) {
        const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
        const written = write(label);
        expect(flat(readLabel(written).text), written).toBe(flat(label.text));
        expect(write(readLabel(written))).toBe(written);
      }
    }
  });
});

describe('a label changed', () => {
  const label = runs(
    { text: 'Orders', bold: true, color: '#e03131' },
    ' API\n• takes ',
    { text: 'payments', underline: true },
    '\n• ships',
  );
  const said = (change: Parameters<typeof relabelled>[1], of = label) => {
    const next = relabelled(of, change);
    return { text: next.text, runs: textRuns(next).filter((run) => Object.keys(run).length > 1) };
  };

  it('keeps the formats of the words that stay when it’s renamed', () => {
    expect(said({ name: 'Orders service' })).toEqual({
      text: 'Orders service\n• takes payments\n• ships',
      runs: [
        { text: 'Orders', bold: true, color: '#e03131' },
        { text: 'payments', underline: true },
      ],
    });
    // (Already called that)
    expect(relabelled(label, { name: ' Orders  API' })).toBe(label);
    expect(said({ name: 'orders API' }).text).toBe('orders API\n• takes payments\n• ships');
  });

  it('of a note or a connection is all name', () => {
    const note = runs('Ask Sam\n• about ', { text: 'X', bold: true });
    expect(relabelled(note, { name: 'Ask Ada' }, true).text).toBe('Ask Ada');
    expect(relabelled(note, { written: 'Ask **Ada**' }, true)).toEqual(
      runs('Ask ', { text: 'Ada', bold: true }),
    );
    expect(relabelled(note, { under: '• x' }, true)).toBe(note);
  });

  it('has the formats written, and still its colours, which Markdown can’t say', () => {
    expect(said({ written: 'Orders **API**' }).runs.slice(0, 2)).toEqual([
      { text: 'Orders', color: '#e03131' },
      { text: 'API', bold: true },
    ]);
  });

  it('says something else under its name, line by line', () => {
    expect(said({ under: '• **refunds**\n• takes payments' })).toEqual({
      text: 'Orders API\n• refunds\n• takes payments',
      runs: [
        { text: 'Orders', bold: true, color: '#e03131' },
        { text: 'refunds', bold: true },
        { text: 'payments', underline: true },
      ],
    });
    expect(said({ under: '' }).text).toBe('Orders API');
    expect(said({ name: 'Sales', under: '• x' }).text).toBe('Sales\n• x');
  });

  it('that’s only a list is called by its first item', () => {
    const list = runs('• pay\n• ship');
    expect(said({ under: '• pay\n• refund' }, list).text).toBe('• pay\n• refund');
    expect(said({ under: '• charge' }, list).text).toBe('pay\n• charge');
    expect(said({ name: 'Orders' }, list).text).toBe('Orders\n• pay\n• ship');
    expect(said({ name: 'Orders', under: '• pay' }, runs('')).text).toBe('Orders\n• pay');
  });

  it('is written under its name as it reads', () => {
    expect(writtenDetails(label)).toEqual(['• takes payments', '• ships']);
    expect(writtenDetails(runs('Orders'))).toEqual([]);
    expect(writtenDetails(runs('Orders\n• ', { text: 'a', code: true }, '\n  b'))).toEqual([
      '• `a`',
      '  b',
    ]);
  });
});

it('reads a bound label with its formats', () => {
  const text = { id: 't', type: 'text', ...runs(' ', { text: 'Pay', bold: true }, ' ') };
  const shape = { boundElements: [{ id: 't', type: 'text' }] } as unknown as MavisElement;
  const map = new Map([['t', text as unknown as TextElement as MavisElement]]);
  expect(getBoundLabel(shape, map)).toEqual({ text: 'Pay', runs: [{ text: 'Pay', bold: true }] });
});
