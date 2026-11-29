import React from 'react';
import { ChevronRight } from 'lucide-react';
import { useDiagramStore } from '../../stores/diagramStore';

/** Where you are in the map: each level above is a link back up. */
export default function Breadcrumb() {
  const diagramPath = useDiagramStore((s) => s.diagramPath);
  const diagrams = useDiagramStore((s) => s.diagrams);
  const navigateToPathIndex = useDiagramStore((s) => s.navigateToPathIndex);

  if (diagramPath.length <= 1) {
    // At root — show just the root name without breadcrumb navigation
    const rootDiagram = diagrams.get(diagramPath[0]);
    return (
      <nav
        className="flex h-8 min-w-0 select-none items-center px-1.5 text-sm"
        data-testid="breadcrumb"
        aria-label="Where you are"
      >
        <span className="truncate font-semibold text-ui-fg">{rootDiagram?.title ?? 'Root'}</span>
      </nav>
    );
  }

  return (
    <nav
      className="flex h-8 min-w-0 select-none items-center overflow-x-auto px-0.5 text-sm"
      data-testid="breadcrumb"
      aria-label="Where you are"
    >
      {diagramPath.map((diagramId, index) => {
        const diagram = diagrams.get(diagramId);
        const isLast = index === diagramPath.length - 1;
        const title = diagram?.title ?? 'Untitled';

        return (
          <React.Fragment key={diagramId}>
            {index > 0 && (
              <ChevronRight
                size={14}
                className="mx-0.5 shrink-0 text-ui-subtle/70"
                aria-hidden="true"
              />
            )}
            {isLast ? (
              <span
                className="max-w-[180px] animate-fade-in truncate px-1 font-semibold text-ui-fg"
                title={title}
                aria-current="page"
              >
                {title}
              </span>
            ) : (
              <button
                className="max-w-[140px] truncate rounded-md px-1.5 py-1 text-ui-muted transition-colors hover:bg-ui-hover hover:text-ui-fg"
                onClick={() => navigateToPathIndex(index)}
                title={title}
              >
                {title}
              </button>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}
