import { describe, expect, it } from 'vitest';
import type { MavisDrawScene, TableElement } from '@mavisdraw/types';
import { hasHeader, setHeader, tableWords, textRuns, writtenCells } from '@mavisdraw/math';
import { checkMarkdown } from '../check';
import { indexComponents } from '../components';
import { deserializeScene } from '../deserialize';
import { serializeScene } from '../serialize';

const MAP = `# Architecture: Shop

### Elements

- [rectangle] "API"
- [table] "Service · Owner"
  - link: https://wiki.example/owners
  | Service | Owner |
  | --- | --- |
  | Checkout | Payments \\| Risk |
  | Search | Discovery<br>(two people) |

### Connections

- "API" -->[listed in] "Service · Owner"
`;

const tableIn = (scene: MavisDrawScene) =>
  scene.elements.find((el) => el.type === 'table') as TableElement;

describe('tables in Markdown', () => {
  it('are read with their titles, rows, link and connections', () => {
    const scene = deserializeScene(MAP);
    const table = tableIn(scene);
    expect(tableWords(table)).toEqual([
      ['Service', 'Owner'],
      ['Checkout', 'Payments | Risk'],
      ['Search', 'Discovery\n(two people)'],
    ]);
    expect([hasHeader(table, 'row'), hasHeader(table, 'column')]).toEqual([true, false]);
    expect(table.link).toBe('https://wiki.example/owners');
    const arrow = scene.elements.find((el) => el.type === 'arrow');
    expect(arrow).toMatchObject({ endBinding: { elementId: table.id } });
    // Titles look like titles
    const [title] = writtenCells(table);
    expect(textRuns(title.text)).toEqual([{ text: 'Service', bold: true }]);
    // No label of its own, and not a component of the system
    expect(scene.elements.filter((el) => el.type === 'text')).toHaveLength(2);
    expect(indexComponents(scene).map((c) => c.label)).toEqual(['API']);
  });

  it('are written as they’re read', () => {
    const scene = deserializeScene(MAP);
    const written = serializeScene(scene);
    expect(written).toContain('- [table] "Service · Owner"');
    expect(written).toContain('  | Checkout | Payments \\| Risk |');
    expect(written).toContain('  | Search | Discovery<br>(two people) |');
    expect(written).toContain('- "API" -->[listed in] "Service · Owner"');
    expect(serializeScene(deserializeScene(written))).toBe(written);
  });

  it('keep which of their titles they have', () => {
    const scene = deserializeScene(MAP);
    const table = tableIn(scene);
    const as = (row: boolean, column: boolean) => {
      let next = { ...table, ...setHeader(table, 'row', row) } as TableElement;
      next = { ...next, ...setHeader(next, 'column', column) } as TableElement;
      const elements = scene.elements.map((el) => (el === table ? next : el));
      const back = tableIn(deserializeScene(serializeScene({ ...scene, elements })));
      expect(tableWords(back)).toEqual(tableWords(table));
      return [hasHeader(back, 'row'), hasHeader(back, 'column')];
    };
    expect(as(false, false)).toEqual([false, false]);
    expect(as(false, true)).toEqual([false, true]);
    expect(as(true, true)).toEqual([true, true]);
  });

  it('are read on their own too, with what’s formatted in them', () => {
    const table = tableIn(
      deserializeScene(
        '# Architecture: X\n\n| Key | Use |\n|:--|:-:|\n| `a` | **now** or [later](https://x.example) |\n',
      ),
    );
    expect(tableWords(table)).toEqual([
      ['Key', 'Use'],
      ['a', 'now or later'],
    ]);
    const runs = writtenCells(table).map(({ text }) => textRuns(text));
    expect(runs[2]).toEqual([{ text: 'a', code: true }]);
    expect(runs[3]).toEqual([
      { text: 'now', bold: true },
      { text: ' or ' },
      { text: 'later', link: 'https://x.example/' },
    ]);
  });

  it('with no rows have their name for titles, and the check says so', () => {
    const bare = '# Architecture: X\n\n### Elements\n\n- [table] "A · B"\n- [rectangle] "C"\n';
    expect(tableWords(tableIn(deserializeScene(bare)))).toEqual([
      ['A', 'B'],
      ['', ''],
    ]);
    expect(checkMarkdown(bare)).toEqual([
      { line: 5, message: expect.stringContaining('no rows') as string },
    ]);
    expect(checkMarkdown(MAP)).toEqual([]);
  });
});
