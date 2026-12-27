import { listMarker, type FormattedText } from '@mavisdraw/math';
import { readLabelHtml } from '@mavisdraw/compat/html';

/**
 * What was copied elsewhere, as text here: with its bold, links, lists and
 * such when the page or document it's from gave it any (`html`), otherwise
 * exactly the words (`text`), whose spaces and lines HTML can lose.
 */
export function pastedText(text: string, html: string): FormattedText {
  const words = text.replace(/\r\n?/g, '\n');
  if (!html) return { text: words };
  const read = readLabelHtml(html);
  const hasLook = !!read.runs || read.text.split('\n').some((line) => listMarker(line));
  return read.text.trim() && (hasLook || !words) ? read : { text: words };
}
