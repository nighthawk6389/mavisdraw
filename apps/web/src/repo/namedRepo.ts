/** An owner's or a repository's name, as GitHub allows them. */
const NAME = /^(?!\.+$)[A-Za-z0-9_.-]{1,100}$/;

/**
 * The repository a text names: "owner/name", or its address on GitHub
 * (https, ssh or none, to any page in it). Null when it names none.
 */
export function namedRepo(text: string): string | null {
  const typed = text.trim();
  const address = /^(?:https?:\/\/|ssh:\/\/|git@)(?:[^/@\s]+@)?[^/:\s]+[/:](.+)$/i.exec(typed);
  const bare = /^(?:www\.)?github\.[a-z0-9.-]+\/(.+)$/i.exec(typed);
  const path = address?.[1] ?? bare?.[1] ?? typed;
  const [owner, name, ...rest] = path.split(/[?#]/)[0].split('/').filter(Boolean);
  if (!owner || !name) return null;
  // (Typed by hand it's just the two; an address may go on into the repository)
  if (rest.length > 0 && !address && !bare) return null;
  const repo = name.replace(/\.git$/i, '');
  return NAME.test(owner) && NAME.test(repo) ? `${owner}/${repo}` : null;
}
