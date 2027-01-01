/**
 * Signing in to another service in a window of its own. That service sends
 * the window back to a page of ours (public/oauth/<service>/callback.html),
 * which hands what it was given to this one.
 */

export interface SignInAnswer {
  code: string;
  state: string;
}

export interface SignInWindow {
  /** When it's on its way to the service; fails (closed again) if the address can't be had. */
  opened: Promise<void>;
  /** Stop waiting for it. */
  stop: () => void;
}

/**
 * Open it, from a click. Null when the browser blocks it. `onAnswer` is
 * called once, with null when they didn't give permission.
 */
export function openSignIn(
  service: string,
  address: () => Promise<string>,
  onAnswer: (answer: SignInAnswer | null) => void,
): SignInWindow | null {
  // Opened at once, still empty: a window opened only after the server has
  // answered isn't the click's any more, and browsers block it
  const width = 600;
  const height = 700;
  const left = window.screenX + (window.outerWidth - width) / 2;
  const top = window.screenY + (window.outerHeight - height) / 2;
  const popup = window.open(
    '',
    `${service}-oauth`,
    `width=${width},height=${height},left=${left},top=${top}`,
  );
  if (!popup) return null;

  const onMessage = (event: MessageEvent) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type !== `${service}-oauth-callback`) return;
    stop();
    const { code, state } = event.data as Partial<SignInAnswer>;
    onAnswer(code && state ? { code, state } : null);
  };
  let stopped = false;
  const stop = () => {
    stopped = true;
    window.removeEventListener('message', onMessage);
  };
  const opened = address().then(
    (url) => {
      if (!stopped) window.addEventListener('message', onMessage);
      popup.location.href = url;
    },
    (err) => {
      popup.close();
      throw err;
    },
  );
  return { opened, stop };
}
