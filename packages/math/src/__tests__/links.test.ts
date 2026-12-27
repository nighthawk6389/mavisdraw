import { describe, it, expect } from 'vitest';
import { connectorBadge, diagramLink, linkName, parseLink, webAddress, webLink } from '../links';

describe('a stored link', () => {
  it('is a web page, an address to write to, or a diagram', () => {
    expect(parseLink('https://acme.com/runbook?x=1#top')).toEqual({
      kind: 'web',
      url: 'https://acme.com/runbook?x=1#top',
    });
    expect(parseLink('mailto:ops@acme.com')).toEqual({ kind: 'web', url: 'mailto:ops@acme.com' });
    expect(parseLink(diagramLink('abc'))).toEqual({ kind: 'diagram', id: 'abc' });
    const shape = parseLink(diagramLink('abc', 's#1'));
    expect(shape).toEqual({ kind: 'diagram', id: 'abc', shape: 's#1' });
  });

  it('is nothing when it would run script, read files, or not open at all', () => {
    for (const bad of [
      'javascript:alert(1)',
      ' JavaScript:alert(1)',
      'java\nscript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:x',
      'file:///etc/passwd',
      'blob:https://acme.com/1',
      'acme.com',
      'diagram:',
      'diagram:#s1',
      '',
      `https://acme.com/${'a'.repeat(3000)}`,
      null,
      undefined,
      42,
      { href: 'https://acme.com' },
    ]) {
      expect(parseLink(bad)).toBeNull();
    }
  });

  it('cannot break out of an attribute: quotes and brackets are encoded', () => {
    expect(webLink('https://acme.com/"><script>')).toBe('https://acme.com/%22%3E%3Cscript%3E');
  });
});

describe('a typed address', () => {
  it('is completed when it has no https://', () => {
    expect(webAddress(' acme.com/runbook ')).toBe('https://acme.com/runbook');
    expect(webAddress('wiki.acme.internal:8443/x')).toBe('https://wiki.acme.internal:8443/x');
    expect(webAddress('localhost:3000/p/1')).toBe('http://localhost:3000/p/1');
    expect(webAddress('ops@acme.com')).toBe('mailto:ops@acme.com');
    expect(webAddress('http://go/runbook')).toBe('http://go/runbook');
  });

  it('is not one when it reads as words, a version or a script', () => {
    for (const text of ['Payments', 'order service', 'v1.2', '', 'javascript:alert(1)', 'a/b']) {
      expect(webAddress(text)).toBeNull();
    }
  });

  it('is shown without what people leave out', () => {
    expect(linkName('https://www.acme.com/')).toBe('acme.com');
    expect(linkName('https://acme.com/runbook')).toBe('acme.com/runbook');
    expect(linkName('mailto:ops@acme.com')).toBe('ops@acme.com');
  });
});

describe('a connector’s badge', () => {
  const label = { width: 60, height: 20 };
  it('sits above a line across and right of one going down, whichever way it’s drawn', () => {
    for (const across of [
      [
        [0, 0],
        [100, 0],
      ],
      [
        [100, 0],
        [0, 0],
      ],
    ] as Array<Array<[number, number]>>) {
      const at = connectorBadge(across, [50, 0], null);
      expect([at.x, at.y]).toEqual([50, 0]);
      expect(at.dx).toBeCloseTo(0);
      expect(at.dy).toBeCloseTo(-16);
      const down = across.map(([x]) => [0, x] as [number, number]);
      const beside = connectorBadge(down, [0, 50], null);
      expect(beside.dx).toBeCloseTo(16);
      expect(beside.dy).toBeCloseTo(0);
    }
  });

  it('goes by the stretch its label is on', () => {
    const elbow: Array<[number, number]> = [
      [0, 0],
      [50, 0],
      [50, 100],
      [100, 100],
    ];
    expect(connectorBadge(elbow, [50, 50], null).dx).toBeCloseTo(16);
    expect(connectorBadge(elbow, [80, 100], null).dy).toBeCloseTo(-16);
  });

  it('clears the label, on the side the line leaves free', () => {
    const at = (x: number, y: number) =>
      connectorBadge(
        [
          [-x, -y],
          [x, y],
        ],
        [0, 0],
        label,
      );
    expect(at(100, 0)).toEqual({ x: 30, y: -10, dx: 0, dy: -16 });
    expect(at(100, -40)).toEqual({ x: -30, y: -10, dx: 0, dy: -16 });
    expect(at(100, 40)).toEqual({ x: 30, y: -10, dx: 0, dy: -16 });
    expect(at(0, 100)).toMatchObject({ x: 30, dx: 16, dy: 0 });
    expect(at(0, 100).y).toBeCloseTo(0);
    expect(at(40, -100)).toEqual({ x: 30, y: 10, dx: 16, dy: 0 });
  });

  it('is somewhere for a line with no length', () => {
    const at = connectorBadge([[5, 5]], [5, 5], null);
    expect([at.x, at.y, at.dx, at.dy].every(Number.isFinite)).toBe(true);
  });
});
