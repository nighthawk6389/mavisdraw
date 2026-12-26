import { useLayoutEffect, useRef, useState } from 'react';
import type { FrameElement } from '@mavisdraw/types';
import { FRAME_TITLE, frameInk, isFrame } from '@mavisdraw/math';
import { useElementsStore } from '../../stores/elementsStore';
import { useViewportStore } from '../../stores/viewportStore';
import { useCollaborationStore } from '../../stores/collaborationStore';
import { measureText } from '../../utils/fonts';
import { frameTitleFont } from './frameTitle';

export interface FrameNaming {
  frameId: string;
  /** Just drawn: its name is part of that undo step. */
  isNew: boolean;
}

/**
 * A frame's name, edited where it's drawn. Enter or a click elsewhere keeps
 * it, Escape (or nothing typed) leaves the name it had.
 */
export default function FrameNameEditor({
  naming,
  onDone,
}: {
  naming: FrameNaming;
  onDone: () => void;
}) {
  const frame = useElementsStore((s) => s.elements.get(naming.frameId));
  const viewport = useViewportStore();
  const inputRef = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const [name, setName] = useState(() => (isFrame(frame) ? frame.name : ''));

  useLayoutEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
    // Teammates see who is typing into what
    const collab = useCollaborationStore.getState();
    collab.updateEditing(naming.frameId);
    return () => collab.updateEditing(null);
  }, [naming.frameId]);

  if (!isFrame(frame) || frame.isDeleted) return null;

  const finish = (keep: boolean) => {
    if (done.current) return;
    done.current = true;
    const store = useElementsStore.getState();
    const next = name.trim();
    const current = store.elements.get(naming.frameId);
    if (keep && next && isFrame(current) && !current.isDeleted && current.name !== next) {
      const rename = () =>
        store.updateElement(naming.frameId, { name: next } as Partial<FrameElement>);
      if (naming.isNew) store.amendLastHistoryEntry(rename);
      else rename();
    }
    onDone();
  };

  const { fontSize, height, gap } = FRAME_TITLE;
  return (
    <input
      ref={inputRef}
      data-testid="frame-name"
      aria-label="Frame name"
      className="mavis-canvas-editor"
      value={name}
      maxLength={200}
      onChange={(e) => setName(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        if (e.nativeEvent.isComposing) return;
        e.preventDefault();
        e.stopPropagation();
        finish(e.key === 'Enter');
      }}
      onBlur={() => finish(true)}
      style={{
        position: 'absolute',
        left: frame.x * viewport.zoom + viewport.scrollX - 3,
        top: frame.y * viewport.zoom + viewport.scrollY - height - gap - 1,
        width: Math.max(72, measureText(name, fontSize, 'sans-serif', 1).width * 1.06 + 14),
        height: height + 2,
        padding: '0 2px',
        border: '1px solid rgba(74, 144, 217, 0.6)',
        borderRadius: 3,
        outline: 'none',
        background: '#ffffff',
        color: frameInk(frame),
        font: frameTitleFont(fontSize),
        zIndex: 100,
      }}
    />
  );
}
