import React, { useEffect, useState } from 'react';
import LoginForm from '../components/auth/LoginForm';
import SignupForm from '../components/auth/SignupForm';
import ForgotPasswordForm from '../components/auth/ForgotPasswordForm';
import SsoSignIn, { ssoErrorMessage } from '../components/auth/SsoSignIn';
import { getServerConfig } from '../services/serverConfig';
import AuthHero from '../components/auth/AuthHero';
import { Logo, LogoMark } from '../components/ui/Logo';
import type { InviteInfo, ServerConfig } from '../services/api';

/** ?sso_error=… from a sign-in with the provider that didn't go through (read once). */
function takeSsoError(): string | null {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('sso_error');
  if (code) {
    params.delete('sso_error');
    const rest = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : ''));
  }
  return code;
}

export default function LoginPage({
  sharedLink = false,
  invite = null,
}: {
  sharedLink?: boolean;
  /** Arrived through an email invitation (shown so people know where they're going). */
  invite?: InviteInfo | null;
}) {
  // An invitation usually means a new account
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>(invite ? 'signup' : 'login');
  const [server, setServer] = useState<ServerConfig | null>(null);
  const [ssoError] = useState(takeSsoError);
  useEffect(() => {
    let live = true;
    void getServerConfig().then((c) => live && setServer(c));
    return () => {
      live = false;
    };
  }, []);
  const sso = server?.sso ?? null;
  const passwords = server?.passwordLogin ?? true;
  const ssoProblem = ssoErrorMessage(ssoError, sso?.name ?? 'single sign-on');

  return (
    <div className="grid h-full overflow-y-auto bg-ui-bg lg:grid-cols-[minmax(0,1fr)_minmax(460px,40%)]">
      {/* What it is: a map, drawn with its own shapes */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#0b1020] p-10 text-white lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:radial-gradient(rgb(255_255_255/0.18)_1px,transparent_1px)] [background-size:22px_22px]"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -left-40 -top-40 size-[520px] rounded-full bg-[radial-gradient(closest-side,rgb(59_130_246/0.35),transparent)]"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-48 right-0 size-[560px] rounded-full bg-[radial-gradient(closest-side,rgb(139_92_246/0.28),transparent)]"
          aria-hidden="true"
        />
        <div className="relative flex items-center gap-2">
          <LogoMark size={28} />
          <span className="text-[17px] font-semibold tracking-tight">MavisDraw</span>
        </div>
        <div className="relative">
          <p className="max-w-lg text-[34px] font-semibold leading-[1.15] tracking-tight">
            Architecture maps that stay true to the code.
          </p>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-white/65">
            Nested diagrams of your systems: drawn from your repositories, kept in line with every
            pull request, and open to the AI tools your team already uses.
          </p>
          <div className="mt-10">
            <AuthHero />
          </div>
        </div>
        <p className="relative text-xs text-white/40">
          Topics, queues, caches and the services between them, at every level.
        </p>
      </aside>

      <main className="flex min-h-full flex-col items-center justify-center p-6 sm:p-10">
        <div className="mb-8 text-center lg:hidden">
          <h1 className="flex justify-center">
            <Logo size={30} />
          </h1>
          <p className="mt-2 text-sm text-ui-muted">
            Collaborative diagramming with nested drill-down support
          </p>
        </div>

        {invite && (
          <p
            role="status"
            data-testid="invite-banner"
            className="mb-4 w-full max-w-md animate-pop-in rounded-xl border border-ui-accent/25 bg-ui-accent-soft px-4 py-2.5 text-center text-sm text-ui-accent"
          >
            {invite.invitedBy ?? 'Someone'} invited you to the {invite.kind}{' '}
            <span className="font-semibold">{invite.targetName}</span>. Sign up or sign in with{' '}
            <span className="font-mono">{invite.email}</span> to join.
          </p>
        )}

        {sharedLink && (
          <p
            role="status"
            className="mb-4 w-full max-w-md animate-pop-in rounded-xl border border-ui-accent/25 bg-ui-accent-soft px-4 py-2.5 text-center text-sm text-ui-accent"
          >
            Someone shared a diagram with you. Sign in or create an account to open it.
          </p>
        )}

        {ssoProblem && (
          <p
            role="alert"
            data-testid="sso-error"
            className="mb-4 w-full max-w-md animate-pop-in rounded-xl border border-ui-danger/20 bg-ui-danger/5 px-4 py-2.5 text-center text-sm text-ui-danger"
          >
            {ssoProblem}
          </p>
        )}

        {sso && (
          <div className="mb-4 w-full max-w-md">
            <SsoSignIn name={sso.name} primary={!passwords} />
            {passwords && (
              <p className="mt-3 text-center text-xs uppercase tracking-wide text-ui-subtle">
                or with your email
              </p>
            )}
          </div>
        )}

        {!passwords ? null : mode === 'login' ? (
          <LoginForm
            onSwitchToSignup={() => setMode('signup')}
            onForgotPassword={() => setMode('forgot')}
          />
        ) : mode === 'forgot' ? (
          <ForgotPasswordForm onBack={() => setMode('login')} />
        ) : (
          <SignupForm onSwitchToLogin={() => setMode('login')} />
        )}
      </main>
    </div>
  );
}
