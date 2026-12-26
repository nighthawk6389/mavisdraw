import { describe, expect, it } from 'vitest';
import type { TextElement } from '@mavisdraw/types';
import { labelHtml, readLabelHtml } from '../html';
import { importFromDrawio } from '../drawio';

const DRAWIO = { bold: 'b', italic: 'i' };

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
  ])('reads back what it wrote: %j', (label) => {
    expect(readLabelHtml(labelHtml(label, DRAWIO))).toEqual({ runs: undefined, ...label });
  });

  it("reads draw.io's own markup", () => {
    expect(readLabelHtml('<div>Orders</div><div><br></div><div>API</div>').text).toBe(
      'Orders\n\nAPI',
    );
    expect(readLabelHtml('Orders<div>API</div>').text).toBe('Orders\nAPI');
    expect(readLabelHtml('<ul><li>a</li><li>b<ol><li>c</li></ol></li></ul>').text).toBe(
      '• a\n• b\n   1. c',
    );
    expect(readLabelHtml('<span style="font-weight: bold">a</span> b').runs).toEqual([
      { text: 'a', bold: true },
      { text: ' b' },
    ]);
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
