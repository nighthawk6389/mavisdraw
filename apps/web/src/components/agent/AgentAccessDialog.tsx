import { useEffect, useState, type FormEvent, useRef } from 'react';
import {
  MCP_URL,
  apiCreateToken,
  apiListProjects,
  apiListTokens,
  apiRevokeToken,
  type AccessTokenSummary,
  type TokenScope,
} from '../../services/api';
import { useUIStore } from '../../stores/uiStore';
import { toast } from '../../stores/toastStore';
import { mcpSetup, pluginInstall, timeAgo } from './mcpSetup';
import {
  TokenScopeFields,
  describeScope,
  scopeIsComplete,
  type ScopeProject,
} from './TokenScopeFields';
import { useModalDialog } from '../ui/useModalDialog';
import { CloseButton } from '../ui/Panel';

async function copy(text: string, what: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${what} copied`, 'success');
  } catch {
    toast(`Couldn't copy: select the text and copy it instead`, 'error');
  }
}

function Snippet({ label, text, testId }: { label: string; text: string; testId: string }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs font-medium text-ui-muted">{label}</span>
        <button
          type="button"
          onClick={() => void copy(text, label)}
          className="text-xs text-ui-accent hover:text-ui-accent-hover"
        >
          Copy
        </button>
      </div>
      <pre
        data-testid={testId}
        className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-md bg-ui-code px-3 py-2 font-mono text-[11px] leading-relaxed text-ui-code-fg"
      >
        {text}
      </pre>
    </div>
  );
}

/**
 * "Connect a coding agent": the setup to paste for MCP clients (Claude Code,
 * Cursor…), which then sign in through the browser; or an access token,
 * read-only or limited to some maps if wanted. Connected agents and tokens
 * are listed to revoke.
 */
const close = () => useUIStore.getState().setShowAgentAccess(false);

const signInSetup = mcpSetup(MCP_URL);

export default function AgentAccessDialog() {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog(dialogRef, close);
  const [tokens, setTokens] = useState<AccessTokenSummary[] | null>(null);
  const [name, setName] = useState('');
  const [created, setCreated] = useState<{ token: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState<TokenScope>({ access: 'propose', projectIds: null });
  const [projects, setProjects] = useState<ScopeProject[] | null>(null);
  const choosingMaps = scope.projectIds !== null;

  // The maps to choose from, once someone wants to choose
  useEffect(() => {
    if (!choosingMaps || projects) return;
    let cancelled = false;
    apiListProjects()
      .then(({ projects: list }) => {
        if (!cancelled) setProjects(list.map((p) => ({ id: p.id, name: p.name })));
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [choosingMaps, projects]);

  useEffect(() => {
    let cancelled = false;
    apiListTokens()
      .then(({ tokens }) => {
        if (!cancelled) setTokens(tokens);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const tokenName = name.trim();
    if (!tokenName || busy || !scopeIsComplete(scope)) return;
    setBusy(true);
    setError(null);
    try {
      const { token, summary } = await apiCreateToken(tokenName, scope);
      setCreated({ token, name: summary.name });
      setTokens((list) => [summary, ...(list ?? [])]);
      setName('');
      setScope({ access: 'propose', projectIds: null });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (token: AccessTokenSummary) => {
    try {
      await apiRevokeToken(token.id);
      setTokens((list) => (list ?? []).filter((t) => t.id !== token.id));
      toast(`"${token.name}" can no longer connect`, 'success');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const setup = created ? mcpSetup(MCP_URL, created.token) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[rgb(10_12_18/0.36)] backdrop-blur-[3px] animate-fade-in p-4"
      onClick={close}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Connect a coding agent"
        className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl border border-ui-border bg-ui-surface shadow-dialog animate-dialog-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h2 className="font-semibold text-ui-fg">Connect a coding agent</h2>
          <CloseButton onClick={close} />
        </div>

        <div className="space-y-4 overflow-y-auto px-5 py-4 text-sm">
          <p className="text-ui-muted">
            Coding agents like Claude Code and Cursor can read your architecture maps over{' '}
            <abbr title="Model Context Protocol">MCP</abbr>: which component owns the file they're
            changing, what it talks to, and the big picture. When their change alters the
            architecture, they propose a map update for you to review here.
          </p>

          <section className="space-y-2" aria-labelledby="agent-sign-in-heading">
            <h3
              id="agent-sign-in-heading"
              className="text-xs font-semibold uppercase tracking-wide text-ui-subtle"
            >
              Sign in from your agent
            </h3>
            <p className="text-ui-muted">
              Add MavisDraw to your agent. The first time it connects it opens your browser, and you
              choose what it may do and on which maps.
            </p>
            <Snippet
              label="Claude Code"
              text={signInSetup.claudeCode}
              testId="sign-in-claude-code"
            />
            <Snippet
              label="Cursor, VS Code and others (MCP JSON)"
              text={signInSetup.json}
              testId="sign-in-json"
            />
          </section>

          <section className="space-y-2" aria-labelledby="agent-check-heading">
            <h3
              id="agent-check-heading"
              className="text-xs font-semibold uppercase tracking-wide text-ui-subtle"
            >
              Check your code against the map
            </h3>
            <p className="text-ui-muted">
              With the MavisDraw plugin, Claude Code checks the repository you're working in against
              its map: what changed in its services, databases and topics, what the map doesn't show
              yet, and the update it needs, proposed for you to review here. Add it once, then ask
              Claude to “check the architecture map”.
            </p>
            <Snippet label="Claude Code plugin" text={pluginInstall()} testId="plugin-install" />
          </section>

          <h3 className="text-xs font-semibold uppercase tracking-wide text-ui-subtle">
            Or use an access token
          </h3>

          {setup && created ? (
            <div className="space-y-3 rounded-lg border border-ui-success/25 bg-ui-success/10 p-3">
              <p className="font-medium text-ui-fg">
                Token “{created.name}” created. Copy it now: it won't be shown again.
              </p>
              <Snippet label="Token" text={created.token} testId="new-token" />
              <Snippet label="Claude Code" text={setup.claudeCode} testId="setup-claude-code" />
              <Snippet
                label="Cursor, VS Code and others (MCP JSON)"
                text={setup.json}
                testId="setup-json"
              />
              <button
                type="button"
                onClick={() => setCreated(null)}
                className="text-xs text-ui-muted hover:text-ui-fg"
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={create} className="space-y-3">
              <p className="text-ui-muted">
                For agents that can't sign in through a browser (CI jobs, older clients).
              </p>
              <div className="flex gap-2">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Name it, e.g. “Claude Code on my laptop”"
                  aria-label="Token name"
                  maxLength={100}
                  className="flex-1 rounded-md border border-ui-border-strong px-3 py-1.5 text-sm focus:border-ui-accent focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!name.trim() || busy || !scopeIsComplete(scope)}
                  className="ui-btn ui-btn-primary"
                >
                  Create token
                </button>
              </div>
              {name.trim() && (
                <TokenScopeFields
                  idPrefix="token"
                  value={scope}
                  onChange={setScope}
                  projects={projects}
                />
              )}
            </form>
          )}

          {error && (
            <p role="alert" className="text-sm text-ui-danger">
              {error}
            </p>
          )}

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ui-subtle">
              Connected agents and tokens
            </h3>
            {tokens === null ? (
              <p className="text-ui-subtle">Loading…</p>
            ) : tokens.length === 0 ? (
              <p className="text-ui-subtle">None yet.</p>
            ) : (
              <ul className="divide-y rounded-md border" aria-label="Access tokens">
                {tokens.map((t) => {
                  const limits = describeScope(t.access, t.projects);
                  return (
                    <li key={t.id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-medium text-ui-fg">{t.name}</span>
                          {t.kind === 'oauth' && (
                            <span className="shrink-0 rounded bg-ui-accent-soft px-1.5 text-[10px] font-medium text-ui-accent">
                              signed in
                            </span>
                          )}
                        </div>
                        {limits && (
                          <div className="text-xs text-ui-warning" data-testid="token-limits">
                            {limits}
                          </div>
                        )}
                        <div className="text-xs text-ui-subtle">
                          {t.kind === 'personal' && (
                            <>
                              <code>{t.prefix}…</code> ·{' '}
                            </>
                          )}
                          {t.kind === 'oauth' ? 'connected' : 'created'} {timeAgo(t.createdAt)} ·{' '}
                          {t.lastUsedAt ? `last used ${timeAgo(t.lastUsedAt)}` : 'never used'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void revoke(t)}
                        aria-label={`${t.kind === 'oauth' ? 'Disconnect' : 'Revoke'} ${t.name}`}
                        className="shrink-0 text-xs text-ui-danger hover:text-ui-danger"
                      >
                        {t.kind === 'oauth' ? 'Disconnect' : 'Revoke'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <p className="text-xs text-ui-subtle">
            An agent acts as you, within the limits you chose: it sees the maps you can see, and can
            propose (never make) changes where you can edit. Endpoint:{' '}
            <code className="break-all">{MCP_URL}</code>
          </p>
        </div>
      </div>
    </div>
  );
}
