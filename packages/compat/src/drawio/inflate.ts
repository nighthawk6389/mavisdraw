/**
 * draw.io can save its pages compressed (File › Properties › Compressed, and
 * the default in its older versions): each <diagram> then holds its model as
 * text, URL-encoded, deflated and in base64, instead of as XML.
 */

/** The most a file's pages may come to once inflated: far beyond any real one. */
const MAX_INFLATED = 100 * 1024 * 1024;

/** A <diagram> holding only text (one saved plain holds an <mxGraphModel>). */
const COMPRESSED_PAGE =
  /(<diagram\b(?:"[^"]*"|'[^']*'|[^>"'])*>)\s*([A-Za-z0-9+/=\s]+?)\s*(<\/diagram>)/g;

async function inflate(base64: string, budget: { left: number }): Promise<string> {
  const bytes = Uint8Array.from(atob(base64.replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const inflated = new Response(bytes).body!.pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = inflated.getReader();
  const decoder = new TextDecoder();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    budget.left -= value.byteLength;
    if (budget.left < 0) {
      await reader.cancel();
      throw new Error('this draw.io file is too big to open');
    }
    text += decoder.decode(value, { stream: true });
  }
  return decodeURIComponent(text + decoder.decode());
}

/** A draw.io file with its compressed pages written out as XML; any other as it is. */
export async function inflateDrawio(xml: string): Promise<string> {
  const pages = Array.from(xml.matchAll(COMPRESSED_PAGE));
  if (pages.length === 0) return xml;
  const budget = { left: MAX_INFLATED };
  let out = '';
  let from = 0;
  for (const page of pages) {
    const [all, open, data, close] = page;
    let model: string;
    try {
      model = await inflate(data, budget);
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
