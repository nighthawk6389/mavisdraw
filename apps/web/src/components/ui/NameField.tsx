import { useRef } from 'react';

/**
 * A name being changed where it's shown: all of it selected, Enter (or
 * clicking away) keeps it, Escape doesn't. `onDone` gets the new name, or
 * null when it stays as it was.
 */
export default function NameField({
  name,
  label,
  onDone,
  className = '',
}: {
  name: string;
  /** Its accessible name: "Name of the project" */
  label: string;
  onDone: (name: string | null) => void;
  className?: string;
}) {
  const done = useRef(false);
  const finish = (typed: string | null) => {
    if (done.current) return;
    done.current = true;
    const next = typed?.trim();
    onDone(next && next !== name ? next : null);
  };
  return (
    <input
      autoFocus
      aria-label={label}
      defaultValue={name}
      maxLength={255}
      spellCheck={false}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={(e) => finish(e.currentTarget.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        // (Enter also ends a word being composed, in Japanese or Chinese)
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) finish(e.currentTarget.value);
        else if (e.key === 'Escape') finish(null);
      }}
      className={`min-w-0 rounded border border-ui-accent/50 bg-ui-surface px-1 text-ui-fg outline-none ${className}`}
    />
  );
}
