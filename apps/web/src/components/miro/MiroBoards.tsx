import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { patiently } from '../../import/miroBoard';
import { miroBoardIn } from '../../import/miroLink';
import { ApiError } from '../../services/api';
import { apiGetMiroBoard, apiListMiroBoards, type MiroBoardSummary } from '../../services/miro';
import { timeAgo } from '../agent/mcpSetup';

/** What was found for what's typed. */
interface Found {
  query: string;
  boards: MiroBoardSummary[];
  error: string | null;
}

/** Choose a board: by its link, or by searching the ones they can open. */
export default function MiroBoards({
  link,
  chosen,
  onChoose,
  onDisconnected,
}: {
  link: string;
  chosen: MiroBoardSummary | null;
  onChoose: Dispatch<SetStateAction<MiroBoardSummary | null>>;
  /** Miro no longer takes the connection there is. */
  onDisconnected: () => void;
}) {
  const [query, setQuery] = useState(link);
  const [found, setFound] = useState<Found | null>(null);
  const looking = found?.query !== query;

  useEffect(() => {
    const ask = new AbortController();
    const look = async () => {
      const board = miroBoardIn(query);
      try {
        const boards = await patiently(
          async () =>
            board
              ? [await apiGetMiroBoard(board, ask.signal)]
              : apiListMiroBoards(query.trim(), ask.signal),
          ask.signal,
        );
        setFound({ query, boards, error: null });
        // A link is a choice already. One made while this was looking stays, if
        // it's among what was found
        onChoose((now) => (board ? boards[0] : (boards.find(({ id }) => id === now?.id) ?? null)));
      } catch (err) {
        if (ask.signal.aborted) return;
        if (err instanceof ApiError && err.statusCode === 409) onDisconnected();
        const error = err instanceof Error ? err.message : 'Miro can’t be reached.';
        setFound({ query, boards: [], error });
        onChoose(null);
      }
    };
    const timer = setTimeout(() => void look(), query && !miroBoardIn(query) ? 300 : 0);
    return () => {
      clearTimeout(timer);
      ask.abort();
    };
    // (The callbacks are the dialog's own, the same throughout)
  }, [query, onChoose, onDisconnected]);

  return (
    <div>
      <input
        autoFocus
        type="text"
        aria-label="Board link or name"
        placeholder="Paste a board’s link, or search your boards"
        spellCheck={false}
        className="ui-input"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          onChoose(null);
        }}
      />
      <div
        className="mt-2 h-60 overflow-y-auto rounded-lg border border-ui-border p-1"
        aria-busy={looking}
      >
        {found?.error && !looking ? (
          <p className="px-2 py-1.5 text-sm text-ui-danger" role="alert">
            {found.error}
          </p>
        ) : !found || (looking && found.boards.length === 0) ? (
          <p className="px-2 py-1.5 text-sm text-ui-subtle">Looking in Miro…</p>
        ) : found.boards.length === 0 ? (
          <p className="px-2 py-1.5 text-sm text-ui-subtle">
            {query.trim()
              ? `No board called “${query.trim()}”. Paste its link if you have it.`
              : 'There are no boards here that your Miro account can open.'}
          </p>
        ) : (
          <ul aria-label="Boards" className={looking ? 'opacity-60' : undefined}>
            {found.boards.map((board) => (
              <li key={board.id}>
                <button
                  type="button"
                  aria-pressed={chosen?.id === board.id}
                  className="flex w-full items-baseline gap-3 rounded-md px-2 py-1.5 text-left text-sm text-ui-fg hover:bg-ui-hover aria-pressed:bg-ui-accent-soft aria-pressed:text-ui-accent"
                  onClick={() => onChoose(board)}
                >
                  <span className="min-w-0 flex-1 truncate font-medium">{board.name}</span>
                  <span className="max-w-[45%] shrink-0 truncate text-xs text-ui-subtle">
                    {[board.team, board.modifiedAt && `changed ${timeAgo(board.modifiedAt)}`]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
