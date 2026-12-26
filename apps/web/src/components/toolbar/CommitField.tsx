import React, { useRef, useState } from 'react';

/**
 * A field that applies what's typed on Enter or when it's left, not on every
 * keystroke (Figma, Miro): checked first (`parse`), and anything that isn't
 * a value goes back to what it was. Enter and Escape give the keyboard back
 * to the canvas, so Delete or Ctrl+Z act on the drawing again.
 */
export default function CommitField({
  value,
  parse,
  onCommit,
  ...input
}: {
  value: string;
  parse: (raw: string) => string | null;
  onCommit: (value: string) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [draft, setDraft] = useState<string | null>(null);
  // What's typed, for the handlers in the same event (Enter, then blur)
  const typed = useRef<string | null>(null);
  const commit = () => {
    const raw = typed.current;
    typed.current = null;
    setDraft(null);
    if (raw === null) return;
    const parsed = parse(raw);
    if (parsed !== null && parsed !== value) onCommit(parsed);
  };
  return (
    <input
      type="text"
      {...input}
      value={draft ?? value}
      onChange={(e) => {
        typed.current = e.target.value;
        setDraft(e.target.value);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          typed.current = null;
          setDraft(null);
          e.currentTarget.blur();
        }
      }}
    />
  );
}
