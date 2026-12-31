import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useToastStore } from '../../stores/toastStore';
import { usePresentStore } from '../../stores/presentStore';
import { useCompact } from '../../hooks/useNarrow';

const KIND_ICON = {
  info: <Info size={16} className="shrink-0 text-ui-accent" aria-hidden="true" />,
  success: <CheckCircle2 size={16} className="shrink-0 text-ui-success" aria-hidden="true" />,
  error: <AlertCircle size={16} className="shrink-0 text-ui-danger" aria-hidden="true" />,
} as const;

/**
 * Bottom-center notifications; announced to screen readers. While presenting,
 * at the top: the bottom is the presentation's stop card. On a phone too: the
 * bottom is where its tools are (a panel covers those, and has its own at the
 * top: `ui-toasts-top`).
 */
export default function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);
  const presenting = usePresentStore((s) => s.presenting);
  const compact = useCompact();

  return (
    <div
      data-over-canvas
      className={`pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-3 ${
        presenting
          ? 'top-16'
          : compact
            ? // (Held sideways, to the right: a selection's toolbar fits beside it)
              'ui-toasts-top sm:items-end sm:pl-[376px]'
            : 'bottom-6'
      }`}
      role="status"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          data-testid="toast"
          className={`pointer-events-auto flex max-w-md animate-slide-up items-center gap-2.5 rounded-xl border bg-ui-surface py-2.5 pl-3.5 pr-2 text-[13px] text-ui-fg shadow-pop ${
            t.kind === 'error' ? 'border-ui-danger/25' : 'border-ui-border'
          }`}
        >
          {KIND_ICON[t.kind]}
          <span className="whitespace-pre-line">{t.message}</span>
          {t.action && (
            <button
              type="button"
              className="ui-btn ui-btn-ghost ui-btn-sm text-ui-accent hover:text-ui-accent-hover"
              onClick={() => {
                t.action!.run();
                dismiss(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
          <button
            type="button"
            aria-label="Dismiss"
            className="ui-icon-btn size-6 rounded-md"
            onClick={() => dismiss(t.id)}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
