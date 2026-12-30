/** Words on one line of a Mermaid file: what it would read as more than words, by number. */
export const lineWords = (text: string) =>
  text
    .trim()
    .replace(/[#;]/g, (sign) => (sign === '#' ? '#35;' : '#59;'))
    .replace(/</g, '#lt;')
    .replace(/%%/g, '#37;#37;')
    .replace(/[^\S\n]*\n[^\S\n]*/g, '<br>');
