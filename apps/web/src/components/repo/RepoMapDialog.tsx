import React, { useEffect, useRef, useState } from 'react';
import {
  describeDrift,
  rulesProblems,
  type DriftChange,
  type RepoSnapshot,
} from '@mavisdraw/compat';
import {
  applyDrift,
  checkDrift,
  checkRepoSetDrift,
  focusElement,
  generateMapFromRepo,
  generateMapFromRepos,
  markUpToDate,
  portalForPath,
  snapshotFromFolder,
  snapshotFromGitHub,
  useRepoStore,
} from '../../repo/repoMap';
import {
  apiGetGitHubStatus,
  apiListGitHubRepos,
  type GitHubConnection,
  type GitHubRepo,
} from '../../services/github';
import { toast } from '../../stores/toastStore';
import PullRequestChecks from './PullRequestChecks';
import InvestigationPanel from './InvestigationPanel';
import RepoSetPicker from './RepoSetPicker';
import type { RepoRef } from '../../services/api';
import { useModalDialog } from '../ui/useModalDialog';

const timeAgo = (iso: string) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleDateString();
};

/** Tell whoever wrote the repository's topology rules about ones that were skipped. */
function warnAboutRules(snapshot: RepoSnapshot) {
  const problems = rulesProblems(snapshot);
  if (problems.length === 0) return;
  const more = problems.length > 1 ? ` (and ${problems.length - 1} more)` : '';
  toast(`${problems[0]}${more}`, 'error');
}

/** A folder picker (webkitdirectory isn't in React's input typings). */
function FolderInput({ onPick, label }: { onPick: (files: FileList) => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.setAttribute('webkitdirectory', '');
    ref.current?.setAttribute('directory', '');
  }, []);
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700">
      {label}
      <input
        ref={ref}
        type="file"
        multiple
        className="sr-only"
        data-testid="repo-folder-input"
        onChange={(e) => e.target.files?.length && onPick(e.target.files)}
      />
    </label>
  );
}

/** Generate a map from a repository, and keep it in line with the code. */
export default function RepoMapDialog() {
  const open = useRepoStore((s) => s.dialogOpen);
  const setOpen = useRepoStore((s) => s.setDialogOpen);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog(dialogRef, () => setOpen(false), open);
  const source = useRepoStore((s) => s.source);
  const drift = useRepoStore((s) => s.drift);
  const applied = useRepoStore((s) => s.applied);
  const [busy, setBusy] = useState(false);
  const [connections, setConnections] = useState<GitHubConnection[]>([]);
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [repoChoice, setRepoChoice] = useState('');
  const [ref, setRef] = useState('');
  const [several, setSeveral] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const reading = (done: number, total: number) => setProgress(`Reading ${done} of ${total}…`);

  // GitHub, if connected: offer its repositories
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    apiGetGitHubStatus()
      .then(({ connections }) => {
        if (cancelled) return;
        setConnections(connections);
        if (connections[0]) {
          return apiListGitHubRepos(connections[0].id).then((r) => {
            if (!cancelled) setRepos(r.repos ?? []);
          });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Something went wrong', 'error');
    } finally {
      setBusy(false);
    }
  };

  const generateFromFolder = (files: FileList) =>
    run(async () => {
      const snapshot = await snapshotFromFolder(files);
      const r = await generateMapFromRepo(snapshot, { kind: 'folder', label: snapshot.name });
      toast(
        `Mapped ${snapshot.name}: ${r.components} components, ${r.resources} databases, caches, queues and services, ${r.diagrams} levels`,
        'success',
      );
      warnAboutRules(snapshot);
      setOpen(false);
    });

  const generateFromGitHub = () =>
    run(async () => {
      const repo = repos.find((r) => r.full_name === repoChoice);
      const conn = connections[0];
      if (!repo || !conn) return;
      const [owner, name] = repo.full_name.split('/');
      const {
        snapshot,
        ref: resolved,
        truncated,
      } = await snapshotFromGitHub(conn.id, owner, name, ref || undefined);
      const r = await generateMapFromRepo(snapshot, {
        kind: 'github',
        label: `${repo.full_name}@${resolved}`,
        owner,
        repo: name,
        ref: resolved,
        connectionId: conn.id,
      });
      toast(
        `Mapped ${repo.full_name}: ${r.components} components, ${r.resources} databases, caches, queues and services, ${r.diagrams} levels${truncated ? ' (large repo: partly analysed)' : ''}`,
        'success',
      );
      warnAboutRules(snapshot);
      setOpen(false);
    });

  const generateFromRepos = (picked: RepoRef[], label: string) =>
    run(async () => {
      const conn = connections[0];
      if (!conn) return;
      try {
        const r = await generateMapFromRepos(conn.id, picked, label, reading);
        toast(
          `Mapped ${label}: ${r.components} components, ${r.resources} databases, caches, queues and services, ${r.diagrams} levels${r.truncated ? ` (${r.truncated} large: partly analysed)` : ''}`,
          'success',
        );
        setOpen(false);
      } finally {
        setProgress(null);
      }
    });

  const checkFolder = (files: FileList) =>
    run(async () => {
      const snapshot = await snapshotFromFolder(files);
      const changes = checkDrift(snapshot);
      if (changes.length === 0) toast('The map matches the code.', 'success');
      warnAboutRules(snapshot);
    });

  const checkGitHub = () =>
    run(async () => {
      // A map of several repositories: all of them, read again
      if (source?.repos?.length) {
        try {
          const changes = await checkRepoSetDrift(reading);
          if (changes.length === 0) toast('The map matches the code.', 'success');
        } finally {
          setProgress(null);
        }
        return;
      }
      if (!source?.connectionId || !source.owner || !source.repo) return;
      const { snapshot } = await snapshotFromGitHub(
        source.connectionId,
        source.owner,
        source.repo,
        source.ref,
      );
      const changes = checkDrift(snapshot);
      if (changes.length === 0) toast('The map matches the code.', 'success');
      warnAboutRules(snapshot);
    });

  const fix = (change: DriftChange, index: number) =>
    run(async () => {
      const problem = await applyDrift(change);
      if (problem) {
        toast(problem, 'info');
        return;
      }
      useRepoStore.setState((s) => ({ applied: new Set(s.applied).add(index) }));
    });

  const actionFor = (c: DriftChange): string =>
    c.kind === 'component-added'
      ? 'Add to map'
      : c.kind === 'component-removed'
        ? 'Remove from map'
        : c.kind.endsWith('-added')
          ? 'Connect'
          : 'Disconnect';

  const subjectOf = (c: DriftChange) =>
    c.kind === 'component-added' || c.kind === 'component-removed' ? c.component : c.from;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
      onClick={() => setOpen(false)}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Map ⇄ code"
        data-testid="repo-dialog"
        className="w-full max-w-xl rounded-xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h2 className="font-semibold text-gray-900">Map ⇄ code</h2>
          <button
            type="button"
            aria-label="Close"
            className="text-gray-400 hover:text-gray-600"
            onClick={() => setOpen(false)}
          >
            ×
          </button>
        </div>

        {!source ? (
          <div className="space-y-5 px-5 py-4 text-sm text-gray-700">
            <p>
              Turn a repository into a nested architecture map: one level per app and package
              (linked to its code), their main folders inside, and the databases, caches, topics,
              queues and services they read, publish to, consume or call. Later, check the map
              against the code to see what changed.
            </p>
            <div>
              <div className="mb-2 font-medium text-gray-900">From a folder on this computer</div>
              <FolderInput
                label={busy ? 'Reading…' : 'Choose a repository folder'}
                onPick={(f) => void generateFromFolder(f)}
              />
              <p className="mt-1 text-xs text-gray-500">
                Only file names, manifests and deployment config (package.json, go.mod,
                docker-compose, Kubernetes, .env.example…) are read, in your browser. Passwords in
                connection strings never reach the map.
              </p>
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="font-medium text-gray-900">From GitHub</span>
                {connections.length > 0 && (
                  <span
                    className="flex rounded-md border border-gray-200 text-xs"
                    role="group"
                    aria-label="How many repositories"
                  >
                    {(['One repository', 'Several'] as const).map((label, i) => (
                      <button
                        key={label}
                        type="button"
                        aria-pressed={several === (i === 1)}
                        className={`px-2 py-0.5 ${several === (i === 1) ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-50'} ${i === 0 ? 'rounded-l-md' : 'rounded-r-md'}`}
                        onClick={() => setSeveral(i === 1)}
                      >
                        {label}
                      </button>
                    ))}
                  </span>
                )}
              </div>
              {connections.length === 0 ? (
                <p className="text-xs text-gray-500">
                  Connect GitHub (header → GitHub) to map a repository there.
                </p>
              ) : several ? (
                <RepoSetPicker
                  connectionId={connections[0].id}
                  busy={busy}
                  progress={progress}
                  onMap={(picked, label) => void generateFromRepos(picked, label)}
                />
              ) : (
                <div className="flex gap-2">
                  <select
                    value={repoChoice}
                    onChange={(e) => setRepoChoice(e.target.value)}
                    aria-label="Repository"
                    className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-1.5"
                  >
                    <option value="">Choose a repository…</option>
                    {repos.map((r) => (
                      <option key={r.full_name} value={r.full_name}>
                        {r.full_name}
                      </option>
                    ))}
                  </select>
                  <input
                    value={ref}
                    onChange={(e) => setRef(e.target.value)}
                    placeholder="branch (default)"
                    aria-label="Branch"
                    className="w-32 rounded-md border border-gray-300 px-2 py-1.5"
                  />
                  <button
                    type="button"
                    disabled={!repoChoice || busy}
                    className="rounded-md bg-blue-600 px-3 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                    onClick={() => void generateFromGitHub()}
                  >
                    Map it
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="px-5 py-4 text-sm text-gray-700">
            <p className="mb-3" data-testid="repo-linked">
              Mapped from <span className="font-medium text-gray-900">{source.label}</span> ·{' '}
              {timeAgo(source.generatedAt)} · {source.model.components.length} components
            </p>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {source.kind === 'github' ? (
                <button
                  type="button"
                  disabled={busy}
                  className="rounded-md bg-blue-600 px-3 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                  onClick={() => void checkGitHub()}
                >
                  {busy ? (progress ?? 'Checking…') : 'Check against the code'}
                </button>
              ) : (
                <FolderInput
                  label={busy ? 'Checking…' : 'Check against the folder again'}
                  onPick={(f) => void checkFolder(f)}
                />
              )}
            </div>

            {source.kind === 'github' && source.owner && source.repo && (
              <PullRequestChecks
                repo={
                  source.repos?.length
                    ? `these ${source.repos.length} repositories`
                    : `${source.owner}/${source.repo}`
                }
                active={!!source.host}
              />
            )}
            {source.kind === 'github' && source.owner && source.repo && (
              <InvestigationPanel
                owner={source.owner}
                repo={source.repo}
                host={source.host ?? 'https://github.com'}
                repos={source.repos?.map((r) => `${r.owner}/${r.repo}`)}
              />
            )}

            {drift && drift.length > 0 && (
              <>
                <h3 className="mb-2 font-medium text-gray-900">
                  {drift.length} {drift.length === 1 ? 'change' : 'changes'} in the code since the
                  map was made
                </h3>
                <ul className="max-h-72 space-y-1 overflow-y-auto" data-testid="drift-list">
                  {drift.map((change, i) => {
                    const done = applied.has(i);
                    const subject = subjectOf(change);
                    const portal = portalForPath(subject.path, subject.repo);
                    return (
                      <li
                        key={i}
                        className="flex items-center gap-2 rounded-md bg-gray-50 px-3 py-2"
                        data-testid="drift-item"
                      >
                        <span className={`flex-1 ${done ? 'text-gray-400 line-through' : ''}`}>
                          {describeDrift(change)}
                        </span>
                        {portal && change.kind !== 'component-added' && (
                          <button
                            type="button"
                            className="text-xs text-gray-500 hover:text-gray-800"
                            onClick={() => focusElement(portal)}
                          >
                            Show
                          </button>
                        )}
                        {done ? (
                          <span className="text-xs text-green-700">Done ✓</span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            className="rounded bg-white px-2 py-0.5 text-xs font-medium text-blue-700 ring-1 ring-blue-200 hover:bg-blue-50"
                            onClick={() => void fix(change, i)}
                          >
                            {actionFor(change)}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    className="rounded-md border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50"
                    onClick={() =>
                      void run(async () => {
                        await markUpToDate();
                        toast('The map is now up to date with the code.', 'success');
                      })
                    }
                  >
                    Mark map as up to date
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
