import { describe, expect, it } from 'vitest';
import type { Arrowhead, LinearElement, MavisElement, RectangleElement } from '@mavisdraw/types';
import { indexComponents } from '../components.js';
import { connectorLook, readConnector, writtenConnector } from '../connector.js';
import { deserializeScene, type WrittenScene } from '../deserialize.js';
import { buildProjectModel } from '../model.js';
import { serializeScene } from '../serialize.js';

const drawn = (written: string) => connectorLook(readConnector(written)!) as LinearElement;
const map = (...connections: string[]) =>
  deserializeScene(
    `# Architecture: Map\n### Elements\n- [rectangle] "A"\n- [rectangle] "B"\n### Connections\n${connections.join('\n')}`,
  );
const connectorsOf = (scene: WrittenScene) =>
  scene.elements.filter((el): el is LinearElement => el.type === 'arrow' || el.type === 'line');
const connectionsIn = (scene: WrittenScene) =>
  serializeScene(scene)
    .split('\n')
    .filter((line) => /^- "/.test(line));

describe('how a connector is written', () => {
  it.each([
    ['-->', 'none', 'arrow', 'solid'],
    ['<-->', 'arrow', 'arrow', 'solid'],
    ['---', 'none', 'none', 'solid'],
    ['-.->', 'none', 'arrow', 'dashed'],
    ['<-.->', 'arrow', 'arrow', 'dashed'],
    ['-.-', 'none', 'none', 'dashed'],
    ['||--o{', 'one', 'zero-or-many', 'solid'],
    ['}|..||', 'one-or-many', 'one', 'dashed'],
    ['|o--{', 'zero-or-one', 'many', 'solid'],
    ['--|>', 'none', 'triangle-outline', 'solid'],
    ['..|>', 'none', 'triangle-outline', 'dashed'],
    ['*--', 'diamond', 'none', 'solid'],
    ['o-->', 'diamond-outline', 'arrow', 'solid'],
    ['--|', 'none', 'bar', 'solid'],
  ])('%s: %s, %s, %s; and the same again', (written, start, end, stroke) => {
    const [again] = connectorsOf(map(`- "A" ${written}[uses] "B"`));
    expect([again.startArrowhead, again.endArrowhead, again.strokeStyle]).toEqual([
      start,
      end,
      stroke,
    ]);
    expect(connectionsIn(map(`- "A" ${written}[uses] "B"`))).toEqual([
      `- "A" ${written}[uses] "B"`,
    ]);
  });

  it('reads the longer and thicker ones people write too, and nothing that isn’t one', () => {
    for (const [written, as] of Object.entries({ '---->': '-->', '==>': '-->', '-..->': '-.->' })) {
      expect(writtenConnector(drawn(written))).toBe(as);
    }
    for (const not of ['', '->', 'to', '-->|yes|', '<', '--x--']) {
      expect(readConnector(not)).toBeNull();
    }
    expect(connectorsOf(map('- "A" to "B"', '- "A" -> "B"'))).toEqual([]);
  });

  it('other heads are arrows here', () => {
    const headed = (endArrowhead: Arrowhead) => ({ ...drawn('-->'), endArrowhead });
    expect(writtenConnector(headed('triangle'))).toBe('-->');
    expect(writtenConnector(headed('dot'))).toBe('-->');
  });

  it('doesn’t dawdle over a long line of dashes', () => {
    const before = performance.now();
    map(
      `- "A" ${'-'.repeat(50_000)}`,
      `- "A" -${'.'.repeat(50_000)}`,
      `- "A" ${'|o'.repeat(9000)}`,
    );
    expect(performance.now() - before).toBeLessThan(500);
  });
});

describe('an arrow drawn from what it points to', () => {
  /** B is where it starts, and its only head is there. */
  const back = (head: Arrowhead = 'arrow') => {
    const scene = map('- "A" -->[calls] "B"');
    const [arrow] = connectorsOf(scene);
    const { startBinding, endBinding } = arrow;
    Object.assign(arrow, { startBinding: endBinding, endBinding: startBinding });
    Object.assign(arrow, { startArrowhead: head, endArrowhead: 'none' });
    return scene;
  };

  it('is written the way it points, and read so by agents and the model', () => {
    const scene = back();
    expect(serializeScene(scene)).toContain('- [rectangle] "A" → connected to "B"\n');
    expect(connectionsIn(scene)).toEqual(['- "A" -->[calls] "B"']);
    const components = indexComponents(scene);
    expect(components.find((c) => c.label === 'A')?.outgoing).toEqual([
      { to: 'B', label: 'calls' },
    ]);
    const model = buildProjectModel(scene);
    const name = (id: string) => model.components.find((c) => c.id === id)?.name;
    expect(model.relationships.map((r) => [name(r.sourceId), name(r.targetId)])).toEqual([
      ['A', 'B'],
    ]);
  });

  it('(what it’s made of, or how many, says no direction)', () => {
    expect(connectionsIn(back('diamond'))).toEqual(['- "B" *--[calls] "A"']);
    expect(connectionsIn(back('one'))).toEqual(['- "B" ||--[calls] "A"']);
  });
});

describe('a sequence diagram', () => {
  it('has its messages in order, between those who take part (not the bars on their lines)', () => {
    const scene = map('- "B" -.->[**200**] "A"', '- "A" -->[Sign in] "B"', '- "A" -->[Check] "A"');
    const [a, b] = scene.elements.filter((el): el is RectangleElement => el.type === 'rectangle');
    Object.assign(a, { x: 0, y: 0, width: 160, height: 400, stencil: 'lifeline' });
    Object.assign(b, { x: 300, y: 0, width: 160, height: 400, stencil: 'lifeline' });
    // B is busy from the first message to the last
    const bar = { ...b, id: 'bar', x: 374, y: 80, width: 12, height: 200, boundElements: [] };
    delete (bar as Partial<RectangleElement>).stencil;
    scene.elements.push(bar as MavisElement);
    const [answer, ask, check] = connectorsOf(scene);
    Object.assign(answer, { y: 280, startBinding: { elementId: 'bar', gap: 0 } });
    Object.assign(ask, { y: 80, endBinding: { elementId: 'bar', gap: 0 } });
    Object.assign(check, { y: 40, endBinding: { elementId: a.id, gap: 0 } });
    // (Something as small that isn't on a line is a shape like any other)
    scene.elements.push({ ...bar, id: 'note', x: 600 } as MavisElement);

    const written = serializeScene(scene);
    expect(written).toContain('- [rectangle] "A" (pattern: lifeline) → connected to "B"\n');
    expect(written.match(/"rectangle_/g)).toHaveLength(1);
    expect(connectionsIn(scene)).toEqual([
      '- "A" -->[Check] "A"',
      '- "A" -->[Sign in] "B"',
      '- "B" -.->[**200**] "A"',
    ]);
  });
});
