import { inflateSync } from 'node:zlib';

/** What a PDF is made of, as text: its parts are compressed. */
function pdfText(pdf: Buffer): string {
  const text = pdf.toString('latin1');
  const parts = [...text.matchAll(/stream\r?\n/g)].map((m) => {
    const from = m.index + m[0].length;
    try {
      return inflateSync(pdf.subarray(from, text.indexOf('endstream', from))).toString('latin1');
    } catch {
      return '';
    }
  });
  return [text, ...parts].join('\n');
}

/** What the links in a PDF open, in order: an address, or "page" for another page of it. */
export function pdfLinks(pdf: Buffer): string[] {
  return pdfText(pdf)
    .split('/Subtype /Link')
    .slice(1)
    .map((annotation) => {
      const to = /\/URI <([0-9a-f]+)>|\/Dest \[/i.exec(annotation);
      return to?.[1] ? Buffer.from(to[1], 'hex').toString() : 'page';
    });
}
