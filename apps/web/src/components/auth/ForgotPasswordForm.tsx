import { useEffect, useState } from 'react';
import { apiForgotPassword } from '../../services/api';
import { serverSendsEmail } from '../../services/serverConfig';

/** Ask for a reset link by email (or, on a server without email, who to ask). */
export default function ForgotPasswordForm({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [mail, setMail] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void serverSendsEmail().then((m) => live && setMail(m));
    return () => {
      live = false;
    };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('sending');
    try {
      await apiForgotPassword(email);
      setState('sent');
    } catch {
      setState('failed');
    }
  };

  return (
    <div className="mx-auto w-full max-w-md">
      <div
        className="rounded-2xl border border-ui-border bg-ui-surface p-8 shadow-pop"
        data-testid="forgot-password"
      >
        <h2 className="mb-2 text-center text-2xl font-bold text-ui-fg">Reset your password</h2>
        {mail === false ? (
          <p className="mt-4 text-sm text-ui-fg">
            This server doesn’t send email. Ask whoever runs it for a reset link: they can make one
            for your address.
          </p>
        ) : state === 'sent' ? (
          <p role="status" className="mt-4 text-sm text-ui-fg">
            If there’s an account for <strong>{email}</strong>, we’ve emailed it a link to choose a
            new password. It works once, for an hour.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-4 space-y-4">
            <p className="text-sm text-ui-muted">
              We’ll email you a link to choose a new password.
            </p>
            <div>
              <label htmlFor="forgot-email" className="mb-1 block text-sm font-medium text-ui-fg">
                Email
              </label>
              <input
                id="forgot-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full rounded-md border border-ui-border-strong px-3 py-2 shadow-sm focus:border-ui-accent focus:outline-none focus:ring-2 focus:ring-ui-accent/30"
                placeholder="you@example.com"
              />
            </div>
            {state === 'failed' && (
              <p role="alert" className="text-sm text-ui-danger">
                Couldn’t send it. Try again in a moment.
              </p>
            )}
            <button
              type="submit"
              disabled={state === 'sending'}
              className="ui-btn ui-btn-primary w-full disabled:opacity-60"
            >
              {state === 'sending' ? 'Sending…' : 'Email me a reset link'}
            </button>
          </form>
        )}
        <p className="mt-4 text-center text-sm text-ui-muted">
          <button type="button" className="text-ui-accent hover:underline" onClick={onBack}>
            Back to sign in
          </button>
        </p>
      </div>
    </div>
  );
}
