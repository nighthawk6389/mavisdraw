import type { ProposedChange, ProposedConnection, ProposedContents } from '@mavisdraw/types';
import { stencilById } from '@mavisdraw/export/library';

function changeIcon(change: ProposedChange): string {
  switch (change.action) {
    case 'add':
      return '+';
    case 'modify':
      return '~';
    case 'delete':
      return '-';
  }
}

/** What a shape is called where people read it (the style panel's words). */
const SHAPE_WORDS: Record<string, string> = {
  rectangle: 'a box',
  ellipse: 'an ellipse',
  diamond: 'a diamond',
  triangle: 'a triangle',
  cylinder: 'a datastore',
  queue: 'a queue',
};

/** What a change draws something as ("a topic"), if it does. */
function drawnAsWords(change: Extract<ProposedChange, { action: 'modify' }>): string | null {
  if (change.elementType === 'portal') return 'a nested system';
  const pattern = stencilById(change.properties?.stencil);
  if (pattern) {
    const name = pattern.name.replace(/ \(.*\)$/, '').toLowerCase();
    return `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`;
  }
  if (change.elementType) return SHAPE_WORDS[change.elementType] ?? null;
  return change.properties?.stencil === null ? 'a plain box' : null;
}

/** Names the element by label when the change carries one, otherwise by id. */
function changeLabel(change: ProposedChange, names?: Map<string, string>): string {
  switch (change.action) {
    case 'add':
      return change.componentId
        ? `Show "${change.label}" here too${change.drawnOn ? ` (already on ${change.drawnOn})` : ''}`
        : `Add "${change.label}" (${change.elementType === 'portal' ? 'nested system' : change.elementType})`;
    case 'modify': {
      const current = names?.get(change.elementId);
      if (current && change.label) return `Rename "${current}" to "${change.label}"`;
      const name = change.label ?? current ?? change.elementId;
      const as = drawnAsWords(change);
      return as ? `Draw "${name}" as ${as}` : `Modify "${name}"`;
    }
    case 'delete':
      return change.everywhere
        ? `Remove "${names?.get(change.elementId) ?? change.elementId}" everywhere it’s drawn`
        : `Delete "${names?.get(change.elementId) ?? change.elementId}"`;
  }
}

function changeColor(change: ProposedChange): string {
  switch (change.action) {
    case 'add':
      return 'text-ui-success';
    case 'modify':
      return 'text-ui-warning';
    case 'delete':
      return 'text-ui-danger';
  }
}

/** What a new system holds: how much, and the names of it. */
function Contents({ contents }: { contents: ProposedContents }) {
  const more = contents.total - contents.shapes.length;
  return (
    <p className="mb-1 ml-5 text-ui-subtle">
      With {contents.total} shape{contents.total === 1 ? '' : 's'} inside:{' '}
      {contents.shapes.join(', ')}
      {more > 0 && ` and ${more} more`}
    </p>
  );
}

/** What a proposal adds, changes, removes and connects. */
export default function ProposalChangeList({
  changes,
  connections,
  names,
  className = '',
}: {
  changes: ProposedChange[];
  connections: ProposedConnection[];
  /** Current labels by element id, to describe renames and removals. */
  names?: Map<string, string>;
  className?: string;
}) {
  return (
    <ul className={`space-y-1 ${className}`}>
      {changes.map((change, i) => (
        <li key={i}>
          <div className={`flex items-center gap-1 ${changeColor(change)}`}>
            <span className="w-4 text-center font-mono text-xs">{changeIcon(change)}</span>
            <span>{changeLabel(change, names)}</span>
          </div>
          {change.action !== 'delete' && change.contents && <Contents contents={change.contents} />}
        </li>
      ))}
      {connections.map((conn, i) => (
        <li key={`conn-${i}`} className="flex items-center gap-1 text-ui-accent">
          <span className="w-4 text-center font-mono text-xs">&rarr;</span>
          <span>
            &quot;{conn.fromLabel}&quot; &rarr; &quot;{conn.toLabel}&quot;
            {conn.label && <span className="text-ui-subtle"> ({conn.label})</span>}
            {(conn.fromComponentId || conn.toComponentId) && (
              <span className="text-ui-subtle"> — recorded: one end is on another diagram</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
