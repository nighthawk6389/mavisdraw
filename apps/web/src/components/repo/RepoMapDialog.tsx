import React, { useEffect, useRef, useState } from 'react';
import {
  describeDrift,
  describeUnread,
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
  type GenerateResult,
} from '../../repo/repoMap';
import { useGitHubStore } from '../../stores/githubStore';
import { toast } from '../../stores/toastStore';
import PullRequestChecks from './PullRequestChecks';
import InvestigationPanel from './InvestigationPanel';
import RepoPicker from './RepoPicker';
import RepoSetPicker from './RepoSetPicker';
import ConnectGitHub from '../github/ConnectGitHub';
import type { RepoRef } from '../../services/api';
import { useModalDialog } from '../ui/useModalDialog';
import { CloseButton } from '../ui/Panel';
import Select from '../ui/Select';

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

/** Nothing changed, as far as the code could be read. */
function sayItMatches() {
  const { latest } = useRepoStore.getState();
  toast(
    latest?.unread?.length
      ? 'The map matches the code that could be read.'
      : 'The map matches the code.',
    'success',
  );
}

/** A folder picker (webkitdirectory isn't in React's input typings). */
function FolderInput({ onPick, label }: { onPick: (files: FileList) => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.setAttribute('webkitdirectory', '');
    ref.current?.setAttribute('directory', '');
  }, []);
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-ui-accent px-3 py-2 text-sm font-medium text-white hover:bg-ui-accent-hover">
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

/** What a new map has in it, short enough not to cover it. */
function mapped(name: string, r: GenerateResult, note = ''): string {
  const some = (count: number, one: string, many: string) =>
    count > 0 ? [`${count} ${count === 1 ? one : many}`] : [];
  const parts = [
    ...some(r.components, 'component', 'components'),
    ...some(r.resources, 'data store or service', 'data stores and services'),
    ...some(r.diagrams, 'level inside', 'levels inside'),
  ];
  return `Mapped ${name}: ${parts.join(', ')}${note}`;
}

/** Generate a map from a repository, and keep it in line with the code. */
export default function RepoMapDialog() {
  const open = useRepoStore((s) => s.dialogOpen);
  const setOpen = useRepoStore((s) => s.setDialogOpen);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog(dialogRef, () => setOpen(false), open);
  const source = useRepoStore((s) => s.source);
  const drift = useRepoStore((s) => s.drift);
  const latest = useRepoStore((s) => s.latest);
  const unreadNote = drift && latest ? describeUnread(latest) : null;
  const applied = useRepoStore((s) => s.applied);
  const [busy, setBusy] = useState(false);
  const connections = useGitHubStore((s) => s.connections);
  const [account, setAccount] = useState('');
  const connection = connections.find((c) => c.id === account) ?? connections[0];
  const [repoChoice, setRepoChoice] = useState('');
  const [ref, setRef] = useState('');
  const [several, setSeveral] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const reading = (done: number, total: number) => setProgress(`Reading ${done} of ${total}…`);

  // GitHub, if connected: offer its repositories
  useEffect(() => {
    if (open) void useGitHubStore.getState().initialize();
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
      toast(mapped(snapshot.name, r), 'success');
      warnAboutRules(snapshot);
      setOpen(false);
    });

  const generateFromGitHub = () =>
    run(async () => {
      if (!repoChoice || !connection) return;
      const [owner, name] = repoChoice.split('/');
      const {
        snapshot,
        ref: resolved,
        truncated,
      } = await snapshotFromGitHub(connection.id, owner, name, ref.trim() || undefined);
      const r = await generateMapFromRepo(snapshot, {
        kind: 'github',
        label: `${repoChoice}@${resolved}`,
        owner,
        repo: name,
        ref: resolved,
        connectionId: connection.id,
      });
      toast(mapped(repoChoice, r, truncated ? ' (large repo: partly analysed)' : ''), 'success');
      warnAboutRules(snapshot);
      setOpen(false);
    });

  const generateFromRepos = (picked: RepoRef[], label: string) =>
    run(async () => {
      if (!connection) return;
      try {
        const r = await generateMapFromRepos(connection.id, picked, label, reading);
        toast(
          mapped(label, r, r.truncated ? ` (${r.truncated} large: partly analysed)` : ''),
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
      if (changes.length === 0) sayItMatches();
      warnAboutRules(snapshot);
    });

  const checkGitHub = () =>
    run(async () => {
      // A map of several repositories: all of them, read again
      if (source?.repos?.length) {
        try {
          const changes = await checkRepoSetDrift(reading);
          if (changes.length === 0) sayItMatches();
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
      if (changes.length === 0) sayItMatches();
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[rgb(10_12_18/0.36)] backdrop-blur-[3px] animate-fade-in p-4"
      onClick={() => setOpen(false)}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Map ⇄ code"
        data-testid="repo-dialog"
        className="w-full max-w-xl rounded-2xl border border-ui-border bg-ui-surface shadow-dialog animate-dialog-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h2 className="font-semibold text-ui-fg">Map ⇄ code</h2>
          <CloseButton onClick={() => setOpen(false)} />
        </div>

        {!source ? (
          <div className="space-y-5 px-5 py-4 text-sm text-ui-fg">
            <p>
              Turn a repository into a nested architecture map: one level per app and package
              (linked to its code), their main folders inside, and the databases, caches, topics,
              queues and services they read, publish to, consume or call. Later, check the map
              against the code to see what changed.
            </p>
            <div>
              <div className="mb-2 font-medium text-ui-fg">From a folder on this computer</div>
              <FolderInput
                label={busy ? 'Reading…' : 'Choose a repository folder'}
                onPick={(f) => void generateFromFolder(f)}
              />
              <p className="mt-1 text-xs text-ui-subtle">
                Only file names, manifests and deployment config (package.json, go.mod,
                docker-compose, Kubernetes, Helm, Terraform, .env.example…) are read, in your
                browser, and the code of services that use a message broker, for the names of their
                topics. No code is uploaded, and passwords in connection strings never reach the
                map.
              </p>
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="font-medium text-ui-fg">From GitHub</span>
                {connections.length > 0 && (
                  <span
                    className="flex rounded-md border border-ui-border text-xs"
                    role="group"
                    aria-label="How many repositories"
                  >
                    {(['One repository', 'Several'] as const).map((label, i) => (
                      <button
                        key={label}
                        type="button"
                        aria-pressed={several === (i === 1)}
                        className={`px-2 py-0.5 ${several === (i === 1) ? 'bg-ui-fg text-ui-bg' : 'text-ui-muted hover:bg-ui-hover'} ${i === 0 ? 'rounded-l-md' : 'rounded-r-md'}`}
                        onClick={() => setSeveral(i === 1)}
                      >
                        {label}
                      </button>
                    ))}
                  </span>
                )}
              </div>
              {connections.length > 1 && (
                <Select
                  label="GitHub account"
                  className="mb-2 w-full"
                  value={connection.id}
                  options={connections.map((c) => ({
                    value: c.id,
                    label: c.githubUsername,
                    hint: c.enterpriseUrl ? new URL(c.enterpriseUrl).host : 'github.com',
                  }))}
                  onChange={(id) => {
                    setAccount(id);
                    setRepoChoice('');
                  }}
                />
              )}
              {!connection ? (
                <>
                  <p className="mb-2 text-xs text-ui-subtle">
                    Pick from your repositories, or name any public one.
                  </p>
                  <ConnectGitHub without="A folder on this computer works without it." />
                </>
              ) : several ? (
                <RepoSetPicker
                  key={connection.id}
                  connectionId={connection.id}
                  busy={busy}
                  progress={progress}
                  onMap={(picked, label) => void generateFromRepos(picked, label)}
                />
              ) : (
                <div className="space-y-2">
                  <RepoPicker
                    key={connection.id}
                    connectionId={connection.id}
                    value={repoChoice}
                    onChange={setRepoChoice}
                  />
                  <div className="flex items-center justify-end gap-2">
                    <input
                      value={ref}
                      onChange={(e) => setRef(e.target.value)}
                      placeholder="Branch (its default)"
                      aria-label="Branch"
                      className="w-44 rounded-md border border-ui-border-strong bg-ui-surface px-2 py-1.5"
                    />
                    <button
                      type="button"
                      disabled={!repoChoice || busy}
                      className="ui-btn ui-btn-primary"
                      onClick={() => void generateFromGitHub()}
                    >
                      {busy ? 'Reading…' : 'Map it'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="px-5 py-4 text-sm text-ui-fg">
            <p className="mb-3" data-testid="repo-linked">
              Mapped from <span className="font-medium text-ui-fg">{source.label}</span> ·{' '}
              {timeAgo(source.generatedAt)} · {source.model.components.length} components
            </p>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {source.kind === 'github' ? (
                <button
                  type="button"
                  disabled={busy}
                  className="ui-btn ui-btn-primary"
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

            {unreadNote && (
              <p className="mb-3 text-xs text-ui-muted" data-testid="repo-unread">
                {unreadNote}
              </p>
            )}
            {drift && drift.length > 0 && (
              <>
                <h3 className="mb-2 font-medium text-ui-fg">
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
                        className="flex items-center gap-2 rounded-md bg-ui-sunken px-3 py-2"
                        data-testid="drift-item"
                      >
                        <span className={`flex-1 ${done ? 'text-ui-subtle line-through' : ''}`}>
                          {describeDrift(change)}
                        </span>
                        {portal && change.kind !== 'component-added' && (
                          <button
                            type="button"
                            className="text-xs text-ui-subtle hover:text-ui-fg"
                            onClick={() => focusElement(portal)}
                          >
                            Show
                          </button>
                        )}
                        {done ? (
                          <span className="text-xs text-ui-success">Done ✓</span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            className="rounded bg-ui-surface px-2 py-0.5 text-xs font-medium text-ui-accent ring-1 ring-ui-accent/30 hover:bg-ui-accent-soft"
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
                    className="ui-btn ui-btn-secondary"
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
