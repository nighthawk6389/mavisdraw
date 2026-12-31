import type { ExportFormat, LinearElement, MavisElement } from '@mavisdraw/types';
import { isFrame, isFreeText } from '@mavisdraw/math';
import { isNote } from '../../editor/notes';

/** What a file of the format has no place for, by what one and several of it are called. */
type Kinds = Array<{ one: string; many: string; is: (el: MavisElement) => boolean }>;

const PICTURES: Kinds[number] = {
  one: 'picture',
  many: 'pictures',
  is: (el) => el.type === 'image',
};
const DRAWINGS: Kinds[number] = {
  one: 'pen drawing',
  many: 'pen drawings',
  is: (el) => el.type === 'freedraw',
};

/** Mermaid's connectors all go from something to something. */
const LOOSE: Kinds[number] = {
  one: 'connector with a loose end',
  many: 'connectors with a loose end',
  is: (el) =>
    (el.type === 'arrow' || el.type === 'line') &&
    !((el as LinearElement).startBinding && (el as LinearElement).endBinding),
};

/** Free text is a part of a flowchart when a connector joins it. */
function textOnItsOwn(elements: readonly MavisElement[]): Kinds[number] {
  const joined = new Set(
    elements.flatMap((el) => {
      if (el.type !== 'arrow' && el.type !== 'line') return [];
      const { startBinding, endBinding } = el as LinearElement;
      return [startBinding?.elementId, endBinding?.elementId];
    }),
  );
  return {
    one: 'text on its own',
    many: 'texts on their own',
    is: (el) => isFreeText(el) && el.text.trim() !== '' && !joined.has(el.id),
  };
}

function kindsLeftOut(
  format: ExportFormat,
  elements: readonly MavisElement[],
  mermaid: () => string,
): Kinds {
  if (format === 'miro') return [PICTURES, DRAWINGS];
  if (format === 'llm-text') return [DRAWINGS];
  if (format !== 'mermaid') return [];
  const always = [PICTURES, DRAWINGS];
  const kind = /^\w+/.exec(mermaid())?.[0];
  if (kind === 'sequenceDiagram') return always;
  if (kind === 'flowchart') return [...always, textOnItsOwn(elements), LOOSE];
  // (Of tables or classes: nothing else is in it)
  return [
    ...always,
    { one: 'text', many: 'texts', is: isFreeText },
    { one: 'sticky note', many: 'sticky notes', is: isNote },
    { one: 'frame', many: 'frames', is: isFrame },
    LOOSE,
  ];
}

/** The longest text Mermaid draws, unless the page it's on allows more (its `maxTextSize`). */
const MERMAID_LIMIT = 50_000;

/** Said of a Mermaid file most of what draws them won't take. Null when it's fine. */
export function tooLong(mermaid: string): string | null {
  if (mermaid.length <= MERMAID_LIMIT) return null;
  const [limit, length] = [MERMAID_LIMIT, mermaid.length].map((n) => n.toLocaleString('en'));
  return (
    `Mermaid draws up to ${limit} characters unless a page sets it to more, and this is ${length}. ` +
    'For less, export without the nested diagrams, or from inside one of them.'
  );
}

const FILE: Partial<Record<ExportFormat, string>> = {
  miro: 'A Miro file',
  mermaid: 'Mermaid',
  'llm-text': 'Markdown',
};

/**
 * What won't be in the file, said before it's gone: "Mermaid can't hold 2
 * pictures and 1 pen drawing. They won't be in the file." Null when it all is.
 */
export function leftOut(
  format: ExportFormat,
  elements: readonly MavisElement[],
  /** What it is in Mermaid (a flowchart, tables, classes…), asked for only when it matters. */
  mermaid: () => string,
): string | null {
  const live = elements.filter((el) => !el.isDeleted);
  let total = 0;
  const said = kindsLeftOut(format, live, mermaid).flatMap(({ one, many, is }) => {
    const n = live.filter(is).length;
    total += n;
    return n > 0 ? [`${n} ${n === 1 ? one : many}`] : [];
  });
  if (said.length === 0) return null;
  const list = said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : said[0];
  return `${FILE[format]} has no place for ${list}: ${total === 1 ? 'it' : 'they'} won’t be in the file.`;
}
