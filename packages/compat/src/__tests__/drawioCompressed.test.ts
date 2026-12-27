import { deflateRawSync } from 'node:zlib';
import { describe, it, expect } from 'vitest';
import type { TextElement } from '@mavisdraw/types';
import { importFromDrawio, inflateDrawio } from '../drawio';

/** draw.io files saved compressed: each page is text, not XML. */

const model = (label: string) =>
  `<mxGraphModel gridSize="10"><root><mxCell id="0"/><mxCell id="1" parent="0"/>` +
  `<mxCell id="a" value="${label}" style="rounded=1;" vertex="1" parent="1">` +
  `<mxGeometry x="40" y="40" width="120" height="60" as="geometry"/></mxCell></root></mxGraphModel>`;
/** As draw.io packs a page. */
const pack = (xml: string) => deflateRawSync(encodeURIComponent(xml)).toString('base64');
const words = (xml: string) =>
  importFromDrawio(xml)
    .elements.filter((el) => el.type === 'text')
    .map((el) => (el as TextElement).text);

describe('inflateDrawio', () => {
  it('opens compressed pages, each with its name, beside plain ones', async () => {
    const file =
      `<mxfile host="app.diagrams.net"><diagram id="p1" name="A > B">${pack(model('Café API'))}</diagram>` +
      `<diagram id="p2" name="Plain">${model('Worker')}</diagram>\n` +
      `<diagram id="p3" name="Last">\n  ${pack(model('Orders DB'))}\n</diagram></mxfile>`;
    const xml = await inflateDrawio(file);
    expect(words(xml)).toEqual(['Café API', 'Worker', 'Orders DB']);
    expect(importFromDrawio(xml).diagrams.map((d) => d.title)).toEqual(['A > B', 'Plain', 'Last']);
  });

  it('leaves a plain file, and a page with nothing in it, as they are', async () => {
    const plain = `<mxfile><diagram name="P">${model('API')}</diagram><diagram name="Empty"></diagram></mxfile>`;
    expect(await inflateDrawio(plain)).toBe(plain);
  });

  it('says so when a page is damaged', async () => {
    const broken = `<mxfile><diagram name="P">${pack(model('API')).slice(0, 40)}</diagram></mxfile>`;
    await expect(inflateDrawio(broken)).rejects.toThrow('damaged');
    await expect(inflateDrawio('<mxfile><diagram>notbase64</diagram></mxfile>')).rejects.toThrow(
      'damaged',
    );
  });
});
