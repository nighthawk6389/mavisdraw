/** A type or a name, as Mermaid takes them: one word, without some signs. */
export const word = (text: string) =>
  text
    .replace(/ /g, '_')
    .replace(/[^\p{L}\p{N}_()[\]?-]+/gu, '_')
    .replace(/^(?=[^\p{L}_])/u, '_');
