import { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import { Logo } from '../components/ui/Logo';
import Toaster from '../components/ui/Toaster';
import { navigate } from '../routing';
import { ApiError, apiGetSharedMap } from '../services/api';
import { useThemeStore } from '../stores/themeStore';
import LoginPage from './login';

type Shared =
  | { state: 'loading' }
  | { state: 'open'; name: string }
  /** It lets people edit, which takes an account */
  | { state: 'sign-in' }
  | { state: 'closed'; why: string }
  | { state: 'failed' };

/**
 * A share link opened without an account: the map, to look around in. The
 * viewer inside is the one embeds use, so there's no editor here to misuse,
 * and it checks the link itself with every request.
 */
export default function SharedMapPage({ token }: { token: string }) {
  const [shared, setShared] = useState<Shared>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const theme = useThemeStore((s) => s.theme);
  // As whoever sent the link chose to show it
  const board = new URLSearchParams(window.location.search).get('look') === 'board';
  const look = board ? '&look=board' : '';
  const signIn = () => navigate(`/share/${encodeURIComponent(token)}/sign-in`);

  useEffect(() => {
    let cancelled = false;
    apiGetSharedMap(token)
      .then(({ project }) => !cancelled && setShared({ state: 'open', name: project.name }))
      .catch((err: unknown) => {
        if (cancelled) return;
        const status = err instanceof ApiError ? err.statusCode : 0;
        if (status === 403) setShared({ state: 'sign-in' });
        else if (status === 404 || status === 410) {
          setShared({ state: 'closed', why: (err as ApiError).message });
        } else setShared({ state: 'failed' });
      });
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  const name = shared.state === 'open' ? shared.name : null;
  useEffect(() => {
    if (!name) return;
    const before = document.title;
    document.title = `${name} · MavisDraw`;
    return () => {
      document.title = before;
    };
  }, [name]);

  if (shared.state === 'sign-in') return <LoginPage sharedLink invite={null} />;

  if (shared.state !== 'open') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-ui-sunken p-6 text-center">
        <Logo size={30} />
        {shared.state === 'loading' ? (
          <p className="text-sm text-ui-muted">Opening…</p>
        ) : (
          <>
            <p role="alert" className="max-w-sm text-sm text-ui-muted">
              {shared.state === 'closed' ? shared.why : 'Couldn’t open this link.'}
            </p>
            {shared.state === 'closed' ? (
              <button
                type="button"
                className="ui-btn ui-btn-secondary"
                onClick={() => navigate('/')}
              >
                Go to MavisDraw
              </button>
            ) : (
              <button
                type="button"
                className="ui-btn ui-btn-primary"
                onClick={() => {
                  setShared({ state: 'loading' });
                  setAttempt((n) => n + 1);
                }}
              >
                Try again
              </button>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col bg-ui-surface" data-testid="shared-map">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-ui-border px-4">
        <Logo size={24} />
        <span className="ml-auto flex items-center gap-1.5 rounded-full bg-ui-sunken px-2.5 py-1 text-xs text-ui-muted">
          <Eye size={14} aria-hidden="true" />
          View only
        </span>
        <button type="button" className="ui-btn ui-btn-primary" onClick={signIn}>
          Sign in
        </button>
      </header>
      <iframe
        title={`${shared.name}, view only`}
        src={`/embed.html?share=${encodeURIComponent(token)}&theme=${theme}${look}`}
        className="min-h-0 w-full flex-1 border-0"
      />
      <Toaster />
    </div>
  );
}
