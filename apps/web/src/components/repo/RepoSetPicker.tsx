import { useEffect, useMemo, useState } from 'react';
import { apiListOwnerRepos, type RepoRef } from '../../services/api';
import { apiListGitHubRepos } from '../../services/github';
import { toast } from '../../stores/toastStore';

interface Listed {
  fullName: string;
  description: string | null;
  /** Archived or a fork: listed, not picked unless asked. */
  aside: boolean;
}

/**
 * Pick the repositories for one map: from those your GitHub account sees,
 * or all of one organization's. The top level of the map will show them
 * side by side, with what they share and how they call each other.
 */
export default function RepoSetPicker({
  connectionId,
  busy,
  progress,
  onMap,
}: {
  connectionId: string;
  busy: boolean;
  /** "Reading 3 of 12…" while it maps. */
  progress: string | null;
  onMap: (repos: RepoRef[], label: string) => void;
}) {
  const [owner, setOwner] = useState('');
  const [listed, setListed] = useState<Listed[]>([]);
  const [listedFor, setListedFor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());

  // Start with the repositories this account sees (several pages)
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      const all: Listed[] = [];
      for (let page = 1; page <= 3; page++) {
        const { repos } = await apiListGitHubRepos(connectionId, page, 100);
        all.push(
          ...repos.map((r) => ({
            fullName: r.full_name,
            description: r.description ?? null,
            aside: false,
          })),
        );
        if (repos.length < 100) break;
      }
      if (!cancelled) {
        setListed(all);
        setListedFor(null);
      }
    })()
      .catch(() => undefined)
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [connectionId]);

  const listOwner = async () => {
    const name = owner.trim();
    if (!name) return;
    setLoading(true);
    try {
      const { repos } = await apiListOwnerRepos(connectionId, name);
      const next = repos.map((r) => ({
        fullName: `${name}/${r.name}`,
        description: r.description,
        aside: r.archived || r.fork,
      }));
      setListed(next);
      setListedFor(name);
      // An organization's map: all of it, but archived repositories and forks
      setPicked(new Set(next.filter((r) => !r.aside).map((r) => r.fullName)));
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? listed.filter((r) => r.fullName.toLowerCase().includes(q)) : listed;
  }, [listed, filter]);

  const toggle = (name: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  const map = () => {
    const repos = listed
      .filter((r) => picked.has(r.fullName))
      .map((r) => {
        const [o, n] = r.fullName.split('/');
        return { owner: o, repo: n };
      });
    const owners = new Set(repos.map((r) => r.owner.toLowerCase()));
    const label =
      owners.size === 1
        ? `${repos[0].owner} (${repos.length} repositories)`
        : `${repos.length} repositories`;
    onMap(repos, label);
  };

  return (
    <div className="space-y-2" data-testid="repo-set-picker">
      <div className="flex gap-2">
        <input
          value={owner}
          onChange={(e) => setOwner(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void listOwner()}
          placeholder="An organization, e.g. acme"
          aria-label="Organization"
          className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-1.5"
        />
        <button
          type="button"
          disabled={!owner.trim() || loading}
          className="rounded-md border border-gray-300 px-3 hover:bg-gray-50 disabled:opacity-50"
          onClick={() => void listOwner()}
        >
          List its repositories
        </button>
      </div>
      <input
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        type="search"
        placeholder="Filter…"
        aria-label="Filter repositories"
        className="w-full rounded-md border border-gray-300 px-2 py-1 text-xs"
      />
      <div className="flex items-center justify-between text-xs text-gray-500">
        <span>
          {loading
            ? 'Loading…'
            : `${listed.length} repositories${listedFor ? ` of ${listedFor}` : ''} · ${picked.size} picked`}
        </span>
        <span className="flex gap-2">
          <button
            type="button"
            className="hover:text-gray-800"
            onClick={() =>
              setPicked(
                (prev) =>
                  new Set([...prev, ...shown.filter((r) => !r.aside).map((r) => r.fullName)]),
              )
            }
          >
            Pick all shown
          </button>
          <button
            type="button"
            className="hover:text-gray-800"
            onClick={() => setPicked(new Set())}
          >
            None
          </button>
        </span>
      </div>
      <ul
        className="max-h-48 overflow-y-auto rounded-md border border-gray-200"
        aria-label="Repositories"
      >
        {shown.map((r) => (
          <li key={r.fullName}>
            <label className="flex cursor-pointer items-center gap-2 px-2 py-1 text-xs hover:bg-gray-50">
              <input
                type="checkbox"
                checked={picked.has(r.fullName)}
                onChange={() => toggle(r.fullName)}
              />
              <span className={r.aside ? 'text-gray-400' : 'text-gray-800'}>{r.fullName}</span>
              {r.aside && <span className="text-[10px] text-gray-400">archived or fork</span>}
              {r.description && <span className="truncate text-gray-400">{r.description}</span>}
            </label>
          </li>
        ))}
        {!loading && shown.length === 0 && (
          <li className="px-2 py-2 text-xs text-gray-400">No repositories</li>
        )}
      </ul>
      <div className="flex items-center justify-end gap-3">
        {progress && (
          <span className="text-xs text-gray-500" aria-live="polite">
            {progress}
          </span>
        )}
        <button
          type="button"
          disabled={picked.size < 2 || busy}
          className="rounded-md bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          onClick={map}
        >
          Map {picked.size} repositories
        </button>
      </div>
    </div>
  );
}
