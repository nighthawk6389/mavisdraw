/**
 * Diagrams that come inside pictures. draw.io and Excalidraw save SVG and PNG
 * files (architecture.drawio.svg, say) that show a drawing anywhere a picture
 * does, and carry the drawing itself for whoever opens them to edit: draw.io's
 * in the SVG's `content`, Excalidraw's between comments, and both in a text
 * chunk of a PNG.
 */

import { inflateBudget, inflateText, toBytes } from './inflate';

export interface DiagramInPicture {
  format: 'drawio' | 'excalidraw';
  /** The file it would be, saved as a diagram. */
  text: string;
}

const EXCALIDRAW = 'application/vnd.excalidraw+json';
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

/** The diagram in an SVG or PNG file; null when it's a picture and nothing more. */
export async function diagramInPicture(file: ArrayBuffer): Promise<DiagramInPicture | null> {
  const bytes = new Uint8Array(file);
  if (PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)) return inPng(file);
  const text = new TextDecoder().decode(bytes);
  return /<svg\b/i.test(text) ? inSvg(text) : null;
}

async function inSvg(svg: string): Promise<DiagramInPicture | null> {
  if (svg.includes(`payload-type:${EXCALIDRAW}`)) {
    const data = /<!-- payload-start -->\s*([\w+/=\s]+?)\s*<!-- payload-end -->/.exec(svg)?.[1];
    const version = /<!-- payload-version:(\d+) -->/.exec(svg)?.[1] ?? '1';
    if (!data) return null;
    const packed = atob(data.replace(/\s+/g, ''));
    // (The first version is the text itself, in UTF-8)
    return excalidraw(version === '1' ? new TextDecoder().decode(toBytes(packed)) : packed);
  }
  const root = /<svg\b(?:"[^"]*"|'[^']*'|[^>"'])*>/i.exec(svg)?.[0] ?? '';
  const content = /\scontent=(?:"([^"]*)"|'([^']*)')/.exec(root);
  return content ? drawio(unescaped(content[1] ?? content[2])) : null;
}

async function inPng(file: ArrayBuffer): Promise<DiagramInPicture | null> {
  for (const [keyword, bytes, deflated] of textChunks(file)) {
    if (!['mxfile', 'mxGraphModel', EXCALIDRAW].includes(keyword)) continue;
    // (A byte to each character: Excalidraw packs its own bytes that way)
    const text = deflated
      ? await inflated(bytes)
      : Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
    const inside = await (keyword === EXCALIDRAW ? excalidraw(text) : drawio(text));
    if (inside) return inside;
  }
  return null;
}

/** A deflated chunk: as PNG has it, or as older draw.io wrote it, without the header. */
const inflated = (bytes: Uint8Array<ArrayBuffer>): Promise<string> =>
  // (The header's first byte: deflate, in a window of 32 KB)
  inflateText(bytes, bytes[0] === 0x78 ? 'deflate' : 'deflate-raw', inflateBudget());

/** draw.io's file as it's put in a picture: as XML, URL-encoded, or one page packed. */
function drawio(content: string): DiagramInPicture | null {
  let text = content.trim();
  if (/^%3C/i.test(text)) text = decodeURIComponent(text);
  if (/^<mx(file|GraphModel)\b/.test(text)) return { format: 'drawio', text };
  if (!/^[A-Za-z0-9+/=\s]{40,}$/.test(text)) return null;
  return { format: 'drawio', text: `<mxfile><diagram>${text}</diagram></mxfile>` };
}

/** Excalidraw's: the scene, or the scene packed (`{ encoded, compressed }`). */
async function excalidraw(json: string): Promise<DiagramInPicture | null> {
  const packed = JSON.parse(json) as { type?: string; encoded?: string; compressed?: boolean };
  if (packed.type === 'excalidraw') return { format: 'excalidraw', text: json };
  if (typeof packed.encoded !== 'string') return null;
  const bytes = toBytes(packed.encoded);
  const text = packed.compressed
    ? await inflateText(bytes, 'deflate', inflateBudget())
    : new TextDecoder().decode(bytes);
  return { format: 'excalidraw', text };
}

/** A PNG's text chunks: keyword, value, and whether the value is deflated. */
function* textChunks(file: ArrayBuffer): Generator<[string, Uint8Array<ArrayBuffer>, boolean]> {
  const view = new DataView(file);
  const ascii = (from: number, to: number) =>
    String.fromCharCode(...new Uint8Array(file, from, to - from));
  for (let at = 8; at + 12 <= file.byteLength;) {
    const length = view.getUint32(at);
    const type = ascii(at + 4, at + 8);
    const start = at + 8;
    const end = start + length;
    if (end > file.byteLength) return;
    if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
      const data = new Uint8Array(file, start, length);
      const nul = data.indexOf(0);
      if (nul > 0 && nul < 80) {
        const keyword = ascii(start, start + nul);
        if (type === 'tEXt') yield [keyword, data.slice(nul + 1), false];
        // (After the keyword: the method, always deflate)
        else if (type === 'zTXt') yield [keyword, data.slice(nul + 2), true];
        else {
          // (Whether it's deflated, the method, a language and a translated keyword)
          const language = data.indexOf(0, nul + 3);
          const from = data.indexOf(0, language + 1) + 1;
          if (language > 0 && from > 0) yield [keyword, data.slice(from), data[nul + 1] === 1];
        }
      }
    }
    at = end + 4;
  }
}

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };

/** An XML attribute's value as it was before it was written in. */
const unescaped = (value: string): string =>
  value.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, decimal, name: string) => {
    if (name) return ENTITIES[name] ?? all;
    const code = parseInt(hex ?? decimal, hex ? 16 : 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
