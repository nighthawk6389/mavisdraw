import { describe, it, expect } from 'vitest';
import type { MavisElement } from '@mavisdraw/types';
import { renderSvgMarkup, safeColor, escapeXml, num } from '../svgMarkup';

const base = {
  diagramId: 'd',
  angle: 0,
  opacity: 100,
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  fillStyle: 'none',
  strokeWidth: 2,
  strokeStyle: 'solid',
  roughness: 1,
  seed: 7,
  renderMode: 'clean',
  layerId: 'default',
  groupIds: [],
  isLocked: false,
  isDeleted: false,
  boundElements: [],
  version: 1,
  updatedAt: 1,
};

const el = (extra: Record<string, unknown>) => ({ ...base, ...extra }) as unknown as MavisElement;

const rect = el({ id: 'r', type: 'rectangle', x: 0, y: 0, width: 120, height: 60, roundness: 8 });
const label = el({
  id: 't',
  type: 'text',
  x: 10,
  y: 20,
  // Wide enough to stay on one line (labels wrap at their width)
  width: 220,
  height: 20,
  text: 'Orders <API> & "co"',
  fontSize: 16,
  fontFamily: 'hand-drawn',
  textAlign: 'center',
  verticalAlign: 'middle',
  lineHeight: 1.25,
  containerId: 'r',
});
const portal = el({
  id: 'p',
  type: 'portal',
  x: 200,
  y: 0,
  width: 160,
  height: 90,
  label: 'Payments',
  targetDiagramId: 'child-1',
  thumbnailDataUrl: null,
  portalStyle: 'card',
  githubLink: null,
});
const arrow = el({
  id: 'a',
  type: 'arrow',
  x: 120,
  y: 30,
  width: 80,
  height: 0,
  points: [
    [0, 0],
    [80, 0],
  ],
  startBinding: null,
  endBinding: null,
  routingMode: 'straight',
  startArrowhead: 'none',
  endArrowhead: 'arrow',
});

describe('renderSvgMarkup', () => {
  it('draws shapes, labels, arrows and portals in a standalone SVG', () => {
    const svg = renderSvgMarkup([rect, label, portal, arrow]);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-24 -24')).toBe(true);
    expect(svg).toContain('<rect width="120" height="60" rx="8"');
    expect(svg).toContain('Orders &lt;API&gt; &amp; &quot;co&quot;');
    expect(svg).toContain('>Payments</tspan>');
    // The arrowhead: two strokes to the tip, as on the canvas (not a closed triangle)
    expect(svg).toMatch(/<path d="M 7[\d.]+ 5 L 80 0 L 7[\d.]+ -5" fill="none"/);
    expect(svg).toContain(`font-family="'Architects Daughter', 'Segoe Print'`);
  });

  it('a head on a curve points the way the curve arrives, and an outlined one hides the line', () => {
    const curved = {
      ...arrow,
      routingMode: 'curved',
      startArrowhead: 'circle',
    } as MavisElement;
    const svg = renderSvgMarkup([curved]);
    // The same curve as the canvas draws
    expect(svg).toMatch(/<path d="M 0 0 C [^"]* 80 0" fill="none"/);
    // Its end is turned with the curve: the two strokes aren't level
    const head = /<path d="M ([\d.-]+) ([\d.-]+) L 80 0 L ([\d.-]+) ([\d.-]+)" fill="none"/.exec(
      svg,
    )!;
    expect(Math.abs(Number(head[2]) + Number(head[4]))).toBeGreaterThan(2);
    expect(svg).toMatch(/<path d="M 0 0 A [^"]*Z" fill="#ffffff"/);
  });

  it('a curved connector with bends is a smooth curve through them, as on the canvas', () => {
    const curved = {
      ...arrow,
      routingMode: 'curved',
      points: [
        [0, 0],
        [40, -40],
        [80, 0],
      ],
    } as MavisElement;
    const svg = renderSvgMarkup([curved]);
    // Cubic segments ending on each bend, not straight lines between them
    expect(svg).toMatch(/<path d="M 0 0 C [^"]* 40 -40 C [^"]* 80 0"/);
    expect(svg).not.toContain('L 40 -40');
  });

  it('a pen drawing is as smooth as on the canvas, and drawn by hand in the hand-drawn style', () => {
    const points = [
      [0, 0],
      [20, 40],
      [40, 0],
      [60, 40],
    ];
    const drawing = el({ id: 'f', type: 'freedraw', x: 0, y: 0, width: 60, height: 40, points });
    expect(renderSvgMarkup([drawing])).toContain('d="M0 0Q20 40 30 20Q40 0 50 20L60 40"');
    const sketched = renderSvgMarkup([drawing], { renderMode: 'sketchy' });
    expect(sketched).not.toContain('Q20 40');
    expect(sketched).toMatch(/<path d="M[^"]*C/);
  });

  it('centres connector labels on the route, on a backdrop the line does not cross', () => {
    const onArrow = { ...arrow, boundElements: [{ id: 'al', type: 'text' }] } as MavisElement;
    const arrowLabel = el({
      ...label,
      id: 'al',
      text: 'HTTPS',
      fontFamily: 'sans-serif',
      containerId: 'a',
      x: 999, // stale position: the route decides
      y: 999,
    });
    const svg = renderSvgMarkup([onArrow, arrowLabel], { theme: 'dark' });
    // Middle of 120→200 at y=30
    expect(svg).toMatch(
      /<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="[\d.]+" rx="4" fill="#0d1117" \/><text[^>]*text-anchor="middle"><tspan x="160"/,
    );
    expect(svg).toContain('>HTTPS</tspan>');
    expect(svg).not.toContain('translate(999');
    // Slid along it: a quarter of the way from 120 to 200
    const slid = { ...onArrow, labelPosition: 0.25 } as MavisElement;
    expect(renderSvgMarkup([slid, arrowLabel])).toContain('<tspan x="140"');
    // Put off it: as far as it was dragged, hiding no more than what's behind its words
    const off = { ...onArrow, labelOffset: [10, -40] } as MavisElement;
    const beside = renderSvgMarkup([off, arrowLabel], { theme: 'dark' });
    expect(beside).toContain('<tspan x="170"');
    const [, top, height] =
      /<rect x="[\d.]+" y="(-?[\d.]+)" width="[\d.]+" height="([\d.]+)" rx="4"/
        .exec(beside)!
        .map(Number);
    expect(top + height).toBeLessThan(10);
    // A long one wraps, as in the editor
    const long = { ...arrowLabel, text: 'publishes order events to the fulfilment service' };
    expect(renderSvgMarkup([onArrow, long]).match(/<tspan /g)!.length).toBeGreaterThan(1);
  });

  it('writes a connector’s label on the colour of the box it is in', () => {
    const arrowLabel = el({ ...label, id: 'al', text: 'HTTPS', containerId: 'a' });
    const onArrow = { ...arrow, boundElements: [{ id: 'al', type: 'text' }] } as MavisElement;
    const area = (more: Partial<MavisElement>) =>
      el({
        ...rect,
        id: 'area',
        x: 60,
        y: -40,
        width: 200,
        height: 140,
        backgroundColor: '#a5d8ff',
        fillStyle: 'solid',
        ...more,
      } as Partial<MavisElement>);
    const behind = (els: MavisElement[], options = {}) =>
      /rx="4" fill="([^"]+)" \/><text/.exec(renderSvgMarkup(els, options))?.[1];
    expect(behind([area({}), onArrow, arrowLabel])).toBe('#a5d8ff');
    // …as this look has it
    const board = behind([area({}), onArrow, arrowLabel], { look: 'board' });
    expect(board).not.toBe('#a5d8ff');
    // Nothing behind it, or a box above it, or one only drawn round: the page
    expect(behind([onArrow, arrowLabel])).toBe('#ffffff');
    expect(behind([onArrow, arrowLabel, area({ zIndex: 99 })])).toBe('#ffffff');
    expect(behind([area({ fillStyle: 'none' }), onArrow, arrowLabel])).toBe('#ffffff');
    // Put off its line over the edge of one, it's partly on each: nothing
    const off = { ...onArrow, labelOffset: [0, -60] } as MavisElement;
    expect(behind([area({ y: -30 }), off, arrowLabel])).toBeUndefined();
  });

  it('lines up a connector’s label as its text is aligned', () => {
    const onArrow = { ...arrow, boundElements: [{ id: 'al', type: 'text' }] } as MavisElement;
    const arrowLabel = el({ ...label, id: 'al', text: 'Ask for\nit', containerId: 'a' });
    const lines = (textAlign: string) =>
      renderSvgMarkup([onArrow, { ...arrowLabel, textAlign } as MavisElement])
        .match(/text-anchor="\w+"|<tspan x="[\d.]+"/g)!
        .slice(0, 3);
    const [left, first, second] = lines('left');
    expect(left).toBe('text-anchor="start"');
    expect(first).toBe(second);
    expect(lines('center')[0]).toBe('text-anchor="middle"');
  });

  it('draws a nested system as its card: the name on top, and what’s inside', () => {
    const contentsOf = (id: string) =>
      id === 'child-1' ? ['Payments API', 'Ledger <db>', 'Fraud checks', 'Webhooks'] : [];
    const svg = renderSvgMarkup([portal], { contentsOf });
    // As many as fit, then how many more there are
    expect(svg).toContain('>Payments API<');
    expect(svg).toContain('>+3 more<');
    expect(svg).not.toContain('Webhooks');
    const tall = el({ ...portal, height: 140 });
    const listed = renderSvgMarkup([tall], { contentsOf });
    expect(listed).toContain('>Payments API<');
    expect(listed).toContain('>Ledger &lt;db&gt;<');
    // A name too long for the card is cut, not drawn over its edge
    const long = el({ ...portal, label: 'Payments, invoicing and reconciliation' });
    expect(renderSvgMarkup([long])).toMatch(/>Payments[a-z, ]*…<\/tspan>/);
  });

  it('draws a nested system’s name in the formats of its words, cut where they end', () => {
    const named = el({
      ...portal,
      runs: [
        { text: 'Pay', italic: true, color: '#e03131' },
        { text: 'ments', bold: false },
      ],
    });
    const svg = renderSvgMarkup([named]);
    expect(svg).toContain(
      '<tspan font-weight="700" font-style="italic" fill="#e03131">Pay</tspan>ments</tspan>',
    );
    // …as the board has its colours, and on a badge, whose name isn't in bold
    expect(renderSvgMarkup([named], { look: 'board' })).toContain('fill="#ef4444">Pay<');
    const badge = renderSvgMarkup([el({ ...named, portalStyle: 'badge' })]);
    expect(badge).toContain('<tspan font-style="italic" fill="#e03131">Pay</tspan>ments');
    // The words cut off are the last ones, the ellipsis in their look
    const long = el({ ...named, width: 170, label: 'Payments and invoicing' });
    expect(renderSvgMarkup([long])).toMatch(/>Pay<\/tspan>[a-z ]+…<\/tspan>/);
    // On a dark page a marker's colour stays light, so its words stay dark
    const marked = el({ ...portal, runs: [{ text: 'Payments', highlight: '#fff3bf' }] });
    const dark = renderSvgMarkup([marked], { theme: 'dark' });
    expect(dark).toContain('flood-color="#fff3bf"');
    expect(dark).toMatch(/fill="#1e1e1e"[^>]*>Payments/);
  });

  it('puts labels right above their container, whatever the array order', () => {
    const svg = renderSvgMarkup([label, el({ ...rect, zIndex: 5 }), el({ ...portal, zIndex: 1 })]);
    const at = (s: string) => svg.indexOf(s);
    expect(at('>Payments<')).toBeLessThan(at('<rect width="120"'));
    expect(at('<rect width="120"')).toBeLessThan(at('Orders'));
  });

  it('leaves deleted elements out', () => {
    expect(renderSvgMarkup([el({ ...rect, isDeleted: true })])).not.toContain('<rect width="120"');
  });

  it('can mark portals so a viewer can make them clickable', () => {
    const svg = renderSvgMarkup([portal], { portalHooks: true });
    expect(svg).toContain('data-portal="child-1"');
    expect(svg).toContain('data-label="Payments"');
    expect(renderSvgMarkup([portal])).not.toContain('data-portal');
  });

  it('draws the hand-drawn style without a DOM', () => {
    const svg = renderSvgMarkup([rect], { renderMode: 'sketchy' });
    expect(svg).not.toContain('<rect width="120"');
    expect(svg).toMatch(/<path d="M[\d.-]+ [\d.-]+ C/);
  });

  it('recolors default ink for dark pages, keeping chosen colors', () => {
    const red = el({ ...rect, id: 'red', strokeColor: '#e03131' });
    const svg = renderSvgMarkup([rect, red], { theme: 'dark' });
    expect(svg).toContain('fill="#0d1117"');
    expect(svg).toContain('stroke="#e6edf3"');
    expect(svg).toContain('stroke="#e03131"');
  });

  it('scales the drawing down to a maximum width', () => {
    const svg = renderSvgMarkup([rect, portal], { maxWidth: 200 });
    expect(svg).toMatch(/width="200" height="[\d.]+"/);
  });
});

describe('untrusted diagram data', () => {
  it('cannot break out of attributes or inject markup', () => {
    const evil = el({
      ...rect,
      strokeColor: '#000" onload="alert(1)',
      backgroundColor: 'red"/><script>alert(1)</script>',
      fillStyle: 'solid',
      strokeWidth: '2" onclick="x' as unknown as number,
      x: 'javascript:alert(1)' as unknown as number,
    });
    const text = el({
      ...label,
      text: '</text><script>alert(1)</script>',
      fontFamily: '"><script>',
    });
    const pic = el({
      id: 'i',
      type: 'image',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      imageUrl: 'https://evil.example/track.png',
    });
    const svg = renderSvgMarkup([evil, text, pic]);
    expect(svg).not.toMatch(/<script/i);
    expect(svg).not.toMatch(/\son\w+=/i);
    expect(svg).not.toContain('javascript:');
    expect(svg).not.toContain('evil.example');
  });

  it('only keeps inline image data', () => {
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    const pic = el({ id: 'i', type: 'image', x: 0, y: 0, width: 10, height: 10, imageUrl: png });
    expect(renderSvgMarkup([pic])).toContain(`href="${png}"`);
  });

  it('accepts real colors and rejects everything else', () => {
    expect(safeColor('#a1b2c3', 'x')).toBe('#a1b2c3');
    expect(safeColor('rgba(0, 0, 0, 0.5)', 'x')).toBe('rgba(0, 0, 0, 0.5)');
    expect(safeColor('transparent', 'x')).toBe('transparent');
    expect(safeColor('url(#a)', 'x')).toBe('x');
    expect(safeColor('red;stroke:blue', 'x')).toBe('x');
    expect(safeColor(42, 'x')).toBe('x');
  });

  it('turns anything that is not a finite number into 0', () => {
    expect(num('12.345')).toBe(12.35);
    expect(num(NaN)).toBe(0);
    expect(num('1" onload="x')).toBe(0);
    expect(num(1e12)).toBe(1e7);
  });

  it('escapes quotes as well as tags', () => {
    expect(escapeXml(`<a href='x'>"&"</a>`)).toBe(
      '&lt;a href=&#39;x&#39;&gt;&quot;&amp;&quot;&lt;/a&gt;',
    );
  });
});

describe('elbow connectors in exports and embeds', () => {
  it('are drawn along their route around the shapes, as in the editor, not as a diagonal', () => {
    const a = el({ id: 'A', type: 'rectangle', x: 0, y: 0, width: 100, height: 60 });
    const b = el({ id: 'B', type: 'rectangle', x: 300, y: 200, width: 100, height: 60 });
    const elbow = el({
      ...arrow,
      id: 'e',
      x: 100,
      y: 30,
      points: [
        [0, 0],
        [200, 200],
      ],
      startBinding: { elementId: 'A', gap: 0 },
      endBinding: { elementId: 'B', gap: 0 },
      routingMode: 'elbow',
    });
    const svg = renderSvgMarkup([a, b, elbow]);
    const path = /<path d="M 0 0 L ([^"]+)" fill="none"/.exec(svg);
    expect(path).not.toBeNull();
    // Several orthogonal legs, ending where it was bound
    const points = `0 0 L ${path![1]}`.split(' L ').map((p) => p.split(' ').map(Number));
    expect(points.length).toBeGreaterThan(2);
    for (let i = 1; i < points.length; i++) {
      const [x1, y1] = points[i - 1];
      const [x2, y2] = points[i];
      expect(x1 === x2 || y1 === y2).toBe(true);
    }
    expect(points[points.length - 1]).toEqual([200, 200]);
  });

  it('go around other shapes in the way, as in the editor', () => {
    const a = el({ id: 'A', type: 'rectangle', x: 0, y: 0, width: 100, height: 60 });
    const b = el({ id: 'B', type: 'rectangle', x: 500, y: 0, width: 100, height: 60 });
    const between = el({ id: 'C', type: 'rectangle', x: 250, y: -20, width: 100, height: 100 });
    const across = el({
      ...arrow,
      id: 'e',
      x: 100,
      y: 30,
      points: [
        [0, 0],
        [400, 0],
      ],
      startBinding: { elementId: 'A', gap: 0 },
      endBinding: { elementId: 'B', gap: 0 },
      routingMode: 'elbow',
    });
    const legs = (svg: string) => {
      const path = /<path d="M 0 0 L ([^"]+)" fill="none"/.exec(svg);
      return path ? `0 0 L ${path[1]}`.split(' L ').length : 0;
    };
    expect(legs(renderSvgMarkup([a, b, across]))).toBe(2);
    expect(legs(renderSvgMarkup([a, b, between, across]))).toBeGreaterThan(2);
  });
});

describe('fills in the clean look', () => {
  const box = (fillStyle: string) =>
    el({
      id: 'b1',
      type: 'rectangle',
      x: 0,
      y: 0,
      width: 100,
      height: 60,
      backgroundColor: '#a5d8ff',
      fillStyle,
    });

  it('solid is the colour', () => {
    const svg = renderSvgMarkup([box('solid')]);
    expect(svg).toContain('fill="#a5d8ff"');
    expect(svg).not.toContain('<pattern');
  });

  it('hachure and cross-hatch are lines of it, as the editor draws them', () => {
    const hachure = renderSvgMarkup([box('hachure')]);
    expect(hachure).toContain('<pattern id="hatch-b1"');
    expect(hachure).toContain('fill="url(#hatch-b1)"');
    expect(hachure.match(/<line /g)).toHaveLength(1);
    const cross = renderSvgMarkup([box('cross-hatch')]);
    expect(cross.match(/<line /g)).toHaveLength(2);
  });
});

describe('text in exports wraps as in the editor', () => {
  const words = 'Authentication service that handles login and refresh tokens';
  const textEl = (extra: Record<string, unknown>) =>
    el({
      id: 't',
      type: 'text',
      x: 0,
      y: 0,
      width: 120,
      height: 100,
      text: words,
      fontSize: 16,
      lineHeight: 1.25,
      fontFamily: 'sans-serif',
      textAlign: 'left',
      verticalAlign: 'top',
      containerId: null,
      ...extra,
    });

  it('a label in a shape, and free text with a width of its own', () => {
    const box = el({ id: 'b', type: 'rectangle', x: 0, y: 0, width: 140, height: 120 });
    const inBox = renderSvgMarkup([box, textEl({ containerId: 'b' })]);
    expect(inBox.match(/<tspan /g)!.length).toBeGreaterThan(1);
    const narrowed = renderSvgMarkup([textEl({ autoResize: false })]);
    expect(narrowed.match(/<tspan /g)!.length).toBeGreaterThan(1);
  });

  it('free text sized to its words stays on its lines', () => {
    expect(renderSvgMarkup([textEl({ width: 600 })]).match(/<tspan /g)).toHaveLength(1);
  });
});

describe('frames', () => {
  const at = (id: string, type: string, extra: Record<string, unknown>) =>
    ({
      id,
      type,
      diagramId: 'd',
      x: 100,
      y: 100,
      width: 300,
      height: 200,
      angle: 0,
      strokeColor: '#868e96',
      backgroundColor: 'transparent',
      fillStyle: 'none',
      strokeWidth: 1,
      strokeStyle: 'solid',
      roughness: 1,
      opacity: 100,
      seed: 1,
      groupIds: [],
      boundElements: [],
      ...extra,
    }) as unknown as MavisElement;
  const box = at('box', 'rectangle', { x: 150, y: 150, width: 80, height: 40, roundness: 0 });
  const frame = at('f', 'frame', { name: 'Payments <team>' });

  it('are drawn beneath the rest, named above, with room for the name', () => {
    const svg = renderSvgMarkup([box, frame], { padding: 0 });
    expect(svg).toContain('Payments &lt;team&gt;');
    expect(svg.indexOf('Payments')).toBeLessThan(svg.lastIndexOf('<rect'));
    // From above its name down to its bottom edge
    expect(svg).toMatch(/viewBox="[\d.]+ 7\d(\.\d+)? /);
  });

  it('have their names in the formats of their words', () => {
    const svg = renderSvgMarkup([
      at('f', 'frame', {
        name: 'Payments team',
        runs: [
          { text: 'Payments', bold: true },
          { text: ' team', underline: true },
        ],
      }),
    ]);
    expect(svg).toContain(
      '<tspan font-weight="700">Payments</tspan><tspan text-decoration="underline"> team</tspan>',
    );
    expect(svg).toMatch(/<text [^>]*font-weight="500"/);
  });

  it('cut a long name to the width of the frame', () => {
    const long = at('f', 'frame', { name: 'Everything the payments team looks after today' });
    expect(renderSvgMarkup([{ ...long, width: 100 } as MavisElement])).toMatch(
      />Everything[^<]*…</,
    );
  });

  it('stay clean in a hand-drawn picture', () => {
    const svg = renderSvgMarkup([frame], { renderMode: 'sketchy', background: false });
    expect(svg).toContain('<rect width="300" height="200"');
    expect(svg).not.toContain('<path');
  });
});

describe('links on shapes', () => {
  const linked = (link: string, extra: Record<string, unknown> = {}) =>
    el({ ...(rect as unknown as Record<string, unknown>), id: 'l', link, ...extra });

  it('are badges that open the page in a new tab, when asked for', () => {
    const shape = linked('https://acme.com/runbook?a=1&b=2');
    const svg = renderSvgMarkup([shape], { links: true });
    expect(svg).toContain('href="https://acme.com/runbook?a=1&amp;b=2" target="_blank"');
    expect(svg).toContain('rel="noopener noreferrer"');
    expect(svg).toContain('aria-label="Open acme.com/runbook?a=1&amp;b=2"');
    // A README's picture can't be clicked: no badge
    expect(renderSvgMarkup([shape])).not.toContain('<a ');
  });

  it('never carry script', () => {
    for (const link of ['javascript:alert(1)', 'data:text/html,x', '"><script>alert(1)</script>']) {
      const svg = renderSvgMarkup([linked(link)], { links: true, portalHooks: true });
      expect(svg).not.toContain('<a ');
      expect(svg).not.toContain('script');
    }
    const svg = renderSvgMarkup([linked('diagram:x"><script>')], {
      links: true,
      portalHooks: true,
    });
    expect(svg).toContain('data-diagram="x&quot;&gt;&lt;script&gt;"');
  });

  it('to another diagram are for viewers that can go there', () => {
    const shape = linked('diagram:abc');
    expect(renderSvgMarkup([shape], { links: true, portalHooks: true })).toContain(
      'data-diagram="abc"',
    );
    expect(renderSvgMarkup([shape], { links: true })).not.toContain('<a ');
  });

  it('are beside a connector’s label, or its middle without one', () => {
    const arrow = (extra: Record<string, unknown> = {}) =>
      linked('https://acme.com', {
        type: 'arrow',
        x: 100,
        y: 50,
        width: 200,
        height: 0,
        points: [
          [0, 0],
          [200, 0],
        ],
        routingMode: 'straight',
        startArrowhead: 'none',
        endArrowhead: 'arrow',
        boundElements: [],
        ...extra,
      });
    const badge = (els: MavisElement[]) => {
      const at = /<a [^>]*>.*?translate\((-?[\d.]+) (-?[\d.]+)\)/.exec(
        renderSvgMarkup(els, { links: true }),
      )!;
      return [+at[1], +at[2]];
    };
    expect(badge([arrow()])).toEqual([100, -16]);
    const label = el({
      ...(rect as unknown as Record<string, unknown>),
      id: 't',
      type: 'text',
      containerId: 'l',
      text: 'reads',
      fontSize: 20,
      fontFamily: 'sans-serif',
      lineHeight: 1.25,
      textAlign: 'center',
      verticalAlign: 'middle',
    });
    const [x, y] = badge([arrow({ boundElements: [{ id: 't', type: 'text' }] }), label]);
    expect(x).toBeGreaterThan(120);
    expect(y).toBeLessThan(-25);
  });

  it('have room above the topmost shape, and stand upright on a turned one', () => {
    const viewBox = (svg: string) => /viewBox="([^"]+)"/.exec(svg)![1].split(' ').map(Number);
    const shape = linked('https://acme.com');
    expect(viewBox(renderSvgMarkup([shape], { links: true, padding: 0 }))[1]).toBe(-25);
    expect(viewBox(renderSvgMarkup([shape], { padding: 0 }))[1]).toBe(0);
    const turned = renderSvgMarkup([linked('https://acme.com', { angle: Math.PI / 2 })], {
      links: true,
    });
    // (The shape, then its badge: turned with it to its corner, and back upright there)
    const turns = [...turned.matchAll(/rotate\((-?[\d.]+)\)/g)].map((m) => +m[1]);
    expect(turns[0]).toBeCloseTo(90, 0);
    expect(turns.slice(1)).toEqual([turns[0], -turns[0]]);
  });

  describe('of the component it shows', () => {
    const LINKS = [
      { label: 'Runbook', url: 'https://acme.com/runbook' },
      { label: 'On call "24/7"', url: 'https://acme.com/oncall' },
      { label: 'Bad', url: 'javascript:alert(1)' },
    ];
    const linksOf = (id: string) => (id === 'l' ? LINKS : []);
    const opens = (svg: string) =>
      [...svg.matchAll(/<a [^>]*href="([^"]*)"[^>]*aria-label="([^"]*)"/g)].map((m) => [
        m[1],
        m[2],
      ]);
    const plain = linked('', { link: undefined });

    it('are a badge each in a file, side by side, by the names they have', () => {
      const svg = renderSvgMarkup([plain], { links: true, linksOf });
      expect(opens(svg)).toEqual([
        ['https://acme.com/runbook', 'Open Runbook'],
        ['https://acme.com/oncall', 'Open On call &quot;24/7&quot;'],
      ]);
      expect(svg).toContain('<title>Runbook</title>');
      expect(svg).not.toContain('javascript');
      const at = [...svg.matchAll(/<\/title><g transform="translate\((\S+) (\S+)\)/g)];
      expect(at.map((m) => [+m[1], +m[2]])).toEqual([
        [plain.width - 18, -14],
        [plain.width - 40, -14],
      ]);
      // Only where links are asked for
      expect(renderSvgMarkup([plain], { linksOf })).not.toContain('<a ');
    });

    it('go on above when the shape is too narrow, with room for them', () => {
      const narrow = linked('https://acme.com', { width: 40, x: 0, y: 0 });
      const svg = renderSvgMarkup([narrow], { links: true, linksOf, padding: 0 });
      expect(opens(svg)[0]).toEqual(['https://acme.com/', 'Open acme.com']);
      const at = [...svg.matchAll(/<\/title><g transform="translate\((\S+) (\S+)\)/g)];
      expect(at.map((m) => [+m[1], +m[2]])).toEqual([
        [22, -14],
        [22, -36],
        [22, -58],
      ]);
      expect(/viewBox="0 (\S+)/.exec(svg)?.[1]).toBe('-69');
    });

    it('are one badge that a viewer lists them from, the shape’s own first and once', () => {
      const shape = linked('https://acme.com/oncall');
      const svg = renderSvgMarkup([shape], { links: true, portalHooks: true, linksOf });
      expect(svg.match(/<rect [^>]*rx="6"/g)).toHaveLength(1);
      expect(svg).toContain('<g class="links" data-count="2">');
      expect(opens(svg).map(([, name]) => name)).toEqual(['Open acme.com/oncall', 'Open Runbook']);
    });

    it('are over every shape, not under the ones drawn later', () => {
      const over = el({ ...(rect as unknown as Record<string, unknown>), id: 'over' });
      const svg = renderSvgMarkup([plain, over], { links: true, linksOf });
      expect(svg.indexOf('<a ')).toBeGreaterThan(svg.lastIndexOf('</rect>'));
      expect(svg.slice(svg.indexOf('</a>', svg.lastIndexOf('<a ')))).toMatch(/^<\/a><\/g><\/svg>$/);
    });
  });
});

describe('formatted text', () => {
  const text = (extra: object) =>
    el({
      ...(rect as unknown as Record<string, unknown>),
      id: 'words',
      type: 'text',
      containerId: null,
      fontSize: 20,
      fontFamily: 'sans-serif',
      textAlign: 'center',
      verticalAlign: 'top',
      lineHeight: 1.25,
      ...extra,
    });

  it('is bold and italic where it is, and escaped', () => {
    const svg = renderSvgMarkup([
      text({ text: 'a <b>', runs: [{ text: 'a ' }, { text: '<b>', bold: true, italic: true }] }),
    ]);
    expect(svg).toMatch(/<tspan[^>]*font-weight="700"[^>]*>&lt;b&gt;<\/tspan>/);
    expect(svg).toContain('font-style="italic"');
    expect(svg).not.toContain('<b>');
  });

  it('crosses words out, sets code apart, and opens links only where links are asked for', () => {
    const words = text({
      text: 'old id docs bad',
      runs: [
        { text: 'old', strike: true },
        { text: ' id', code: true },
        { text: ' docs', link: 'https://acme.com/?a="b"' },
        { text: ' bad', link: 'javascript:alert(1)' },
      ],
    });
    const file = renderSvgMarkup([words]);
    expect(file).toMatch(/text-decoration="line-through">old</);
    expect(file).toMatch(/font-family="[^"]*monospace"> id</);
    expect(file).toMatch(/fill="#1971c2" text-decoration="underline"> docs</);
    expect(file).not.toContain('<a ');
    expect(file).not.toContain('javascript');
    const viewer = renderSvgMarkup([words], { links: true });
    expect(viewer).toContain('<a class="link" href="https://acme.com/?a=%22b%22"');
    expect(viewer.match(/<a /g)).toHaveLength(1);
  });

  it('starts the items of a centred list in one column', () => {
    const svg = renderSvgMarkup([text({ text: '• a\n• longer' })]);
    const xs = [...svg.matchAll(/<tspan x="([\d.-]+)"/g)].map((m) => m[1]);
    expect(xs).toHaveLength(2);
    expect(xs[0]).toBe(xs[1]);
  });
});

describe('the board look', () => {
  const board = (elements: MavisElement[], theme: 'light' | 'dark' = 'light') =>
    renderSvgMarkup(elements, { look: 'board', theme });

  it('lays white cards with a soft shadow on a grey board, whatever paper the map has', () => {
    const svg = renderSvgMarkup([rect, arrow], { look: 'board', backgroundColor: '#ffffff' });
    expect(svg).toContain('fill="#f1f3f6"');
    expect(svg).toMatch(/<g filter="url\(#mavisdraw-card-shadow\)"><rect [^>]*rx="12"[^>]*#c4cad3/);
    expect(svg.match(/filter="url/g)).toHaveLength(1);
    expect(svg).toContain('#57606a');
    // On paper, as ever
    expect(renderSvgMarkup([rect, arrow])).not.toMatch(/filter|#c4cad3|#57606a/);
  });

  it('is dark cards on a dark page, with labels light on them', () => {
    const svg = board([rect, label, arrow], 'dark');
    expect(svg).toContain('fill="#1c2433"');
    expect(svg).not.toContain('fill="#ffffff"');
    expect(svg).toMatch(/<text [^>]*fill="#e6edf3"/);
    expect(svg).toContain('stroke="#9aa4b2"');
  });

  it('gives a sticky note its shadow in any look, but nothing hand-drawn one', () => {
    const note = el({
      id: 'n',
      type: 'rectangle',
      stencil: 'sticky-note',
      width: 100,
      height: 100,
      backgroundColor: '#ffec99',
      fillStyle: 'solid',
    });
    expect(renderSvgMarkup([note])).toContain('filter="url');
    expect(renderSvgMarkup([note], { renderMode: 'sketchy', look: 'board' })).not.toContain(
      'filter',
    );
  });

  it('leaves the shadows out of a map with very many cards', () => {
    const many = Array.from({ length: 401 }, (_, i) => ({ ...rect, id: `r${i}` }) as MavisElement);
    expect(board(many)).not.toContain('filter');
  });
});

describe('colours, underline and marker pens in a text', () => {
  const words = el({
    ...label,
    id: 'looks',
    containerId: null,
    text: 'pay and ship',
    fontFamily: 'serif',
    fontSize: 20,
    strokeColor: '#1e1e1e',
    runs: [
      { text: 'pay', color: '#e03131', underline: true },
      { text: ' and ' },
      { text: 'ship', highlight: '#ffec99' },
    ],
  });

  it('are drawn on their words', () => {
    const svg = renderSvgMarkup([words]);
    expect(svg).toMatch(/<tspan fill="#e03131" text-decoration="underline">pay<\/tspan>/);
    expect(svg).toContain('Lora, Georgia');
  });

  it('put a straight band behind marked words, as wide as whoever draws them has them', () => {
    const svg = renderSvgMarkup([words]);
    // The words once more under themselves, struck through for a filter to stretch
    const [, id, under] = /<filter id="([^"]+)".*?(<text aria-hidden.*?<\/text>)/.exec(svg)!;
    expect(under).toContain(`filter="url(#${id})"`);
    expect(under).toMatch(/pay and <tspan fill="#000" text-decoration="line-through">ship</);
    expect(svg).toContain('<feFlood flood-color="#ffec99" />');
    expect(svg.indexOf(under)).toBeLessThan(svg.indexOf('underline'));
    // As high as the canvas draws it, on a line of its own
    const [, top, height] = /<filter [^>]* y="([-\d.]+)" [^>]*height="([\d.]+)"/.exec(svg)!;
    const [, baseline] = /<tspan [^>]*y="([-\d.]+)"/.exec(under)!;
    expect(Number(baseline) - Number(top)).toBeCloseTo(20 * 0.92);
    expect(Number(height)).toBe(24);
  });

  it('are on a tint where they’re from code, over any marker pen', () => {
    const svg = renderSvgMarkup([
      el({
        ...words,
        runs: [{ text: 'pay and ' }, { text: 'ship', highlight: '#ffec99', code: true }],
      }),
    ]);
    const floods = svg.match(/<feFlood [^>]*>/g);
    expect(floods).toEqual([
      '<feFlood flood-color="#ffec99" />',
      '<feFlood flood-color="#7f7f7f" flood-opacity="0.18" />',
    ]);
  });

  it('keep spaces a line starts with, or has several of, as the canvas does', () => {
    const svg = renderSvgMarkup([
      el({ ...words, text: 'pay  and\n  ship', runs: [{ text: 'pay  and\n  ship' }] }),
    ]);
    expect(svg).toMatch(/<text [^>]*xml:space="preserve"[^>]*>.*>pay {2}and<.*> {2}ship</);
    expect(renderSvgMarkup([words])).not.toContain('xml:space');
  });

  it('band each line and colour by itself, a list’s from its left', () => {
    const list = el({
      ...words,
      text: '• pay\n• ship\nsend',
      textAlign: 'center',
      runs: [
        { text: '• ' },
        { text: 'pay\n• ship', highlight: '#ffec99' },
        { text: '\n' },
        { text: 'se', highlight: '#ffec99' },
        { text: 'nd', highlight: '#b2f2bb', bold: true },
      ],
    });
    const svg = renderSvgMarkup([list]);
    const bands = svg.match(/<text aria-hidden.*?<\/text>/g)!;
    expect(bands).toHaveLength(4);
    expect(bands.map((b) => b.includes('text-anchor="start"'))).toEqual([true, true, false, false]);
    expect(bands[3]).toMatch(/>se<tspan font-weight="700" fill="#000"[^>]*>nd</);
    expect(new Set(svg.match(/<filter id="[^"]+"/g)).size).toBe(4);
  });

  it('stay readable on a dark page: dark words on a light marker', () => {
    const svg = renderSvgMarkup([words], { theme: 'dark' });
    expect(svg).toContain('<tspan fill="#1e1e1e">ship</tspan>');
    expect(svg).toContain('flood-color="#ffec99"');
  });

  it('can’t bring anything but a colour into the picture', () => {
    const bad = el({ ...words, runs: [{ text: 'pay and ship', color: '"/><script>' }] });
    expect(renderSvgMarkup([bad])).not.toContain('script');
  });
});

describe('tables', () => {
  const table = el({
    id: 'grid',
    type: 'table',
    x: 40,
    y: 20,
    width: 300,
    height: 80,
    strokeColor: '#adb5bd',
    backgroundColor: '#ffffff',
    fillStyle: 'solid',
    strokeWidth: 1,
    fontSize: 16,
    fontFamily: 'sans-serif',
    columns: { a: { at: 0, size: 120 }, b: { at: 1, size: 180 } },
    rows: { x: { at: 0, size: 40, header: true }, y: { at: 1, size: 40 } },
    cells: {
      'x:a': { text: 'Service', runs: [{ text: 'Service', bold: true }] },
      'x:b': { text: 'Owner <team>' },
      'y:a': { text: 'Docs', runs: [{ text: 'Docs', link: 'https://docs.example/' }] },
      'y:b': { text: 'Payments', backgroundColor: '#ffec99' },
    },
  });

  it('are drawn cell by cell, inside the picture', () => {
    const svg = renderSvgMarkup([table]);
    // Titles as one strip, then the coloured cell; its lines, then its edge
    expect(svg).toContain('<rect x="0" y="0" width="300" height="40" fill="#e9ecef" />');
    expect(svg).toContain('<rect x="120" y="40" width="180" height="40" fill="#ffec99" />');
    expect(svg).toContain('d="M120 0L120 80M0 40L300 40"');
    for (const words of ['Service', 'Owner &lt;team&gt;', 'Docs', 'Payments']) {
      expect(svg).toContain(words);
    }
    expect(svg).toMatch(/<svg [^>]*viewBox="[-\d. ]*(3[2-9]\d|[4-9]\d\d)/);
  });

  it('have merged cells in one piece', () => {
    const cells = { 'x:a': { text: 'Owners', to: 'x:b', backgroundColor: '#d0ebff' } };
    const svg = renderSvgMarkup([{ ...table, cells } as unknown as MavisElement]);
    expect(svg).toContain('<rect x="0" y="0" width="300" height="40" fill="#d0ebff" />');
    expect(svg).toContain('d="M120 40L120 80M0 40L300 40"');
  });

  it('are hand-drawn with the rest', () => {
    const svg = renderSvgMarkup([table], { renderMode: 'sketchy' });
    expect(svg).not.toContain('d="M120 0L120 80');
    expect(svg).toContain('Payments');
  });

  it('are dark cards on a dark page, with words to read on every cell', () => {
    const svg = renderSvgMarkup([table], { theme: 'dark' });
    expect(svg).not.toContain('fill="#ffffff"');
    expect(svg).not.toContain('fill="#e9ecef"');
    // Dark words on the yellow cell, light ones on the card
    expect(svg).toMatch(/fill="#1e1e1e"[^>]*>(<tspan[^>]*>)?Payments/);
    expect(svg).toMatch(/fill="#e6edf3"[^>]*>(<tspan[^>]*>)?Owner/);
  });

  it('open the links on their words', () => {
    const svg = renderSvgMarkup([table], { links: true });
    expect(svg).toContain('https://docs.example/');
  });

  it('can’t bring markup into the picture', () => {
    const bad = {
      ...table,
      id: '"><script>',
      backgroundColor: '"/><script>',
      columns: { a: { at: 0, size: '"><script>' }, b: { at: 1, size: 100 } },
      cells: {
        'x:a': { text: '<script>', backgroundColor: 'url(javascript:x)', strokeColor: '">' },
      },
    } as unknown as MavisElement;
    const svg = renderSvgMarkup([bad]);
    expect(svg).not.toContain('<script');
    expect(svg).not.toContain('javascript');
  });
});
