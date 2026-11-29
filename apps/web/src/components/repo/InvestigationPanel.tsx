import { useEffect, useState } from 'react';
import { addTechnologiesToYaml, resourceLabel, type TechnologyRule } from '@mavisdraw/compat';
import { apiOpenRulesPullRequest, type InvestigationFinding } from '../../services/api';
import { useDiagramStore } from '../../stores/diagramStore';
import { usePermissionStore } from '../../stores/permissionStore';
import { toast } from '../../stores/toastStore';
import { useInvestigationStore } from '../../repo/investigationStore';
import { applyFinding, findingResource } from '../../repo/repoMap';

const VERB: Record<InvestigationFinding['relation'], string> = {
  calls: 'calls',
  'reads-writes': 'reads and writes',
  caches: 'caches in',
  publishes: 'publishes to',
  consumes: 'consumes',
  uses: 'uses',
};

/** "billing calls Ledger", "orders publishes to order-placed (Kafka topic)". */
export const describeFinding = (f: InvestigationFinding) =>
  `${f.fromName} ${VERB[f.relation]} ${f.target.component ? f.target.name : resourceLabel(findingResource(f))}`;

/**
 * AI reads the mapped repository's code (and, if allowed, the
 * organization's other repositories) for what the analyzer couldn't
 * explain. Each finding comes with its evidence, to add to the map or
 * dismiss; what identifies one can be taught to the repository as a rule.
 */
export default function InvestigationPanel({
  owner,
  repo,
  host,
  repos,
}: {
  owner: string;
  repo: string;
  /** GitHub's web origin, for links to the evidence. */
  host: string;
  /** A map of several repositories: which one to start from is a choice. */
  repos?: string[];
}) {
  const projectId = useDiagramStore((s) => s.diagrams.get(s.activeDiagramId)?.projectId ?? null);
  const role = usePermissionStore((s) => s.role);
  const canEdit = !!role && role !== 'viewer';
  const investigation = useInvestigationStore((s) => s.investigation);
  const running = useInvestigationStore((s) => s.running);
  const progress = useInvestigationStore((s) => s.progress);
  const error = useInvestigationStore((s) => s.error);
  const [crossRepo, setCrossRepo] = useState(true);
  const [startFrom, setStartFrom] = useState(repos?.[0] ?? `${owner}/${repo}`);
  // The repository the findings are about
  const investigated = investigation?.repository || startFrom;
  const [prUrl, setPrUrl] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    if (projectId)
      useInvestigationStore
        .getState()
        .load(projectId)
        .catch(() => undefined);
  }, [projectId]);

  const findings = investigation?.findings ?? [];
  const shown = findings.map((f, i) => ({ f, i })).filter(({ f }) => f && f.status !== 'dismissed');
  const dismissed = findings.filter((f) => f?.status === 'dismissed').length;
  const withRules = shown.filter(({ f }) => f.rule);
  const rules = (): TechnologyRule[] => {
    const byId = new Map<string, TechnologyRule>();
    for (const { f } of withRules) byId.set(f.rule!.id, f.rule!);
    return Array.from(byId.values());
  };

  const accept = async (f: InvestigationFinding, i: number) => {
    const problem = await applyFinding(f, repos?.length ? investigated : undefined);
    if (problem) {
      toast(problem, 'info');
      return;
    }
    await useInvestigationStore
      .getState()
      .setFindingStatus(i, 'accepted')
      .catch(() => toast('Added to the map, but couldn’t mark the finding as done.', 'error'));
  };

  const setStatus = (i: number, status: InvestigationFinding['status']) =>
    useInvestigationStore
      .getState()
      .setFindingStatus(i, status)
      .catch((err) => toast(err instanceof Error ? err.message : String(err), 'error'));

  const openPullRequest = async () => {
    if (!projectId || !investigation) return;
    setOpening(true);
    try {
      const { url } = await apiOpenRulesPullRequest(
        projectId,
        investigation.id,
        withRules.map(({ i }) => i),
      );
      setPrUrl(url);
      toast('Pull request opened with the rules.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setOpening(false);
    }
  };

  const copyRules = async () => {
    try {
      await navigator.clipboard.writeText(addTechnologiesToYaml(null, rules()));
      toast('Rules copied: add them to .mavisdraw/topology.yml in the repository.', 'success');
    } catch {
      toast('Couldn’t copy to the clipboard.', 'error');
    }
  };

  const evidenceUrl = (e: InvestigationFinding['evidence'][number]) =>
    `${host}/${e.repository}/blob/HEAD/${e.path.split('/').map(encodeURIComponent).join('/')}${e.line ? `#L${e.line}` : ''}`;

  return (
    <section
      className="mb-4 rounded-md border border-ui-border px-3 py-2"
      aria-label="Investigate with AI"
      data-testid="investigation"
    >
      <h3 className="mb-1 font-medium text-ui-fg">Investigate with AI</h3>
      <p className="mb-2 text-xs text-ui-muted">
        AI reads the code for what settings and known libraries don’t show: in-house libraries,
        other teams’ services, topics named in code. Every finding cites the code it came from, for
        you to add to the map or dismiss.
      </p>

      {canEdit && !running && (
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            onClick={() =>
              projectId &&
              void useInvestigationStore
                .getState()
                .start(projectId, crossRepo, repos?.length ? startFrom : undefined)
            }
          >
            {investigation ? 'Investigate again' : 'Investigate'}
          </button>
          {repos && repos.length > 1 && (
            <select
              value={startFrom}
              onChange={(e) => setStartFrom(e.target.value)}
              aria-label="Start from"
              className="ui-input h-7 w-auto pl-2 text-xs"
            >
              {repos.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          )}
          <label className="flex items-center gap-1.5 text-xs text-ui-fg">
            <input
              type="checkbox"
              checked={crossRepo}
              onChange={(e) => setCrossRepo(e.target.checked)}
            />
            Also look in {owner}’s other repositories
          </label>
          {crossRepo && (
            <p className="w-full text-xs text-ui-subtle">
              It reads them with your GitHub access. What it finds, with short quotes from the code,
              is visible to everyone who can open this map.
            </p>
          )}
        </div>
      )}

      {running && (
        <div className="mb-2" data-testid="investigation-progress">
          <div className="mb-1 flex items-center gap-2 text-xs text-ui-fg">
            <span
              className="inline-block h-2 w-2 animate-pulse rounded-full bg-ui-accent"
              aria-hidden="true"
            />
            <span className="flex-1">
              Investigating {owner}/{repo}…
            </span>
            <button
              type="button"
              className="ui-btn ui-btn-secondary ui-btn-sm"
              onClick={() => useInvestigationStore.getState().stop()}
            >
              Stop
            </button>
          </div>
          <ul className="space-y-0.5 text-xs text-ui-subtle" aria-live="polite">
            {progress.map((line, i) => (
              <li key={i} className="truncate">
                {line}
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && !running && (
        <p className="mb-2 text-xs text-ui-danger" role="alert" data-testid="investigation-error">
          {error}
        </p>
      )}

      {investigation && !running && investigation.status !== 'running' && (
        <p className="mb-2 text-xs text-ui-fg" data-testid="investigation-summary">
          {investigation.summary ??
            (investigation.status === 'stopped' ? 'Stopped before it finished.' : '')}
          {investigation.usage.reads !== undefined && (
            <span className="text-ui-subtle">
              {' '}
              ({investigation.usage.reads} files read, {investigation.usage.searches ?? 0} searches)
            </span>
          )}
        </p>
      )}

      {shown.length > 0 && (
        <ul className="max-h-80 space-y-2 overflow-y-auto" data-testid="finding-list">
          {shown.map(({ f, i }) => (
            <li key={i} className="rounded-md bg-ui-sunken px-3 py-2" data-testid="finding">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div
                    className={`font-medium ${f.status === 'accepted' ? 'text-ui-subtle' : 'text-ui-fg'}`}
                  >
                    {describeFinding(f)}
                    {f.target.repository && (
                      <a
                        className="ml-1 text-xs font-normal text-ui-accent hover:underline"
                        href={`${host}/${f.target.repository}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {f.target.repository}
                      </a>
                    )}
                  </div>
                  <p className="text-xs text-ui-muted">{f.summary}</p>
                  <ul className="mt-1 space-y-0.5 text-xs">
                    {f.evidence.map((e, j) => (
                      <li key={j} className="truncate">
                        <a
                          className="text-ui-accent hover:underline"
                          href={evidenceUrl(e)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {e.repository === investigated ? '' : `${e.repository}/`}
                          {e.path}
                          {e.line ? `:${e.line}` : ''}
                        </a>
                        {e.quote && <code className="ml-1 text-ui-subtle">{e.quote}</code>}
                      </li>
                    ))}
                  </ul>
                </div>
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] uppercase ${
                    f.confidence === 'high'
                      ? 'bg-ui-success/15 text-ui-success'
                      : f.confidence === 'medium'
                        ? 'bg-ui-warning/15 text-ui-warning'
                        : 'bg-ui-border text-ui-fg'
                  }`}
                  title="How sure the investigator is"
                >
                  {f.confidence}
                </span>
              </div>
              {canEdit && (
                <div className="mt-1.5 flex items-center justify-end gap-2">
                  {f.status === 'accepted' ? (
                    <span className="text-xs text-ui-success">On the map ✓</span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="text-xs text-ui-subtle hover:text-ui-fg"
                        onClick={() => void setStatus(i, 'dismissed')}
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        className="rounded bg-ui-surface px-2 py-0.5 text-xs font-medium text-ui-accent ring-1 ring-ui-accent/30 hover:bg-ui-accent-soft"
                        onClick={() => void accept(f, i)}
                      >
                        Add to map
                      </button>
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {dismissed > 0 && (
        <p className="mt-1 text-xs text-ui-subtle">
          {dismissed} dismissed{' '}
          <button
            type="button"
            className="underline hover:text-ui-muted"
            onClick={() =>
              findings.forEach((f, i) => f?.status === 'dismissed' && void setStatus(i, 'new'))
            }
          >
            show again
          </button>
        </p>
      )}

      {canEdit && !running && withRules.length > 0 && (
        <div className="mt-3 border-t pt-2" data-testid="investigation-rules">
          <p className="mb-1.5 text-xs text-ui-fg">
            Teach {owner}/{repo} to recognise{' '}
            {rules()
              .map((r) => r.name)
              .join(', ')}{' '}
            without an investigation: the rules go in <code>.mavisdraw/topology.yml</code>, where
            maps and pull request checks read them.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={opening}
              className="ui-btn ui-btn-secondary ui-btn-sm"
              onClick={() => void openPullRequest()}
            >
              {opening ? 'Opening…' : 'Open a pull request'}
            </button>
            <button
              type="button"
              className="ui-btn ui-btn-secondary ui-btn-sm"
              onClick={() => void copyRules()}
            >
              Copy the rules
            </button>
            {prUrl && (
              <a
                className="text-xs text-ui-accent hover:underline"
                href={prUrl}
                target="_blank"
                rel="noreferrer"
              >
                View the pull request
              </a>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
