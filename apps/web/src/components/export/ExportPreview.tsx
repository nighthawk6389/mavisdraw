import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface ExportPreviewProps {
  /** The picture, as a data URL. */
  src: string;
  /** For a file with a page per diagram: which one this is. */
  pages?: { titles: string[]; current: number; onChange: (page: number) => void };
}

/** What the file will look like; a page at a time when it has several. */
export default function ExportPreview({ src, pages }: ExportPreviewProps) {
  return (
    <div>
      <img
        src={src}
        alt="Preview of the export"
        data-testid="export-preview"
        className="max-h-64 w-full rounded border border-ui-border bg-ui-sunken object-contain"
      />
      {pages && pages.titles.length > 1 ? (
        <div className="mt-1 flex items-center gap-1 text-xs text-ui-muted">
          <button
            type="button"
            aria-label="Previous page"
            disabled={pages.current === 0}
            onClick={() => pages.onChange(pages.current - 1)}
            className="rounded p-1 hover:bg-ui-hover hover:text-ui-fg disabled:opacity-40"
          >
            <ChevronLeft size={14} />
          </button>
          <span
            aria-live="polite"
            data-testid="export-preview-page"
            className="min-w-0 flex-1 truncate text-center"
          >
            Page {pages.current + 1} of {pages.titles.length}: {pages.titles[pages.current]}
          </span>
          <button
            type="button"
            aria-label="Next page"
            disabled={pages.current === pages.titles.length - 1}
            onClick={() => pages.onChange(pages.current + 1)}
            className="rounded p-1 hover:bg-ui-hover hover:text-ui-fg disabled:opacity-40"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
