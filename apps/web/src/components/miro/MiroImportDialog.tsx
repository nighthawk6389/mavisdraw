import { useCallback, useEffect, useRef, useState } from 'react';
import { importMiroBoard } from '../../import/importMiro';
import { readMiroBoard, type MiroProgress } from '../../import/miroBoard';
import {
  apiDisconnectMiro,
  apiGetMiro,
  type MiroBoardSummary,
  type MiroConnection,
} from '../../services/miro';
import { ApiError } from '../../services/api';
import { toast } from '../../stores/toastStore';
import { CloseButton } from '../ui/Panel';
import { useModalDialog } from '../ui/useModalDialog';
import MiroBoards from './MiroBoards';
import MiroConnect from './MiroConnect';

const said = (err: unknown) => (err instanceof Error ? err.message : 'Miro can’t be reached.');

/** What's known of their Miro: nothing yet, that the server can't say, or what it said. */
type Known = 'asking' | 'unknown' | { connection: MiroConnection | null; signIn: boolean };

/**
 * Bring a board over from Miro: connect it, choose the board, and it joins
 * the diagram on screen. Stays open only to say what couldn't come along.
 */
export default function MiroImportDialog({ link, onClose }: { link: string; onClose: () => void }) {
  const [known, setKnown] = useState<Known>('asking');
  const [board, setBoard] = useState<MiroBoardSummary | null>(null);
  const [progress, setProgress] = useState<MiroProgress | null>(null);
  /** The name of the board that's coming, or came. */
  const [bringing, setBringing] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [came, setCame] = useState<{ shapes: number; behind: string[] } | null>(null);
  const reading = useRef<AbortController | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog(dialogRef, onClose);

  const ask = useCallback(() => {
    setKnown('asking');
    apiGetMiro().then(setKnown, () => setKnown('unknown'));
  }, []);
  useEffect(() => {
    ask();
    // (Closed, it stops reading)
    return () => reading.current?.abort();
  }, [ask]);

  const disconnected = useCallback(() => {
    setKnown((prev) => (typeof prev === 'object' ? { ...prev, connection: null } : prev));
  }, []);
  const disconnect = async () => {
    try {
      await apiDisconnectMiro();
      setBoard(null);
      disconnected();
    } catch (err) {
      toast(said(err), 'error');
    }
  };

  const bring = async () => {
    if (!board) return;
    const stop = new AbortController();
    reading.current = stop;
    setError(null);
    setBringing(board.name);
    setProgress({ reading: 'board', done: 0, total: null });
    try {
      const read = await readMiroBoard(board, {
        signal: stop.signal,
        // (Until this is over: some of it may be answered after the rest failed)
        onProgress: (now) => reading.current === stop && setProgress(now),
      });
      const result = await importMiroBoard(read);
      if (stop.signal.aborted) return;
      if (!result) setError('There’s nothing on this board yet.');
      else if (result.behind.length > 0) setCame(result);
      else onClose();
    } catch (err) {
      if (stop.signal.aborted) return;
      if (err instanceof ApiError && err.statusCode === 409) disconnected();
      setError(said(err));
    } finally {
      // (Whatever it was still asking for)
      stop.abort();
      if (reading.current === stop) {
        reading.current = null;
        setProgress(null);
      }
    }
  };

  const connection = typeof known === 'object' ? known.connection : null;
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgb(10_12_18/0.36)] p-4 backdrop-blur-[3px] animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !progress) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="miro-dialog-title"
        className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl border border-ui-border bg-ui-surface shadow-dialog animate-dialog-in"
      >
        <div className="flex items-center justify-between border-b border-ui-border px-5 py-3">
          <h2 id="miro-dialog-title" className="text-base font-semibold text-ui-fg">
            Import from Miro
          </h2>
          <CloseButton onClick={onClose} />
        </div>

        <div className="px-5 py-4">
          {came ? (
            <Came {...came} board={bringing} onClose={onClose} />
          ) : known === 'asking' ? (
            <p className="text-sm text-ui-subtle">Checking whether Miro is connected…</p>
          ) : known === 'unknown' ? (
            <p className="text-sm text-ui-subtle">
              Couldn’t check whether Miro is connected.{' '}
              <button
                type="button"
                className="font-medium text-ui-accent hover:underline"
                onClick={ask}
              >
                Try again
              </button>
            </p>
          ) : !connection ? (
            <>
              {error && (
                <p className="mb-3 text-sm text-ui-danger" role="alert">
                  {error}
                </p>
              )}
              <MiroConnect
                signIn={known.signIn}
                onConnected={(connection) => {
                  setError(null);
                  setKnown({ ...known, connection });
                }}
              />
            </>
          ) : (
            <>
              <p className="mb-3 flex items-center justify-between gap-3 text-xs text-ui-subtle">
                <span className="min-w-0 truncate">
                  Connected{connection.person ? ` as ${connection.person}` : ''}
                  {connection.team ? `, ${connection.team}` : ''}
                </span>
                <button
                  type="button"
                  className="shrink-0 hover:text-ui-fg hover:underline"
                  disabled={!!progress}
                  onClick={() => void disconnect()}
                >
                  Disconnect
                </button>
              </p>
              {progress && <Progress {...progress} board={bringing} />}
              {/* (Kept as it is meanwhile: stopped, what they'd searched for and chosen is there) */}
              <div hidden={!!progress}>
                <MiroBoards
                  link={link}
                  chosen={board}
                  onChoose={setBoard}
                  onDisconnected={disconnected}
                />
              </div>
              {error && (
                <p className="mt-3 text-sm text-ui-danger" role="alert">
                  {error}
                </p>
              )}
              <p className="mt-3 text-xs text-ui-subtle">
                Shapes, notes, text, pictures, frames and arrows come along as one step you can
                undo. Tables, pen drawings and comments stay in Miro: it doesn’t share them.
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  className="ui-btn ui-btn-ghost"
                  onClick={() => (progress ? reading.current?.abort() : onClose())}
                >
                  {progress ? 'Stop' : 'Cancel'}
                </button>
                <button
                  type="button"
                  className="ui-btn ui-btn-primary"
                  disabled={!board || !!progress}
                  onClick={() => void bring()}
                >
                  {progress ? 'Importing…' : 'Import board'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Progress({ board, reading, done, total, waiting }: MiroProgress & { board: string }) {
  const share = total ? Math.min(1, done / total) : 0;
  const of = total ? ` of ${total.toLocaleString()}` : '';
  const what = reading === 'pictures' ? 'pictures' : 'shapes and arrows';
  return (
    <div className="rounded-lg border border-ui-border px-4 py-6">
      <p className="truncate text-sm font-medium text-ui-fg">{board}</p>
      <div
        role="progressbar"
        aria-label={`Importing ${board}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={total ? Math.round(share * 100) : undefined}
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-ui-sunken"
      >
        <div
          className="h-full rounded-full bg-ui-accent transition-[width] duration-200"
          style={{ width: `${share * 100}%` }}
        />
      </div>
      <p className="mt-2 text-xs tabular-nums text-ui-subtle">
        {done > 0 || total ? `${done.toLocaleString()}${of} ${what}` : 'Opening the board…'}
      </p>
      <p className="text-xs text-ui-subtle empty:hidden" aria-live="polite">
        {waiting && 'Miro asked for a short pause. The import will go on by itself.'}
      </p>
    </div>
  );
}

/** What came, and what couldn't. */
function Came({
  shapes,
  behind,
  board,
  onClose,
}: {
  shapes: number;
  behind: string[];
  board: string;
  onClose: () => void;
}) {
  return (
    <div className="text-sm text-ui-fg">
      <p>
        {shapes > 0
          ? `${shapes.toLocaleString()} ${shapes === 1 ? 'shape' : 'shapes'} came over from ${board}.`
          : `Nothing came over from ${board}.`}{' '}
        These stayed in Miro, which doesn’t share enough about them:
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5 marker:text-ui-subtle">
        {behind.map((what) => (
          <li key={what}>{what}</li>
        ))}
      </ul>
      <div className="mt-4 flex justify-end">
        <button type="button" autoFocus className="ui-btn ui-btn-primary" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}
