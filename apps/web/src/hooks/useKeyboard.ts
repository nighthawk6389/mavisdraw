import { useLayoutEffect } from 'react';
import { withContents } from '@mavisdraw/math';
import { useCommentsStore } from '../stores/commentsStore';
import { useVersionStore } from '../stores/versionStore';
import { useToolStore, type Tool } from '../stores/toolStore';
import { useSelectionStore } from '../stores/selectionStore';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useUIStore } from '../stores/uiStore';
import { useThemeStore } from '../stores/themeStore';
import { openImportDialog } from '../components/export/ImportHandler';
import { getCanvasController } from '../components/canvas/canvasController';
import * as actions from '../editor/actions';
import { editSelectionLink } from '../editor/links';
import { toggleFormat, toggleListFormat } from '../editor/textFormat';
import { canEdit } from '../stores/permissionStore';
import { cellKeyDown } from '../editor/cellKeys';
import { readTypedKey, type TypedWord } from '../editor/typedWord';

const KEY_TO_TOOL: Record<string, Tool> = {
  v: 'select',
  h: 'hand',
  r: 'rectangle',
  e: 'ellipse',
  d: 'diamond',
  b: 'cylinder',
  u: 'queue',
  s: 'shape',
  l: 'line',
  a: 'arrow',
  p: 'freedraw',
  x: 'eraser',
  t: 'text',
  n: 'note',
  f: 'frame',
  o: 'portal',
  c: 'comment',
};

/**
 * The tool letters typed onto a selected shape since the last click, in
 * case they start a word, with how to put back what each one picked.
 */
let typingBurst: { word: TypedWord; undo: Array<() => void> } | null = null;
if (typeof window !== 'undefined') {
  // A click means the tool was wanted
  window.addEventListener('pointerdown', () => (typingBurst = null), true);
}

/** What typing onto, when it's the one thing selected, writes the words of. */
const TYPED_INTO = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
  'arrow',
  'line',
  'text',
  // (Their names)
  'portal',
  'frame',
]);

const NUDGE_KEYS: Record<string, [number, number]> = {
  arrowleft: [-1, 0],
  arrowright: [1, 0],
  arrowup: [0, -1],
  arrowdown: [0, 1],
};

/**
 * Move the selection by (dx, dy) in one store update (labels follow their
 * shapes, connectors stay attached); repeated nudges merge into one undo step.
 */
export function nudgeSelection(dx: number, dy: number): void {
  const ids = useSelectionStore.getState().selectedIds;
  if (ids.size === 0) return;
  const store = useElementsStore.getState();
  const updates: { id: string; changes: { x: number; y: number } }[] = [];
  // (A frame takes what's in it along)
  for (const id of withContents(store.elements, ids, { moving: true })) {
    const el = store.elements.get(id);
    if (!el || el.isDeleted || el.isLocked) continue;
    // A label moves with its shape (re-fitted to it), not on its own
    if (el.type === 'text' && el.containerId && ids.has(el.containerId)) continue;
    updates.push({ id, changes: { x: el.x + dx, y: el.y + dy } });
  }
  if (updates.length === 0) return;
  store.pushHistory('nudge');
  store.updateElementsSilent(updates);
  getCanvasController()?.invalidate();
}

/**
 * Up to the parent diagram: Ctrl/Cmd+↑ (Finder's "enclosing folder"), or
 * Alt+↑ with nothing selected (Explorer's; with a selection, Alt+arrows
 * duplicate it). Inside a nested diagram only.
 */
function wantsParentDiagram(event: KeyboardEvent, key: string, mod: boolean, selected: number): boolean {
  if (key !== 'arrowup' || event.shiftKey) return false;
  if (!(mod || (event.altKey && selected === 0))) return false;
  return useDiagramStore.getState().diagramPath.length > 1;
}

/** Keys that menus, toolbars, lists and focused buttons use themselves. */
const CONTROL_KEYS = new Set([
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
  'home',
  'end',
  'pageup',
  'pagedown',
  'enter',
  ' ',
]);

/**
 * The key belongs to whatever has focus, not to the canvas: typing in a
 * field, a key another component already handled, anything inside a modal
 * dialog, a select's own keys, a menu's or toolbar's navigation keys, and
 * Enter/Space on a focused button. Letters still reach the shortcuts after
 * clicking a toolbar button, as people expect.
 */
export function shortcutsStandAside(event: KeyboardEvent): boolean {
  if (event.defaultPrevented) return true;
  const target = event.target as HTMLElement | null;
  if (!target || !target.tagName) return false;
  if (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.getAttribute('role') === 'combobox' ||
    target.isContentEditable
  ) {
    return true;
  }
  if (target.closest('[aria-modal="true"]')) return true;
  const key = event.key.toLowerCase();
  if (!CONTROL_KEYS.has(key)) return false;
  if (
    target.closest(
      '[role="menu"],[role="menubar"],[role="listbox"],[role="toolbar"],[role="tablist"],[role="radiogroup"],[role="tree"],[role="grid"]',
    )
  ) {
    return true;
  }
  return (key === 'enter' || key === ' ') && !!target.closest('button,a[href],[role="button"],summary');
}

/**
 * Global editor shortcuts. Reads store state at keypress time so the
 * listener is bound once instead of on every selection change.
 * Copy/cut/paste are handled by useClipboard via real clipboard events.
 */
export function useKeyboard(
  interactionManagerRef: React.MutableRefObject<{ setSpacePressed: (p: boolean) => void } | null>,
) {
  // (Before the canvas is on screen, not some time after: a key pressed as
  // soon as it shows would be lost)
  useLayoutEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (shortcutsStandAside(event)) return;
      // The palette (still loading) or the shortcut sheet is open: keys are theirs
      const ui = useUIStore.getState();
      if (ui.showCommandPalette || ui.showShortcuts) return;

      const key = event.key.toLowerCase();
      const code = event.code;
      const mod = event.ctrlKey || event.metaKey;
      const selectedIds = useSelectionStore.getState().selectedIds;
      const editable = canEdit();

      // A table's cells are picked: keys are theirs, as in a spreadsheet
      // (mid-gesture, Escape puts that back first)
      const busy = interactionManagerRef.current as { isGestureActive?: () => boolean } | null;
      if (editable && !busy?.isGestureActive?.() && cellKeyDown(event)) {
        event.preventDefault();
        return;
      }

      // ?: every shortcut on one page
      if (event.key === '?' && !mod && !event.altKey) {
        event.preventDefault();
        ui.setShowShortcuts(true);
        return;
      }
      // Alt+1: the diagram tree (Figma's key for its layers list)
      if (event.altKey && !mod && !event.shiftKey && code === 'Digit1') {
        event.preventDefault();
        ui.toggleDiagramTree();
        return;
      }

      // Viewers: navigation, selection, search, copy/export only
      if (!editable) {
        if (key === 'enter' && selectedIds.size === 1) {
          const [id] = Array.from(selectedIds);
          if (useElementsStore.getState().elements.get(id)?.type === 'portal') {
            event.preventDefault();
            getCanvasController()?.openPortal?.(id);
          }
          return;
        }
        if (wantsParentDiagram(event, key, mod, selectedIds.size)) {
          event.preventDefault();
          useDiagramStore.getState().navigateUp();
          return;
        }
        const allowed =
          (mod && ['a', 'k', '=', '+', '-', '0'].includes(key)) ||
          (event.shiftKey && !mod && (code === 'Digit1' || code === 'Digit2')) ||
          (event.shiftKey && event.altKey && (code === 'KeyC' || code === 'KeyD')) ||
          (mod && event.shiftKey && key === 'e') ||
          key === 'escape' ||
          (!mod && !event.altKey && ['v', 'h', 'c', 'm', ' '].includes(key));
        if (!allowed) return;
      }

      // Space = temporary pan mode
      if (key === ' ') {
        event.preventDefault();
        interactionManagerRef.current?.setSpacePressed(true);
        // …unless it turns out to be between two words ("a cache")
        if (typingBurst && !event.repeat) {
          const { word, undo } = typingBurst;
          const pan = () => interactionManagerRef.current?.setSpacePressed(false);
          typingBurst = { word: { ...word, keys: `${word.keys} ` }, undo: [...undo, pan] };
        }
        return;
      }

      if (key === 'escape') {
        // Mid-drag / resize / draw: put everything back as it was (tldraw, Figma)
        const gesture = interactionManagerRef.current as {
          isGestureActive?: () => boolean;
          cancelGesture?: () => void;
        } | null;
        if (gesture?.isGestureActive?.()) {
          event.preventDefault();
          gesture.cancelGesture?.();
          return;
        }
        // Close an open comment / comparison first, then leave comment mode / clear selection
        if (useVersionStore.getState().compare) {
          useVersionStore.getState().stopCompare();
          return;
        }
        const comments = useCommentsStore.getState();
        if (comments.draft || comments.activeThreadId) {
          comments.cancelDraft();
          comments.openThread(null);
          return;
        }
        // Inside a group (entered with a double-click or Ctrl/Cmd+click):
        // leave it, selecting the whole group (Excalidraw, Figma)
        const groups = interactionManagerRef.current as { leaveGroups?: () => string[] | null } | null;
        const whole = groups?.leaveGroups?.();
        if (whole) {
          useSelectionStore.getState().selectMultiple(whole);
          return;
        }
        useSelectionStore.getState().clearSelection();
        useToolStore.getState().setTool('select');
        return;
      }

      // Delete / Backspace = delete selected (or remove waypoint if moving one)
      if (key === 'delete' || key === 'backspace') {
        const mgr = interactionManagerRef.current as {
          handleKeyDown?: (e: KeyboardEvent) => boolean;
        } | null;
        if (mgr?.handleKeyDown?.(event)) return;
        // (Backspace never leaves the diagram: a second press after a delete
        // used to take people up a level)
        if (selectedIds.size > 0) {
          event.preventDefault();
          actions.deleteSelection();
        }
        return;
      }

      if (wantsParentDiagram(event, key, mod, selectedIds.size)) {
        event.preventDefault();
        useDiagramStore.getState().navigateUp();
        return;
      }

      // Enter ends a connector being drawn point by point
      if (key === 'enter') {
        const drawing = interactionManagerRef.current as { finishPolyline?: () => boolean } | null;
        if (drawing?.finishPolyline?.()) {
          event.preventDefault();
          return;
        }
      }

      // Enter: drill into a selected portal, or edit the selected element's label.
      // F2 always edits the words: a portal's or a frame's name too
      if ((key === 'enter' || key === 'f2') && !mod && selectedIds.size === 1) {
        const [id] = Array.from(selectedIds);
        const el = useElementsStore.getState().elements.get(id);
        if (el && !el.isDeleted) {
          event.preventDefault();
          const controller = getCanvasController();
          if (el.type === 'portal' && key === 'enter') controller?.openPortal?.(id);
          else controller?.editLabel?.(id);
          return;
        }
      }

      // Alt+A/H/D/W/V/S line the selection up, Shift+Alt+H/V spaces it
      // evenly (Figma's keys, by position so any keyboard layout works)
      if (!mod && event.altKey && selectedIds.size >= 2) {
        if (event.shiftKey && (code === 'KeyH' || code === 'KeyV')) {
          event.preventDefault();
          actions.distribute(code === 'KeyH' ? 'horizontal' : 'vertical');
          return;
        }
        const shortcut = !event.shiftKey && actions.ALIGN_SHORTCUTS.find((a) => a.code === code);
        if (shortcut) {
          event.preventDefault();
          actions.align(shortcut.alignment);
          return;
        }
      }

      // Shift+H / Shift+V: flip the selection (Excalidraw)
      if (
        event.shiftKey &&
        !mod &&
        !event.altKey &&
        (code === 'KeyH' || code === 'KeyV') &&
        selectedIds.size > 0
      ) {
        event.preventDefault();
        actions.flip(code === 'KeyH' ? 'horizontal' : 'vertical');
        return;
      }

      // Ctrl/Cmd+Alt+C / V: copy one shape's look, paste it onto others
      if (mod && event.altKey && !event.shiftKey && (code === 'KeyC' || code === 'KeyV')) {
        event.preventDefault();
        if (code === 'KeyC') actions.copyStyle();
        else actions.pasteStyle();
        return;
      }

      // Ctrl/Cmd+Arrow: the next step of a flow, joined to the selected shape (Excalidraw)
      if (mod && !event.altKey && !event.shiftKey && NUDGE_KEYS[key] && selectedIds.size === 1) {
        const [ux, uy] = NUDGE_KEYS[key];
        if (actions.addConnectedShape({ x: ux as -1 | 0 | 1, y: uy as -1 | 0 | 1 })) {
          event.preventDefault();
          return;
        }
      }

      // Alt+Arrow: duplicate the selection next to itself in that direction (Miro)
      if (!mod && event.altKey && NUDGE_KEYS[key] && selectedIds.size > 0) {
        event.preventDefault();
        const [ux, uy] = NUDGE_KEYS[key];
        actions.duplicateBeside({ x: ux as -1 | 0 | 1, y: uy as -1 | 0 | 1 });
        return;
      }

      // Arrow keys nudge the selection (Shift = 10px)
      if (!mod && NUDGE_KEYS[key] && selectedIds.size > 0) {
        event.preventDefault();
        const [ux, uy] = NUDGE_KEYS[key];
        // 1px (Shift: 10px); with snap to grid on, a grid step (Shift: five)
        const ui = useUIStore.getState();
        const onGrid = ui.snapToGrid && ui.gridSize > 0;
        const step = onGrid ? ui.gridSize * (event.shiftKey ? 5 : 1) : event.shiftKey ? 10 : 1;
        nudgeSelection(ux * step, uy * step);
        return;
      }

      // Ctrl/Cmd+Alt+K: the selected shape's link (Miro)
      if (mod && event.altKey && !event.shiftKey && code === 'KeyK') {
        event.preventDefault();
        editSelectionLink();
        return;
      }

      // Mod+K = command palette (jump to anything, run commands)
      // The selection's text, all of it: bold, italic…, a list
      if (mod && !event.altKey && !event.shiftKey && ['b', 'i', 'u'].includes(key)) {
        event.preventDefault();
        toggleFormat(key === 'b' ? 'bold' : key === 'i' ? 'italic' : 'underline');
        return;
      }
      if (mod && !event.altKey && ((event.shiftKey && key === 'x') || (!event.shiftKey && key === 'e'))) {
        event.preventDefault();
        toggleFormat(key === 'x' ? 'strike' : 'code');
        return;
      }
      if (mod && event.shiftKey && !event.altKey && (code === 'Digit7' || code === 'Digit8')) {
        event.preventDefault();
        toggleListFormat(code === 'Digit7' ? 'number' : 'bullet');
        return;
      }

      if (mod && key === 'k') {
        event.preventDefault();
        useUIStore.getState().setShowCommandPalette(true);
        return;
      }

      // ── Zoom ───────────────────────────────────────────────
      if (event.shiftKey && !mod && code === 'Digit1') {
        event.preventDefault();
        actions.zoomToFit();
        return;
      }
      if (event.shiftKey && !mod && code === 'Digit2') {
        event.preventDefault();
        actions.zoomToSelection();
        return;
      }
      if (mod && (key === '=' || key === '+')) {
        event.preventDefault();
        getCanvasController()?.zoomIn();
        return;
      }
      if (mod && key === '-') {
        event.preventDefault();
        getCanvasController()?.zoomOut();
        return;
      }
      if (mod && key === '0') {
        event.preventDefault();
        getCanvasController()?.resetZoom();
        return;
      }

      // ── History ────────────────────────────────────────────
      if (mod && key === 'z' && !event.shiftKey) {
        event.preventDefault();
        useElementsStore.getState().undo();
        return;
      }
      if ((mod && key === 'z' && event.shiftKey) || (mod && key === 'y')) {
        event.preventDefault();
        useElementsStore.getState().redo();
        return;
      }

      // ── Selection & structure ──────────────────────────────
      if (mod && key === 'a') {
        event.preventDefault();
        actions.selectAll();
        return;
      }
      if (mod && key === 'g') {
        event.preventDefault();
        if (event.shiftKey) actions.ungroup();
        else actions.group();
        return;
      }
      if (mod && key === 'd') {
        event.preventDefault();
        actions.duplicate();
        return;
      }
      if (mod && event.shiftKey && key === 'l') {
        event.preventDefault();
        actions.toggleLock();
        return;
      }

      // ── Stacking: Ctrl+] / Ctrl+[ (with Shift = all the way) ─
      if (mod && (code === 'BracketRight' || code === 'BracketLeft')) {
        event.preventDefault();
        const up = code === 'BracketRight';
        actions.reorder(event.shiftKey ? (up ? 'front' : 'back') : up ? 'forward' : 'backward');
        return;
      }

      // Shift+Alt+T = tidy up layout
      if (event.shiftKey && event.altKey && code === 'KeyT') {
        event.preventDefault();
        void actions.tidyUp();
        return;
      }

      // Shift+Alt+D = dark / light theme (Excalidraw's shortcut)
      if (event.shiftKey && event.altKey && code === 'KeyD') {
        event.preventDefault();
        useThemeStore.getState().toggle();
        return;
      }

      // Shift+Alt+C = copy as PNG
      if (event.shiftKey && event.altKey && code === 'KeyC') {
        event.preventDefault();
        void actions.copySelectionAsPng();
        return;
      }

      // ── Panels & files ─────────────────────────────────────
      if (mod && key === 's' && !event.shiftKey) {
        event.preventDefault();
        useUIStore.getState().toggleVersionHistory();
        return;
      }
      if (mod && event.shiftKey && key === 'e') {
        event.preventDefault();
        useUIStore.getState().toggleExportDialog();
        return;
      }
      if (mod && key === 'o' && !event.shiftKey) {
        event.preventDefault();
        openImportDialog();
        return;
      }

      // Typing with one shape, connector or text selected writes its words,
      // as in Lucidchart, draw.io and Miro: the first key starts them and
      // they replace what was there (Enter or a double-click edits them).
      // A tool's letter still picks its tool at once (draw a box, press R,
      // draw another); the letters are kept until a click, and once one
      // that isn't a tool's comes, or one comes right after the last, they
      // were a word: the tools go back and the word is the label
      // (editor/typedWord.ts).
      if (editable && !mod && !event.altKey && event.key.length === 1 && event.key !== ' ') {
        const burst = typingBurst;
        typingBurst = null;
        const [id] = selectedIds.size === 1 ? Array.from(selectedIds) : [];
        const el = id ? useElementsStore.getState().elements.get(id) : undefined;
        const typeable = el && !el.isDeleted && !el.isLocked && TYPED_INTO.has(el.type);
        const toolKey = !event.shiftKey && (!!KEY_TO_TOOL[key] || key === 'm' || key === 'q');
        const read = readTypedKey(
          burst?.word ?? null,
          event.key,
          toolKey,
          typeable ? el.id : null,
          Date.now(),
        );
        // The letters before this one were part of the same word (same shape)
        const earlier = burst && burst.word.id === (typeable ? el.id : null) ? burst.undo : [];
        if (read.action === 'label') {
          event.preventDefault();
          for (const undo of [...earlier].reverse()) undo();
          getCanvasController()?.editLabel?.(read.id, read.text);
          return;
        }
        if (read.action === 'tool') {
          // Picks the tool below; kept in mind in case a word follows
          const tools = useToolStore.getState();
          const before = { activeTool: tools.activeTool, isToolLocked: tools.isToolLocked };
          const undo = () => {
            if (key === 'm') useUIStore.getState().toggleMinimap();
            else useToolStore.setState(before);
          };
          typingBurst = { word: read.word, undo: [...earlier, undo] };
        }
      }

      // Shift+T: a table (FigJam)
      if (event.shiftKey && !mod && !event.altKey && code === 'KeyT') {
        useToolStore.getState().setTool('table');
        return;
      }

      // Tool shortcuts (only without modifiers)
      if (!mod && !event.altKey && !event.shiftKey) {
        // M: the overview map
        if (key === 'm') {
          useUIStore.getState().toggleMinimap();
          return;
        }
        // Q keeps the current drawing tool active after each shape (Excalidraw, tldraw)
        if (key === 'q') {
          useToolStore.getState().toggleToolLock();
          return;
        }
        const tool = KEY_TO_TOOL[key];
        if (tool) useToolStore.getState().setTool(tool);
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === ' ') {
        interactionManagerRef.current?.setSpacePressed(false);
      }
    };

    // Let go in another window: no keyup here to say so
    const handleBlur = () => interactionManagerRef.current?.setSpacePressed(false);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [interactionManagerRef]);
}
