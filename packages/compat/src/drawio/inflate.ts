/**
 * draw.io can save its pages compressed (File › Properties › Compressed, and
 * the default in its older versions): each <diagram> then holds its model as
 * text, URL-encoded, deflated and in base64, instead of as XML.
 */

import { inflateBudget, inflateText, toBytes } from '../inflate';

/** A <diagram> holding only text (one saved plain holds an <mxGraphModel>). */
const COMPRESSED_PAGE =
  /(<diagram\b(?:"[^"]*"|'[^']*'|[^>"'])*>)\s*([A-Za-z0-9+/=\s]+?)\s*(<\/diagram>)/g;

/** A draw.io file with its compressed pages written out as XML; any other as it is. */
export async function inflateDrawio(xml: string): Promise<string> {
  const pages = Array.from(xml.matchAll(COMPRESSED_PAGE));
  if (pages.length === 0) return xml;
  const budget = inflateBudget();
  let out = '';
  let from = 0;
  for (const page of pages) {
    const [all, open, data, close] = page;
    let model: string;
    try {
      const bytes = toBytes(atob(data.replace(/\s+/g, '')));
      model = decodeURIComponent(await inflateText(bytes, 'deflate-raw', budget));
    } catch (err) {
      if (budget.left < 0) throw err;
      throw new Error('a page of this draw.io file is damaged, so it can’t be read', {
        cause: err,
      });
    }
    out += xml.slice(from, page.index) + open + model + close;
    from = page.index + all.length;
  }
  return out + xml.slice(from);
}
