import type { Diagram, MavisElement } from '@mavisdraw/types';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link2, Shapes, Unlink, Workflow } from 'lucide-react';
import { diagramLink, linkName, parseLink, webLink } from '@mavisdraw/math';
import { useDiagramStore } from '../../stores/diagramStore';
import { useElementsStore } from '../../stores/elementsStore';
import { loadEveryLevel, matchScore, pathTitle, shapeName } from '../../editor/findShape';
import { linkFromText, openLink, shownLink } from '../../editor/links';
import IconButton from '../ui/IconButton';

interface Choice {
  key: string;
  link: string;
  name: string;
  /** For a diagram or a shape: the one it's in */
  detail?: string;
  kind: 'web' | 'diagram' | 'shape';
}

const ICON = { web: Link2, diagram: Workflow, shape: Shapes };

/** Shapes offered at once: past this, a longer name finds it sooner than scrolling. */
const MAX_SHAPES = 20;

/**
 * Where a link (a shape's, or some words') goes: paste an address, or find a
 * diagram of this project, or a shape on one, by name. Enter takes the highlighted one; Escape leaves it as it was.
 */
export default function LinkPicker({
  link,
  on,
  onPick,
  onClose,
}: {
  link: string | undefined;
  /** The shape it's on, which it can't go to. */
  on: string | null;
  /** The link to keep, and what it's called; null to take it off. */
  onPick: (link: string | null, name: string) => void;
  onClose: () => void;
}) {
  const diagrams = useDiagramStore((s) => s.diagrams);
  const elements = useElementsStore((s) => s.elements);
  const activeDiagramId = useDiagramStore((s) => s.activeDiagramId);
  const current = webLink(link) ?? '';
  const [text, setText] = useState(current);
  const [active, setActive] = useState(0);
  const listId = useId();
  const settled = useRef(false);
  const typed = useRef(text);
  const inputRef = useRef<HTMLInputElement>(null);
  const latestPick = useRef(onPick);
  useEffect(() => {
    latestPick.current = onPick;
  });

  // Shapes are found on every level
  useEffect(loadEveryLevel, []);

  const shown = shownLink(link, diagrams, elements);
  const gone = parseLink(link)?.kind === 'diagram' && !shown;
  const edited = text.trim() !== current;

  const choices = useMemo((): Choice[] => {
    const query = edited ? text.trim().toLowerCase() : '';
    const found = Array.from(diagrams.values())
      .filter((d) => d.id !== activeDiagramId && d.title.toLowerCase().includes(query))
      .sort((a, b) => a.title.localeCompare(b.title))
      .map(
        (d): Choice => ({
          key: d.id,
          link: diagramLink(d.id),
          name: d.title,
          detail: d.parentDiagramId ? diagrams.get(d.parentDiagramId)?.title : undefined,
          kind: 'diagram',
        }),
      );
    if (query) found.push(...shapesNamed(query, elements, diagrams, on));
    const address = edited ? linkFromText(text, diagrams, window.location.origin) : null;
    if (!address) return found;
    const target = parseLink(address);
    const here = target?.kind === 'diagram' ? diagrams.get(target.id) : undefined;
    const web: Choice = {
      key: 'web',
      link: address,
      name: shownLink(address, diagrams, elements)?.name ?? linkName(address),
      detail: target?.kind === 'diagram' && target.shape ? here?.title : undefined,
      kind: here ? 'diagram' : 'web',
    };
    // “node.js” may be a diagram's name: only an address in full goes first
    return /^(https?:|mailto:)/i.test(text.trim()) ? [web, ...found] : [...found, web];
  }, [text, edited, diagrams, elements, on, activeDiagramId]);
  const index = Math.min(active, choices.length - 1);

  const pick = (choice: Choice) => {
    settled.current = true;
    onPick(choice.link, choice.name);
    onClose();
  };
  const remove = () => {
    settled.current = true;
    onPick(null, '');
    onClose();
  };

  // An address pasted before clicking away is kept: nobody pastes one to look at it
  useEffect(() => {
    settled.current = false;
    return () => {
      const left = typed.current.trim();
      if (settled.current || left === current || !/^https?:\/\//i.test(left)) return;
      const kept = linkFromText(left, useDiagramStore.getState().diagrams, window.location.origin);
      if (kept) latestPick.current(kept, linkName(left));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on leaving, with what it opened with
  }, []);

  // Not autoFocus: the toolbar it opens in may only now be placed, and until
  // then it's hidden, where nothing can take the focus
  useEffect(() => inputRef.current?.focus({ preventScroll: true }), []);

  const change = (value: string) => {
    typed.current = value;
    setText(value);
    setActive(0);
  };

  return (
    <div data-testid="link-picker">
      {link && (
        <div className="mb-2 flex items-center gap-1">
          {shown ? (
            <button
              type="button"
              className="ui-btn ui-btn-ghost ui-btn-sm min-w-0 flex-1 justify-start gap-1.5"
              onClick={() => {
                onClose();
                openLink(shown);
              }}
            >
              {shown.diagramId ? (
                <Workflow size={14} className="shrink-0" aria-hidden="true" />
              ) : (
                <Link2 size={14} className="shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">Open {shown.name}</span>
            </button>
          ) : (
            <p className="flex-1 px-1 text-xs text-ui-muted">
              {gone ? 'The diagram this went to is gone.' : 'This link can’t be opened.'}
            </p>
          )}
          <IconButton label="Remove link" icon={Unlink} tipSide="top" onClick={remove} />
        </div>
      )}
      <input
        type="text"
        role="combobox"
        aria-label="Link"
        aria-expanded={choices.length > 0}
        aria-controls={listId}
        aria-activedescendant={index >= 0 ? `${listId}-${index}` : undefined}
        autoComplete="off"
        spellCheck={false}
        ref={inputRef}
        className="ui-input h-8 px-2.5"
        placeholder="Paste an address or find a shape"
        value={text}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          // An input method is composing: its keys are its own
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            settled.current = true;
            onClose();
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (choices.length === 0) return;
            const step = e.key === 'ArrowDown' ? 1 : -1;
            setActive((index + step + choices.length) % choices.length);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (!text.trim() && link && current) remove();
            else if (!edited && active === 0) onClose();
            else if (choices[index]) pick(choices[index]);
          }
        }}
      />
      {choices.length > 0 ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Link to"
          className="mt-1.5 max-h-48 overflow-y-auto"
        >
          {choices.map((choice, i) => (
            <li
              key={choice.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === index}
              className={`ui-menu-item cursor-default ${i === index ? 'bg-ui-hover' : ''}`}
              onMouseMove={() => i !== index && setActive(i)}
              // The text keeps the keyboard
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(choice)}
            >
              <ChoiceIcon kind={choice.kind} />
              <span className="truncate">{choice.name}</span>
              {choice.detail && (
                <span className="ml-auto max-w-[40%] truncate text-xs text-ui-subtle">
                  {choice.detail}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        edited &&
        text.trim() && (
          <p className="mt-1.5 px-1 text-xs text-ui-muted">
            Not a web address, and nothing here has that name.
          </p>
        )
      )}
    </div>
  );
}

function ChoiceIcon({ kind }: { kind: Choice['kind'] }) {
  const Icon = ICON[kind];
  return <Icon size={14} className="shrink-0 text-ui-subtle" aria-hidden="true" />;
}

/** The map's shapes with this in their name, best matches first. (Nested systems: their diagram is.) */
function shapesNamed(
  query: string,
  elements: ReadonlyMap<string, MavisElement>,
  diagrams: ReadonlyMap<string, Diagram>,
  except: string | null,
): Choice[] {
  const found: { score: number; choice: Choice }[] = [];
  for (const el of elements.values()) {
    if (el.isDeleted || el.type === 'portal' || el.id === except || !diagrams.has(el.diagramId)) {
      continue;
    }
    const name = shapeName(el, elements);
    const score = name ? matchScore(name, query) : 0;
    if (!name || !score) continue;
    found.push({
      score,
      choice: {
        key: el.id,
        link: diagramLink(el.diagramId, el.id),
        name,
        detail: pathTitle(diagrams, el.diagramId),
        kind: 'shape',
      },
    });
  }
  return found
    .sort((a, b) => b.score - a.score || a.choice.name.localeCompare(b.choice.name))
    .slice(0, MAX_SHAPES)
    .map((f) => f.choice);
}
