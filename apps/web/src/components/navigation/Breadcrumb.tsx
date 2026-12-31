import React, { useState } from 'react';
import { ChevronRight, CornerLeftUp, MoreHorizontal } from 'lucide-react';
import { useDiagramStore } from '../../stores/diagramStore';
import { usePermissionStore } from '../../stores/permissionStore';
import { useNarrow } from '../../hooks/useNarrow';
import { renameLevel } from '../../editor/levels';
import IconButton from '../ui/IconButton';
import NameField from '../ui/NameField';
import PointMenu from '../ui/PointMenu';

/** The name of the diagram on screen: click it to change it. */
function CurrentName({ id, title }: { id: string; title: string }) {
  const canEdit = usePermissionStore((s) => s.canEdit);
  /** Which diagram's name is being changed (going to another ends it) */
  const [editing, setEditing] = useState<string | null>(null);
  if (editing === id) {
    return (
      <NameField
        name={title}
        label={`New name for ${title}`}
        onDone={(name) => {
          setEditing(null);
          if (name) void renameLevel(id, name);
        }}
        className="h-7 w-56 text-sm font-semibold"
      />
    );
  }
  const look = 'max-w-[260px] shrink-0 truncate px-1 font-semibold text-ui-fg max-sm:shrink';
  return canEdit ? (
    <button
      type="button"
      title={`${title} (click to rename)`}
      aria-current="page"
      onClick={() => setEditing(id)}
      className={`${look} cursor-text rounded py-0.5 ring-ui-border-strong hover:ring-1`}
    >
      {title}
    </button>
  ) : (
    <span className={look} title={title} aria-current="page">
      {title}
    </span>
  );
}

/** Past this many, the levels in between go in a menu, so the names left can be read. */
const SHOWN = 3;

/** Where you are in the map: each level above is a link back up. */
export default function Breadcrumb() {
  const path = useDiagramStore((s) => s.diagramPath);
  const diagrams = useDiagramStore((s) => s.diagrams);
  const navigateToPathIndex = useDiagramStore((s) => s.navigateToPathIndex);
  const [between, setBetween] = useState<{ x: number; y: number } | null>(null);
  const titleAt = (index: number) => diagrams.get(path[index])?.title ?? 'Untitled';
  const last = path.length - 1;
  const narrow = useNarrow();
  // A phone has room for one name that can be read: this one's, and a way up
  if (narrow && last > 0) {
    return (
      <nav
        className="flex h-8 min-w-0 select-none items-center gap-1 text-sm"
        data-testid="breadcrumb"
        aria-label="Where you are"
      >
        <IconButton
          icon={CornerLeftUp}
          label={`Up to ${titleAt(last - 1)}`}
          onClick={() => navigateToPathIndex(last - 1)}
        />
        <CurrentName id={path[last]} title={titleAt(last)} />
      </nav>
    );
  }
  // The top one, … , the one above, and this one
  const hidden = path.length > SHOWN ? path.slice(1, last - 1) : [];

  return (
    <nav
      className="flex h-8 min-w-0 select-none items-center overflow-x-auto px-0.5 text-sm"
      data-testid="breadcrumb"
      aria-label="Where you are"
    >
      {path.map((id, index) => {
        if (index > 0 && index <= hidden.length) {
          if (index > 1) return null;
          return (
            <React.Fragment key="between">
              <Separator />
              <button
                type="button"
                aria-label={`${hidden.length} more level${hidden.length === 1 ? '' : 's'}`}
                aria-haspopup="menu"
                aria-expanded={!!between}
                onClick={(e) => {
                  const box = e.currentTarget.getBoundingClientRect();
                  setBetween({ x: box.left, y: box.bottom + 6 });
                }}
                className={`${LINK} flex h-7 shrink-0 items-center`}
              >
                <MoreHorizontal size={15} aria-hidden="true" />
              </button>
            </React.Fragment>
          );
        }
        return (
          <React.Fragment key={id}>
            {index > 0 && <Separator />}
            {index === last ? (
              <CurrentName id={id} title={titleAt(index)} />
            ) : (
              <button
                type="button"
                className={`${LINK} min-w-[3rem] max-w-[160px] truncate`}
                onClick={() => navigateToPathIndex(index)}
                title={titleAt(index)}
              >
                {titleAt(index)}
              </button>
            )}
          </React.Fragment>
        );
      })}
      {between && hidden.length > 0 && (
        <PointMenu
          at={between}
          label="Levels in between"
          items={hidden.map((id, i) => ({
            id,
            label: titleAt(i + 1),
            run: () => navigateToPathIndex(i + 1),
          }))}
          onClose={() => setBetween(null)}
        />
      )}
    </nav>
  );
}

const LINK =
  'rounded-md px-1.5 py-1 text-ui-muted transition-colors hover:bg-ui-hover hover:text-ui-fg';

const Separator = () => (
  <ChevronRight size={14} className="mx-0.5 shrink-0 text-ui-subtle/70" aria-hidden="true" />
);
