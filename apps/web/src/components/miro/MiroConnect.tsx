import { useEffect, useRef, useState } from 'react';
import {
  apiConnectMiro,
  apiGetMiroAuthUrl,
  apiMiroCallback,
  type MiroConnection,
} from '../../services/miro';
import { openSignIn, type SignInWindow } from '../../utils/signInWindow';

const YOUR_APPS = 'https://miro.com/app/settings/user-profile/apps';

const said = (err: unknown) => (err instanceof Error ? err.message : 'Miro can’t be reached.');

/**
 * Connects a person's Miro: they sign in there where this server has an app
 * of its own, or paste the access token of an app they make.
 */
export default function MiroConnect({
  signIn,
  onConnected,
}: {
  signIn: boolean;
  onConnected: (connection: MiroConnection) => void;
}) {
  const [withToken, setWithToken] = useState(!signIn);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const windowRef = useRef<SignInWindow | null>(null);
  useEffect(() => () => windowRef.current?.stop(), []);

  const connect = async (ask: () => Promise<{ connection: MiroConnection }>) => {
    setBusy(true);
    setError(null);
    try {
      onConnected((await ask()).connection);
    } catch (err) {
      setError(said(err));
      setBusy(false);
    }
  };

  const openMiro = async () => {
    windowRef.current?.stop();
    setError(null);
    const opened = openSignIn(
      'miro',
      async () => (await apiGetMiroAuthUrl()).url,
      (answer) => {
        setWaiting(false);
        if (answer) void connect(() => apiMiroCallback(answer.code, answer.state));
        else setError('Miro wasn’t connected: permission wasn’t given.');
      },
    );
    windowRef.current = opened;
    if (!opened) {
      setError('Your browser blocked the Miro window. Allow pop-ups for this site and try again.');
      return;
    }
    try {
      await opened.opened;
      setWaiting(true);
    } catch (err) {
      setError(said(err));
    }
  };

  return (
    <div className="space-y-4 text-sm text-ui-fg">
      <p>
        Connect Miro once, then bring over any board you can open there. MavisDraw only reads your
        boards, and you can disconnect at any time.
      </p>
      {withToken ? (
        <TokenForm busy={busy} onToken={(token) => void connect(() => apiConnectMiro(token))} />
      ) : (
        <button
          type="button"
          className="ui-btn ui-btn-primary"
          disabled={busy}
          onClick={() => void openMiro()}
        >
          Sign in with Miro
        </button>
      )}
      {signIn && (
        <p>
          <button
            type="button"
            className="text-ui-accent hover:text-ui-accent-hover"
            onClick={() => {
              setWithToken(!withToken);
              setError(null);
            }}
          >
            {withToken ? 'Sign in with Miro instead' : 'Use an access token instead'}
          </button>
        </p>
      )}
      <p className="empty:hidden" aria-live="polite">
        {error ? (
          <span className="text-ui-danger" role="alert">
            {error}
          </span>
        ) : waiting ? (
          <span className="text-ui-subtle">Finish in the Miro window that opened.</span>
        ) : null}
      </p>
    </div>
  );
}

function TokenForm({ busy, onToken }: { busy: boolean; onToken: (token: string) => void }) {
  const [token, setToken] = useState('');
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (token.trim()) onToken(token.trim());
      }}
    >
      <ol className="list-decimal space-y-1.5 pl-5 marker:text-ui-subtle">
        <li>
          In Miro, open{' '}
          <a
            href={YOUR_APPS}
            target="_blank"
            rel="noreferrer"
            className="text-ui-accent underline hover:text-ui-accent-hover"
          >
            Your apps
          </a>{' '}
          and create a new app. Leave “Expire user authorization token” off, or the token stops
          working after an hour.
        </li>
        <li>
          Give the app the <code>boards:read</code> permission.
        </li>
        <li>Click “Install app and get OAuth token”, and choose the team your boards are in.</li>
        <li>Copy the access token it shows, and paste it here.</li>
      </ol>
      <div className="flex gap-2">
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          aria-label="Miro access token"
          placeholder="Access token"
          className="ui-input"
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
        <button
          type="submit"
          className="ui-btn ui-btn-primary h-9"
          disabled={busy || !token.trim()}
        >
          {busy ? 'Connecting…' : 'Connect'}
        </button>
      </div>
    </form>
  );
}
