import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { apiResendVerification } from '../../services/api';
import { serverSendsEmail } from '../../services/serverConfig';
import { useAuthStore } from '../../stores/authStore';

/** A quiet note under the projects: something to do sometime, not a warning. */
const CARD =
  'mt-10 flex max-w-3xl gap-3 rounded-xl border border-ui-border bg-ui-surface px-4 py-3 text-sm text-ui-muted';

/**
 * Until the account confirms its email, invitations to that address wait —
 * say so, and offer to send the link again. A server that sends no email
 * (some self-hosted ones) can't: opening an invite link confirms it instead.
 */
export default function ConfirmEmailBanner() {
  const user = useAuthStore((s) => s.user);
  const [resent, setResent] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const unconfirmed = !!user && user.emailVerified === false;
  const [mail, setMail] = useState<boolean | null>(null);
  useEffect(() => {
    if (!unconfirmed) return;
    let live = true;
    void serverSendsEmail().then((m) => live && setMail(m));
    return () => {
      live = false;
    };
  }, [unconfirmed]);
  if (!user || !unconfirmed || mail === null) return null;

  if (!mail) {
    return (
      <div className={CARD} role="status" data-testid="confirm-email-banner">
        <Mail size={16} className="mt-0.5 shrink-0 text-ui-subtle" aria-hidden="true" />
        <div>
          Your email isn’t confirmed, and this server doesn’t send email: when someone shares a
          project or workspace with <strong>{user.email}</strong>, ask them for the invite link.
          Opening it confirms your address and adds you.
        </div>
      </div>
    );
  }

  const resend = () => {
    setResent('sending');
    apiResendVerification()
      .then(({ sent, verified }) => {
        if (verified) useAuthStore.setState({ user: { ...user, emailVerified: true } });
        else setResent(sent ? 'sent' : 'failed');
      })
      .catch(() => setResent('failed'));
  };

  return (
    <div className={CARD} role="status" data-testid="confirm-email-banner">
      <Mail size={16} className="mt-0.5 shrink-0 text-ui-subtle" aria-hidden="true" />
      <div>
        We sent a link to <strong className="font-medium text-ui-fg">{user.email}</strong> to
        confirm it’s yours. Projects shared with you appear here once you open it. Accounts left
        unconfirmed and empty are removed after 30 days.{' '}
        {resent === 'sent' ? (
          <span className="font-medium text-ui-fg">Sent. Check your inbox.</span>
        ) : (
          <button
            type="button"
            onClick={resend}
            disabled={resent === 'sending'}
            className="font-medium text-ui-accent underline-offset-2 hover:underline disabled:opacity-60"
          >
            {resent === 'failed' ? 'Couldn’t send. Try again' : 'Send it again'}
          </button>
        )}
      </div>
    </div>
  );
}
