import { describe, expect, it } from 'vitest';
import type { TextElement } from '@mavisdraw/types';
import { labelHtml, readLabelHtml } from '../html';
import { importFromDrawio } from '../drawio';

const DRAWIO = { bold: 'b', italic: 'i', underline: 'u', strike: 's', code: 'code' };

describe('labels as HTML', () => {
  it('writes bold, italic, lines and what HTML would take for tags', () => {
    expect(
      labelHtml(
        {
          text: 'List<Order> now\n• pay\n   • card',
          runs: [
            { text: 'List<Order> ' },
            { text: 'now', bold: true, italic: true },
            { text: '\n• pay\n   • card' },
          ],
        },
        DRAWIO,
      ),
    ).toBe('List&lt;Order&gt; <b><i>now</i></b><br>• pay<br>&nbsp;&nbsp;&nbsp;• card');
  });

  it.each([
    [{ text: 'A & B <c>' }],
    [{ text: 'Orders\n• pay\n   • card\n\nend' }],
    [
      {
        text: 'ab cd',
        runs: [
          { text: 'ab', bold: true },
          { text: ' cd', italic: true },
        ],
      },
    ],
    [
      {
        text: 'old order_id docs',
        runs: [
          { text: 'old', strike: true },
          { text: ' ' },
          { text: 'order_id', code: true },
          { text: ' ' },
          { text: 'docs', bold: true, link: 'https://acme.com/a?b=1&c="2"'.replace(/"/g, '%22') },
        ],
      },
    ],
  ])('reads back what it wrote: %j', (label) => {
    expect(readLabelHtml(labelHtml(label, DRAWIO))).toEqual({ runs: undefined, ...label });
  });

  it("reads draw.io's own markup", () => {
    expect(readLabelHtml('<div>Orders</div><div><br></div><div>API</div>').text).toBe(
      'Orders\n\nAPI',
    );
    expect(readLabelHtml('Orders<div>API</div>').text).toBe('Orders\nAPI');
    // (One at the end of a word in bold still breaks the line)
    expect(readLabelHtml('<b>Orders<br></b>API').text).toBe('Orders\nAPI');
    expect(readLabelHtml('<div><b>Orders<br></b></div><div>API</div>').text).toBe('Orders\nAPI');
    expect(readLabelHtml('<ul><li>a</li><li>b<ol><li>c</li></ol></li></ul>').text).toBe(
      '• a\n• b\n   1. c',
    );
    expect(readLabelHtml('<span style="font-weight: bold">a</span> b').runs).toEqual([
      { text: 'a', bold: true },
      { text: ' b' },
    ]);
  });

  it('writes links to web pages only, and leaves out what the app has no tag for', () => {
    const label = {
      text: 'id page level bad',
      runs: [
        { text: 'id', code: true },
        { text: ' page', link: 'https://acme.com/' },
        { text: ' level', link: 'diagram:abc' },
        { text: ' bad', link: 'javascript:alert(1)' },
      ],
    };
    expect(labelHtml(label, { bold: 'strong', italic: 'em', underline: 'u', strike: 's' })).toBe(
      'id<a href="https://acme.com/"> page</a> level bad',
    );
    expect(readLabelHtml('<a href="javascript:alert(1)">x</a> <a href="/y">y</a>').runs).toBe(
      undefined,
    );
  });

  describe('what other apps put on the clipboard', () => {
    it('a web page: headings, paragraphs in list items, a numbered list from 3', () => {
      const read = readLabelHtml(
        '<meta charset="utf-8"><h2>Plan</h2>\n<ul>\n<li>\n<p>pay <del>later</del></p>\n<ul><li><p>card</p></li></ul></li></ul>\n<ol start="3"><li>ship <code>v2</code></li></ol>',
      );
      expect(read.text).toBe('Plan\n• pay later\n   • card\n3. ship v2');
      expect(read.runs).toEqual([
        { text: 'Plan', bold: true },
        { text: '\n• pay ' },
        { text: 'later', strike: true },
        { text: '\n   • card\n3. ship ' },
        { text: 'v2', code: true },
      ]);
    });

    it('Google Docs: everything in a <b> that isn’t bold', () => {
      const read = readLabelHtml(
        '<b style="font-weight:normal;" id="docs-internal-guid-1"><p><span style="font-weight:700">Hi</span><span style="font-weight:400;text-decoration:line-through"> there</span></p></b>',
      );
      expect(read.runs).toEqual([
        { text: 'Hi', bold: true },
        { text: ' there', strike: true },
      ]);
    });

    it('Word: paragraphs with their markers written in them', () => {
      const item = (level: number, marker: string, words: string) =>
        `<p class=MsoListParagraph style='mso-list:l0 level${level} lfo1'><![if !supportLists]><span style='mso-list:Ignore'>${marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span><![endif]>${words}</p>`;
      expect(
        readLabelHtml(item(1, '·', 'pay') + item(2, 'o', 'card') + item(1, '2.', 'ship')).text,
      ).toBe('• pay\n   • card\n2. ship');
    });

    it('a table’s cells side by side, and code as it is written', () => {
      expect(
        readLabelHtml('<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>')
          .text,
      ).toBe('a  b\nc  d');
      expect(
        readLabelHtml('<div style="white-space: pre"><div>if (x) {</div><div>  go()</div></div>')
          .text,
      ).toBe('if (x) {\n  go()');
    });
  });

  it('takes no scripts or styles for words', () => {
    expect(readLabelHtml('<style>b{}</style><script>alert(1)</script><b>ok</b>').text).toBe('ok');
  });

  it('keeps the lines of a label that is not HTML', () => {
    expect(readLabelHtml('one\ntwo').text).toBe('one\ntwo');
    expect(readLabelHtml('a &amp; b').text).toBe('a & b');
    expect(readLabelHtml('a < b').text).toBe('a < b');
  });

  it("keeps a container's name on one line", () => {
    const { elements } = importFromDrawio(
      '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
        '<mxCell id="2" value="Payments&lt;br&gt;team" style="swimlane;" vertex="1" parent="1">' +
        '<mxGeometry x="0" y="0" width="300" height="200" as="geometry"/></mxCell>' +
        '</root></mxGraphModel>',
    );
    expect(elements.find((el) => el.type === 'frame')).toMatchObject({ name: 'Payments team' });
  });

  it("makes a cell's words bold when its style says so", () => {
    const { elements } = importFromDrawio(
      '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
        '<mxCell id="2" value="Orders" style="rounded=0;fontStyle=3;" vertex="1" parent="1">' +
        '<mxGeometry x="0" y="0" width="100" height="50" as="geometry"/></mxCell>' +
        '</root></mxGraphModel>',
    );
    const text = elements.find((el) => el.type === 'text') as TextElement;
    expect(text).toMatchObject({
      text: 'Orders',
      runs: [{ text: 'Orders', bold: true, italic: true }],
    });
  });
});

describe('underline, colours and marker pens', () => {
  const runs = [
    { text: 'pay', underline: true, color: '#e03131' },
    { text: ' and ' },
    { text: 'ship', highlight: '#ffec99' },
  ];

  it('go out as HTML and come back', () => {
    const html = labelHtml({ text: 'pay and ship', runs }, DRAWIO);
    expect(html).toBe(
      '<span style="color: #e03131"><u>pay</u></span> and ' +
        '<span style="background-color: #ffec99">ship</span>',
    );
    expect(readLabelHtml(html, {}, { colours: true })).toEqual({ text: 'pay and ship', runs });
  });

  it('are read as draw.io writes them', () => {
    const html =
      '<font color="#FF0000">a</font><font style="color: rgb(0, 128, 0);">b</font>' +
      '<span style="background-color: rgba(0, 0, 0, 0);">c</span>';
    expect(readLabelHtml(html, {}, { colours: true }).runs).toEqual([
      { text: 'a', color: '#ff0000' },
      { text: 'b', color: '#008000' },
      { text: 'c' },
    ]);
  });

  it('a web page’s colours stay there; what’s marked or underlined in it is meant', () => {
    const html =
      '<p style="color: #333">see <mark>this</mark>, <u>that</u> and ' +
      '<a href="https://acme.com" style="text-decoration: underline">docs</a></p>';
    expect(readLabelHtml(html).runs).toEqual([
      { text: 'see ' },
      { text: 'this', highlight: '#ffec99' },
      { text: ', ' },
      { text: 'that', underline: true },
      { text: ' and ' },
      { text: 'docs', link: 'https://acme.com/' },
    ]);
  });
});
