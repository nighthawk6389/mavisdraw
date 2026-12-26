import { useEffect, useState } from 'react';
import { TEMPLATES, type Template } from '../../templates/templates';
import { useThemeStore } from '../../stores/themeStore';
import { templatePreview } from './templatePreview';

export const BLANK = 'blank';

/** A picture of the template's top level (a placeholder while it's drawn). */
export function TemplatePicture({
  template,
  className = 'mb-2 h-24 w-full rounded border border-ui-border bg-ui-surface object-contain',
}: {
  template: Template;
  className?: string;
}) {
  const theme = useThemeStore((s) => s.theme);
  const [src, setSrc] = useState<{ key: string; url: string | null } | null>(null);
  const key = `${template.id}:${theme}`;
  useEffect(() => {
    let live = true;
    void templatePreview(template, theme).then((url) => {
      if (live) setSrc({ key, url });
    });
    return () => {
      live = false;
    };
  }, [template, theme, key]);
  const ready = src?.key === key ? src : null;
  if (ready && !ready.url) return null;
  return ready ? (
    <img src={ready.url!} alt="" data-testid="template-preview" className={className} />
  ) : (
    <div className="mb-2 h-24 w-full animate-pulse rounded bg-ui-hover" aria-hidden="true" />
  );
}

/**
 * Pick a starting point: a blank canvas or one of the templates. A radio
 * group, so it works with the keyboard and screen readers.
 */
export default function TemplateCards({
  value,
  onChange,
  includeBlank = true,
  name = 'template',
}: {
  value: string;
  onChange: (id: string) => void;
  includeBlank?: boolean;
  name?: string;
}) {
  const options = [
    ...(includeBlank
      ? [{ id: BLANK, name: 'Blank', description: 'An empty canvas.', tags: [] as string[] }]
      : []),
    ...TEMPLATES,
  ];
  return (
    <div
      role="radiogroup"
      aria-label="Start from"
      className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
    >
      {options.map((t) => {
        const selected = value === t.id;
        return (
          <label
            key={t.id}
            className={`flex cursor-pointer flex-col rounded-lg border p-3 text-left transition-colors ${
              selected
                ? 'border-ui-accent bg-ui-accent-soft ring-1 ring-ui-accent'
                : 'border-ui-border bg-ui-surface hover:border-ui-border-strong'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={t.id}
              checked={selected}
              onChange={() => onChange(t.id)}
              className="sr-only"
            />
            {'mermaid' in t && <TemplatePicture template={t} />}
            <span className="text-sm font-medium text-ui-fg">{t.name}</span>
            <span className="mt-1 line-clamp-3 text-xs text-ui-subtle">{t.description}</span>
            {t.tags.length > 0 && (
              <span className="mt-2 flex flex-wrap gap-1">
                {t.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded bg-ui-hover px-1.5 py-0.5 text-[10px] font-medium text-ui-muted"
                  >
                    {tag}
                  </span>
                ))}
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}
