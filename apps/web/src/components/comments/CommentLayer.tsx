import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useCommentsStore } from '../../stores/commentsStore';
import { usePresentStore } from '../../stores/presentStore';
import { useElementsStore } from '../../stores/elementsStore';
import { useDiagramStore } from '../../stores/diagramStore';
import { useViewportStore } from '../../stores/viewportStore';
import { useAuthStore } from '../../stores/authStore';
import { usePermissionStore } from '../../stores/permissionStore';
import type { CommentData, CommentThreadData, Member } from '../../services/api';
import MentionTextarea from './MentionTextarea';
import {
  PIN_SIZE,
  pinTip,
  bodySegments,
  initials,
  mentionsInBody,
  pinPositionsKey,
  readPinPositions,
  relativeTime,
} from './commentUtils';
import { lookForLost, lostKey, threadNow, useThreads } from './movedThreads';
import { CloseButton } from '../ui/Panel';
import IconButton from '../ui/IconButton';
import { Trash2 } from 'lucide-react';
import { Avatar } from '../ui/Logo';
import { personColor } from '../../utils/personColor';

const POPOVER_WIDTH = 300;
/** From a pin's tip: clear of it, a little larger while its thread is open. */
const BESIDE_PIN = PIN_SIZE + 6;

/**
 * Comment pins and threads, drawn over the canvas. Pins sit on the shape
 * they were dropped on and travel with it.
 */
export default function CommentLayer() {
  const threads = useThreads();
  const draft = useCommentsStore((s) => s.draft);
  const activeThreadId = useCommentsStore((s) => s.activeThreadId);
  const pendingThreadId = useCommentsStore((s) => s.pendingThreadId);
  const showResolved = useCommentsStore((s) => s.showResolved);
  const diagramId = useDiagramStore((s) => s.activeDiagramId);
  const zoom = useViewportStore((s) => s.zoom);
  const scrollX = useViewportStore((s) => s.scrollX);
  const scrollY = useViewportStore((s) => s.scrollY);
  const presenting = usePresentStore((s) => s.presenting || s.following);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1200);

  // Popovers flip to the left near the right edge: track the layer's width
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const visible = useMemo(
    () =>
      Array.from(threads.values()).filter(
        (t) =>
          t.diagramId === diagramId &&
          t.comments.length > 0 &&
          (showResolved || !t.resolvedAt || t.id === activeThreadId),
      ),
    [threads, diagramId, showResolved, activeThreadId],
  );
  const active = activeThreadId ? threads.get(activeThreadId) : undefined;

  // Only where the pins are: a drag changes the elements on every frame,
  // and this layer needn't re-render unless one of them moved
  const pinned = useMemo(
    () => [
      ...visible,
      ...(active && !visible.includes(active) ? [active] : []),
      ...(draft ? [draft] : []),
    ],
    [visible, active, draft],
  );
  const positionsKey = useElementsStore((s) => pinPositionsKey(s.elements, pinned));
  const positions = useMemo(() => readPinPositions(positionsKey, pinned), [positionsKey, pinned]);

  // Deep links / notifications: open the thread once it's loaded
  useEffect(() => {
    if (pendingThreadId && threads.has(pendingThreadId)) {
      void useCommentsStore.getState().goToThread(pendingThreadId);
    }
  }, [pendingThreadId, threads]);

  // A shape that isn't here may have gone to a level that hasn't been opened
  const lost = useElementsStore((s) => lostKey(visible, s.elements));
  useEffect(() => lookForLost(diagramId, lost), [diagramId, lost]);

  // Leaving a diagram closes its popovers
  useEffect(() => {
    const s = useCommentsStore.getState();
    if (s.draft && s.draft.diagramId !== diagramId) s.cancelDraft();
    const thread = s.activeThreadId ? s.threads.get(s.activeThreadId) : undefined;
    const active = thread && threadNow(thread, useElementsStore.getState().elements);
    if (active && active.diagramId !== diagramId) s.openThread(null);
  }, [diagramId]);

  const toScreen = (pin: (typeof pinned)[number]) => {
    const spot = positions.get(pin)!;
    return pinTip({ ...spot, x: spot.x * zoom + scrollX, y: spot.y * zoom + scrollY });
  };

  const popoverLeft = (sx: number) =>
    sx + BESIDE_PIN + POPOVER_WIDTH > width
      ? Math.max(8, sx - POPOVER_WIDTH - 12)
      : sx + BESIDE_PIN;

  return (
    <div
      ref={wrapperRef}
      // An open thread or draft sits above the floating style panel (it would
      // cover the thread's buttons); pins alone stay under it
      className={`pointer-events-none absolute inset-0 overflow-hidden ${
        activeThreadId || draft ? 'z-40' : 'z-20'
      } ${presenting ? 'hidden' : ''}`}
    >
      {visible.map((thread) => {
        const p = toScreen(thread);
        return (
          <CommentPin
            key={thread.id}
            thread={thread}
            x={p.x}
            y={p.y}
            active={thread.id === activeThreadId}
          />
        );
      })}

      {draft && draft.diagramId === diagramId && (
        <DraftComposer
          x={toScreen(draft).x}
          y={toScreen(draft).y}
          left={popoverLeft(toScreen(draft).x)}
        />
      )}

      {active && active.diagramId === diagramId && (
        <ThreadPopover
          thread={active}
          top={toScreen(active).y - 16}
          left={popoverLeft(toScreen(active).x)}
        />
      )}
    </div>
  );
}

const CommentPin = memo(function CommentPin({
  thread,
  x,
  y,
  active,
}: {
  thread: CommentThreadData;
  x: number;
  y: number;
  active: boolean;
}) {
  const first = thread.comments[0];
  const replies = thread.comments.length - 1;
  const resolved = !!thread.resolvedAt;
  return (
    <button
      type="button"
      data-testid="comment-pin"
      data-thread-id={thread.id}
      aria-label={`Comment by ${first.author.name}: ${first.body}${replies ? ` (${replies} ${replies === 1 ? 'reply' : 'replies'})` : ''}`}
      className={`pointer-events-auto absolute flex h-7 min-w-7 items-center gap-1 rounded-full rounded-bl-none border-2 px-1 text-[10px] font-semibold shadow-md transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent ${
        active ? 'scale-110 border-ui-accent' : 'border-ui-surface'
      } ${resolved ? 'bg-ui-border-strong text-ui-muted' : 'text-white'}`}
      style={{
        left: x,
        top: y - PIN_SIZE,
        backgroundColor: resolved ? undefined : personColor(first.author.id),
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => useCommentsStore.getState().openThread(active ? null : thread.id)}
    >
      <span className="flex h-5 w-5 items-center justify-center">
        {initials(first.author.name)}
      </span>
      {replies > 0 && <span className="pr-1">{replies + 1}</span>}
    </button>
  );
});

function DraftComposer({ x, y, left }: { x: number; y: number; left: number }) {
  const members = useCommentsStore((s) => s.members);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    const ok = await useCommentsStore
      .getState()
      .submitDraft(body.trim(), mentionsInBody(body, members));
    setBusy(false);
    if (ok) setBody('');
  };

  return (
    <>
      <div
        className="pointer-events-none absolute h-7 w-7 rounded-full rounded-bl-none border-2 border-ui-surface bg-ui-accent shadow-md"
        style={{ left: x, top: y - PIN_SIZE }}
      />
      <div
        role="dialog"
        aria-label="New comment"
        data-testid="comment-composer"
        className="pointer-events-auto absolute rounded-xl border border-ui-border bg-ui-surface p-2 shadow-pop animate-pop-in"
        style={{ left, top: y - 16, width: POPOVER_WIDTH }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <MentionTextarea
          value={body}
          onChange={setBody}
          members={members}
          autoFocus
          disabled={busy}
          placeholder="Add a comment… (@ to mention)"
          testId="comment-input"
          onSubmit={submit}
          onCancel={() => useCommentsStore.getState().cancelDraft()}
        />
        <div className="mt-2 flex justify-end gap-2">
          <button
            type="button"
            className="rounded px-2 py-1 text-xs text-ui-subtle hover:bg-ui-hover"
            onClick={() => useCommentsStore.getState().cancelDraft()}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!body.trim() || busy}
            className="ui-btn ui-btn-primary ui-btn-sm"
            onClick={submit}
          >
            Comment
          </button>
        </div>
      </div>
    </>
  );
}

const ThreadPopover = memo(function ThreadPopover({
  thread,
  top,
  left,
}: {
  thread: CommentThreadData;
  top: number;
  left: number;
}) {
  const members = useCommentsStore((s) => s.members);
  const userId = useAuthStore((s) => s.user?.id);
  const role = usePermissionStore((s) => s.role);
  const canModerate = role === 'owner' || role === 'admin';
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const resolved = !!thread.resolvedAt;
  const store = useCommentsStore.getState;

  const sendReply = async () => {
    if (!reply.trim() || busy) return;
    setBusy(true);
    const ok = await store().reply(thread.id, reply.trim(), mentionsInBody(reply, members));
    setBusy(false);
    if (ok) setReply('');
  };

  return (
    <div
      role="dialog"
      aria-label="Comment thread"
      data-testid="comment-thread"
      className="pointer-events-auto absolute flex max-h-[70%] flex-col rounded-xl border border-ui-border bg-ui-surface shadow-pop animate-pop-in"
      style={{ left, top: Math.max(8, top), width: POPOVER_WIDTH }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between border-b border-ui-border px-3 py-1.5">
        <span className="text-xs font-medium text-ui-subtle">
          {resolved ? 'Resolved' : 'Comment'}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={`rounded px-2 py-0.5 text-xs ${
              resolved
                ? 'text-ui-muted hover:bg-ui-hover'
                : 'text-ui-success hover:bg-ui-success/10'
            }`}
            onClick={() => void store().setResolved(thread.id, !resolved)}
          >
            {resolved ? 'Reopen' : '✓ Resolve'}
          </button>
          {(thread.createdBy === userId || canModerate) && (
            <IconButton
              label="Delete thread"
              icon={Trash2}
              data-tip-align="end"
              className="size-7 hover:bg-ui-danger/10 hover:text-ui-danger"
              onClick={() => {
                if (confirm('Delete this thread and all its replies?')) {
                  void store().deleteThread(thread.id);
                }
              }}
            />
          )}
          <CloseButton label="Close thread" onClick={() => store().openThread(null)} />
        </div>
      </div>

      <ol className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {thread.comments.map((c) => (
          <CommentItem
            key={c.id}
            comment={c}
            members={members}
            mine={c.author.id === userId}
            canModerate={canModerate}
          />
        ))}
      </ol>

      <div className="border-t border-ui-border p-2">
        <MentionTextarea
          value={reply}
          onChange={setReply}
          members={members}
          disabled={busy}
          placeholder="Reply… (@ to mention)"
          testId="comment-reply"
          onSubmit={sendReply}
          onCancel={() => store().openThread(null)}
        />
      </div>
    </div>
  );
});

function CommentItem({
  comment,
  members,
  mine,
  canModerate,
}: {
  comment: CommentData;
  members: Member[];
  mine: boolean;
  canModerate: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(comment.body);
  const mentioned = useMemo(
    () => members.filter((m) => comment.mentions.includes(m.id)),
    [members, comment.mentions],
  );

  const save = async () => {
    const ok = await useCommentsStore
      .getState()
      .editComment(comment.id, text.trim(), mentionsInBody(text, members));
    if (ok) setEditing(false);
  };

  return (
    <li className="group mb-3 last:mb-0" data-testid="comment">
      <div className="flex items-center gap-2">
        <Avatar id={comment.author.id} name={comment.author.name} size={24} />
        <span className="text-xs font-semibold text-ui-fg">{comment.author.name}</span>
        <span
          className="text-[11px] text-ui-subtle"
          title={new Date(comment.createdAt).toLocaleString()}
        >
          {relativeTime(comment.createdAt)}
          {comment.editedAt ? ' · edited' : ''}
        </span>
        {(mine || canModerate) && !editing && (
          <span className="ml-auto hidden gap-1 coarse:flex group-hover:flex group-focus-within:flex">
            {mine && (
              <button
                type="button"
                className="text-[11px] text-ui-subtle hover:text-ui-fg"
                onClick={() => {
                  setText(comment.body);
                  setEditing(true);
                }}
              >
                Edit
              </button>
            )}
            <button
              type="button"
              className="text-[11px] text-ui-subtle hover:text-ui-danger"
              onClick={() =>
                void useCommentsStore.getState().deleteComment(comment.id, comment.threadId)
              }
            >
              Delete
            </button>
          </span>
        )}
      </div>
      {editing ? (
        <div className="mt-1 pl-8">
          <MentionTextarea
            value={text}
            onChange={setText}
            members={members}
            autoFocus
            onSubmit={save}
            onCancel={() => setEditing(false)}
          />
        </div>
      ) : (
        <p className="mt-0.5 whitespace-pre-wrap break-words pl-8 text-sm text-ui-fg">
          {bodySegments(comment.body, mentioned).map((seg, i) =>
            seg.mentionId ? (
              <span
                key={i}
                data-mention
                className="rounded bg-ui-accent-soft px-0.5 font-medium text-ui-accent"
              >
                {seg.text}
              </span>
            ) : (
              <React.Fragment key={i}>{seg.text}</React.Fragment>
            ),
          )}
        </p>
      )}
    </li>
  );
}
