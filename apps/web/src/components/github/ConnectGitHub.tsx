import { useEffect } from 'react';
import { GitBranch } from 'lucide-react';
import { useGitHubStore } from '../../stores/githubStore';

/**
 * Connects a GitHub account where a repository is asked for: one button per
 * GitHub this server knows (github.com, a company's own), or a plain word
 * when it knows none. GitHub asks for permission in a window of its own, and
 * whatever shows this goes on by itself once the account is there.
 */
export default function ConnectGitHub({
  without,
  className = '',
}: {
  /** What still works when the server has no GitHub, as a sentence. */
  without?: string;
  className?: string;
}) {
  const hosts = useGitHubStore((s) => s.hosts);
  const unknown = useGitHubStore((s) => s.unknown);
  const error = useGitHubStore((s) => s.error);
  const waiting = useGitHubStore((s) => s.waiting);
  const busy = useGitHubStore((s) => s.isLoading);

  useEffect(() => {
    // (Not what went wrong elsewhere, browsing a repository)
    useGitHubStore.getState().clearError();
    if (!useGitHubStore.getState().hosts) void useGitHubStore.getState().initialize();
  }, []);

  if (!hosts) {
    return unknown ? (
      <p className={`text-xs text-ui-subtle ${className}`}>
        Couldn’t check whether GitHub is connected.{' '}
        <button
          type="button"
          className="font-medium text-ui-accent hover:underline"
          onClick={() => void useGitHubStore.getState().initialize()}
        >
          Try again
        </button>
      </p>
    ) : null;
  }
  if (hosts.length === 0) {
    return (
      <p className={`text-xs text-ui-subtle ${className}`} data-testid="github-unavailable">
        GitHub isn’t set up on this MavisDraw server; whoever runs it can add it.
        {without ? ` ${without}` : ''}
      </p>
    );
  }
  return (
    <div className={`space-y-2 ${className}`} data-testid="connect-github">
      <div className="flex flex-wrap gap-2">
        {hosts.map((host) => (
          <button
            key={host.name}
            type="button"
            disabled={busy}
            className="ui-btn ui-btn-secondary"
            onClick={() => void useGitHubStore.getState().connect(host.enterpriseUrl ?? undefined)}
          >
            <GitBranch size={14} aria-hidden="true" />
            {hosts.length === 1 && !host.enterpriseUrl ? 'Connect GitHub' : `Connect ${host.name}`}
          </button>
        ))}
      </div>
      <p className="text-xs text-ui-subtle" aria-live="polite">
        {error ? (
          <span className="text-ui-danger" role="alert">
            {error}
          </span>
        ) : waiting ? (
          'Finish in the GitHub window that opened.'
        ) : null}
      </p>
    </div>
  );
}
