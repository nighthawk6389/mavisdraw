/** The board a link of Miro's goes to (as its address bar has it, or "Copy board link"). */
export function miroBoardIn(text: string): string | null {
  const given = text.trim();
  if (!/^(https?:\/\/)?([\w-]+\.)*miro\.com\//i.test(given)) return null;
  const address = given.replace(/^(https?:\/\/)?/i, 'https://');
  if (!URL.canParse(address)) return null;
  const at = /^\/app\/(?:board|live-embed|embed)\/([^/]+)/.exec(new URL(address).pathname)?.[1];
  const id = at?.replace(/%3D/gi, '=') ?? '';
  return /^[\w=-]{4,100}$/.test(id) ? id : null;
}
