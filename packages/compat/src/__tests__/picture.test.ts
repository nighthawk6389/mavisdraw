import { deflateRawSync, deflateSync } from 'node:zlib';
import { describe, it, expect } from 'vitest';
import { diagramInPicture } from '../picture';

/** SVG and PNG files from draw.io and Excalidraw carry the diagram they show. */

const FILE =
  '<mxfile><diagram name="A &amp; B"><mxGraphModel><root/></mxGraphModel></diagram></mxfile>';
const SCENE = '{"type":"excalidraw","version":2,"elements":[{"id":"café"}]}';
const bytes = (text: string) => new Uint8Array(Buffer.from(text)).buffer;
const attribute = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const svg = (content: string) =>
  bytes(
    `<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd">\n` +
      `<svg xmlns="http://www.w3.org/2000/svg" width="9" content="${content}"><g/></svg>`,
  );
const commented = (version: number, payload: string) =>
  bytes(
    `<svg width="9"><!-- svg-source:excalidraw --><metadata>` +
      `<!-- payload-type:application/vnd.excalidraw+json --><!-- payload-version:${version} -->` +
      `<!-- payload-start -->${payload}<!-- payload-end --></metadata></svg>`,
  );

/** A PNG with one chunk between its header and its end (nothing here checks the sums). */
function png(type: string, data: Buffer): ArrayBuffer {
  const chunk = (name: string, body: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length);
    return Buffer.concat([length, Buffer.from(name), body, Buffer.alloc(4)]);
  };
  const file = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', Buffer.alloc(13)),
    chunk(type, data),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return new Uint8Array(file).buffer;
}
const packed = JSON.stringify({
  version: '1',
  encoding: 'bstring',
  compressed: true,
  encoded: deflateSync(SCENE).toString('latin1'),
});

describe('diagramInPicture', () => {
  it('finds draw.io’s in an SVG: as XML, URL-encoded, or packed', async () => {
    const drawing = { format: 'drawio', text: FILE };
    expect(await diagramInPicture(svg(attribute(FILE)))).toEqual(drawing);
    expect(await diagramInPicture(svg(encodeURIComponent(FILE)))).toEqual(drawing);
    const page = deflateRawSync(encodeURIComponent(FILE)).toString('base64');
    expect(await diagramInPicture(svg(page))).toEqual({
      format: 'drawio',
      text: `<mxfile><diagram>${page}</diagram></mxfile>`,
    });
  });

  it('finds draw.io’s in a PNG, whichever kind of text chunk it’s in', async () => {
    const drawing = { format: 'drawio', text: FILE };
    const url = encodeURIComponent(FILE);
    expect(await diagramInPicture(png('tEXt', Buffer.from(`mxfile\0${url}`)))).toEqual(drawing);
    // (Older draw.io leaves out the header PNG asks for)
    for (const pack of [deflateSync, deflateRawSync]) {
      const deflated = Buffer.concat([Buffer.from('mxGraphModel\0\0'), pack(url)]);
      expect(await diagramInPicture(png('zTXt', deflated))).toEqual(drawing);
    }
    const international = Buffer.from(`mxfile\0\0\0en\0\0${url}`);
    expect(await diagramInPicture(png('iTXt', international))).toEqual(drawing);
  });

  it('finds Excalidraw’s, old and new', async () => {
    const drawing = { format: 'excalidraw', text: SCENE };
    const first = Buffer.from(SCENE).toString('base64');
    expect(await diagramInPicture(commented(1, first))).toEqual(drawing);
    const second = Buffer.from(packed, 'latin1').toString('base64');
    expect(await diagramInPicture(commented(2, second))).toEqual(drawing);
    const chunk = Buffer.from(`application/vnd.excalidraw+json\0${packed}`, 'latin1');
    expect(await diagramInPicture(png('tEXt', chunk))).toEqual(drawing);
  });

  it('says there’s none in a picture that’s only a picture', async () => {
    expect(await diagramInPicture(bytes('<svg width="9"><g content="x"/></svg>'))).toBeNull();
    expect(await diagramInPicture(svg('a drawing'))).toBeNull();
    expect(await diagramInPicture(png('tEXt', Buffer.from('Author\0Ada')))).toBeNull();
    expect(await diagramInPicture(bytes('GIF89a'))).toBeNull();
  });
});
