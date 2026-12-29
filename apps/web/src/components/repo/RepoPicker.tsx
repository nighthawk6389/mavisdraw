import { useEffect, useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { apiListAllGitHubRepos, type GitHubRepo } from '../../services/github';
import { namedRepo } from '../../repo/namedRepo';

/** More than anyone reads down: finding is by typing. */
const SHOWN = 100;

/**
 * Picks one repository: from those the account sees, last changed first,
 * found by typing part of the name. One that isn't among them (somebody
 * else's public one) can be named, or its GitHub address pasted.
 */
export default function RepoPicker({
  connectionId,
  value,
  onChange,
}: {
  connectionId: string;
  /** "owner/name", or "" */
  value: string;
  onChange: (fullName: string) => void;
}) {
  const [listed, setListed] = useState<{
    connectionId: string;
    repos: GitHubRepo[];
    failed: string | null;
  } | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    apiListAllGitHubRepos(connectionId)
      .then((repos) => !cancelled && setListed({ connectionId, repos, failed: null }))
      .catch((err: unknown) => {
        if (cancelled) return;
        const failed = err instanceof Error ? err.message : 'The repositories couldn’t be listed.';
        setListed({ connectionId, repos: [], failed });
      });
    return () => {
      cancelled = true;
    };
  }, [connectionId]);
  // (Another account's aren't this one's: still to come)
  const current = listed?.connectionId === connectionId ? listed : null;
  const repos = current?.repos ?? null;
  const failed = current?.failed ?? null;

  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = repos ?? [];
    return q ? all.filter((r) => r.full_name.toLowerCase().includes(q)) : all;
  }, [repos, query]);
  const named = namedRepo(query);
  const known = named && repos?.find((r) => r.full_name.toLowerCase() === named.toLowerCase());

  const row = (fullName: string, detail: React.ReactNode) => (
    <li key={fullName} role="option" aria-selected={value === fullName}>
      <button
        type="button"
        className={`flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs ${
          value === fullName ? 'bg-ui-accent-soft text-ui-accent' : 'text-ui-fg hover:bg-ui-hover'
        }`}
        onClick={() => onChange(fullName)}
      >
        <span className="shrink-0 font-medium">{fullName}</span>
        {detail}
      </button>
    </li>
  );

  return (
    <div className="space-y-2" data-testid="repo-picker">
      <input
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          onChange('');
        }}
        placeholder="Find a repository, or paste its address"
        aria-label="Find a repository"
        className="w-full rounded-md border border-ui-border-strong bg-ui-surface px-2 py-1.5"
      />
      {failed && (
        <p className="text-xs text-ui-danger" role="alert">
          {failed}
        </p>
      )}
      <ul
        role="listbox"
        aria-label="Repository"
        className="max-h-44 overflow-y-auto rounded-md border border-ui-border"
      >
        {repos === null && <li className="px-2 py-2 text-xs text-ui-subtle">Loading…</li>}
        {named && !known && repos !== null && row(named, <Quiet>from its name</Quiet>)}
        {(known ? [known] : found).slice(0, SHOWN).map((r) =>
          row(
            r.full_name,
            <>
              {r.private && (
                <Lock size={12} className="shrink-0 text-ui-subtle" aria-label="Private" />
              )}
              {r.description && <Quiet>{r.description}</Quiet>}
            </>,
          ),
        )}
        {repos !== null && !named && found.length === 0 && (
          <li className="px-2 py-2 text-xs text-ui-subtle">
            {query
              ? 'Nothing by that name. Type owner/name for one that isn’t yours.'
              : 'This account sees no repositories.'}
          </li>
        )}
        {!known && found.length > SHOWN && (
          <li className="px-2 py-1.5 text-xs text-ui-subtle">
            And {found.length - SHOWN} more: type part of the name.
          </li>
        )}
      </ul>
    </div>
  );
}

function Quiet({ children }: { children: React.ReactNode }) {
  return <span className="min-w-0 truncate text-ui-subtle">{children}</span>;
}
