import type {
  LinearElement,
  MavisElement,
  Point,
  PortalElement,
  TextElement,
} from '@mavisdraw/types';
import {
  useElementsStore,
  type AlignmentType,
  type ClipboardEnvelope,
  type DistributeDirection,
  type ZOrderAction,
} from '../stores/elementsStore';
import { MIN_ZOOM } from '../components/canvas/ViewportManager';
import { useSelectionStore } from '../stores/selectionStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useUIStore } from '../stores/uiStore';
import { useLayerStore } from '../stores/layerStore';
import { getCanvasController } from '../components/canvas/canvasController';
import { unionVisualBounds } from '../components/canvas/HitTesting';
import { pick, styleFor, type StylePrefs } from '../stores/stylePrefsStore';
import { addNoteBeside, isNote } from './notes';
import {
  canTurn,
  contentsOf,
  formatRange,
  formatted,
  hasName,
  isFormatted,
  isFrame,
  isTable,
  nameText,
  rangeFormat,
  textRuns,
  withCellShapes,
  withContents,
  withoutContents,
  type Named,
  type TextFormat,
} from '@mavisdraw/math';
import { writtenChange } from './textFormat';
import { pasteCells } from './cellPaste';
import { pickedCells, type PickedCells } from './cells';
import {
  clearPicked,
  lookChange,
  lookOfCell,
  paintCells,
  removePicked,
  type CellPaint,
  type GridLook,
} from './tableEdits';
import { copiedCells, readCells } from './cellClipboard';
import { pastedText } from './pastedText';
import { deleteWithContents } from './frames';
import { giveLevel } from './levels';
import { settle } from './settle';

export { deleteWithContents, frameSelection } from './frames';
export { nestingOffered, unpack } from './nesting';
import { completeCopy } from './copiedSystems';
import { turnedAbout } from '../components/canvas/gestures/transform';
import { flipChanges, type FlipAxis } from './flip';
import { newShape, sameShape, shapeOf, sizeOfShape, type ShapeChoice } from './shapeChoice';

/**
 * Editor commands shared by keyboard shortcuts, the context menu and (later)
 * the command palette, so every entry point behaves identically.
 */

function selectedIds(): string[] {
  return Array.from(useSelectionStore.getState().selectedIds);
}

function selectedElements(): MavisElement[] {
  const elements = useElementsStore.getState().elements;
  return selectedIds()
    .map((id) => elements.get(id))
    .filter((el): el is MavisElement => !!el && !el.isDeleted);
}

function pasteAnchor(): Point | undefined {
  return getCanvasController()?.getPasteAnchor();
}

/** Serialize the selection for the system clipboard (cross-tab paste). */
export function copySelection(): ClipboardEnvelope | null {
  const ids = selectedIds();
  if (ids.length === 0) return null;
  const envelope = useElementsStore.getState().copyElements(ids);
  if (envelope) void completeCopy(envelope);
  return envelope;
}

/** Best-effort write to the async clipboard API (menus can't use copy events). */
async function writeEnvelopeToSystemClipboard(envelope: ClipboardEnvelope | null): Promise<void> {
  if (!envelope) return;
  try {
    await navigator.clipboard?.writeText(JSON.stringify(envelope));
  } catch {
    // Permission denied or unsupported: the in-app clipboard still works
  }
}

/** The cells picked in a table, as a spreadsheet or a document takes them too. */
async function writeCellsToSystemClipboard(picked: PickedCells): Promise<void> {
  const { text, html } = copiedCells(picked);
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/plain': new Blob([text], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      }),
    ]);
  } catch {
    // (No rich clipboard here: the words at least)
    await navigator.clipboard?.writeText(text).catch(() => undefined);
  }
}

export function copy(): void {
  const cells = pickedCells();
  if (cells) {
    void writeCellsToSystemClipboard(cells);
    return;
  }
  void writeEnvelopeToSystemClipboard(copySelection());
}

export function cut(): void {
  const cells = pickedCells();
  if (cells) {
    void writeCellsToSystemClipboard(cells);
    if (cells.whole) removePicked(cells, cells.whole);
    else clearPicked(cells);
    return;
  }
  const envelope = copySelection();
  if (!envelope) return;
  void writeEnvelopeToSystemClipboard(envelope);
  // What's in a frame was copied with it
  deleteWithContents();
}

/** Paste the in-app clipboard at the pointer (or viewport center). */
/** Where the last paste went, and how many came after it in the same spot. */
let lastPaste: { x: number; y: number; repeats: number } | null = null;

/**
 * Pasting again without moving goes 20 screen px further each time, so each
 * copy can be seen (it used to land exactly on the last one).
 */
function steppedAnchor(at: Point | undefined): Point | undefined {
  if (!at) return at;
  if (lastPaste && Math.abs(lastPaste.x - at.x) < 1 && Math.abs(lastPaste.y - at.y) < 1) {
    lastPaste.repeats += 1;
  } else {
    lastPaste = { x: at.x, y: at.y, repeats: 0 };
  }
  const zoom = getCanvasController()?.getViewport?.().zoom ?? 1;
  const step = (20 / Math.max(MIN_ZOOM, zoom)) * lastPaste.repeats;
  return { x: at.x + step, y: at.y + step };
}

export function pasteInternal(at: Point | undefined = pasteAnchor()): MavisElement[] {
  const diagramId = useDiagramStore.getState().activeDiagramId;
  const pasted = useElementsStore.getState().pasteElements(diagramId, steppedAnchor(at));
  if (pasted.length === 0) return pasted;
  const ids = topLevelIds(pasted);
  useSelectionStore.getState().selectMultiple(ids);
  settle(ids);
  const { elements } = useElementsStore.getState();
  return pasted.map((el) => elements.get(el.id) ?? el);
}

/** Ctrl/Cmd+Shift+V: paste exactly where the copied shapes were (Figma). */
export function pasteInPlace(): MavisElement[] {
  const diagramId = useDiagramStore.getState().activeDiagramId;
  const pasted = useElementsStore.getState().pasteElements(diagramId, undefined, { x: 0, y: 0 });
  if (pasted.length > 0) useSelectionStore.getState().selectMultiple(topLevelIds(pasted));
  return pasted;
}

/** What's on the clipboard, with its HTML when that's of use. */
async function readSystemClipboard(rich: boolean): Promise<{ text: string; html: string }> {
  const text = (await navigator.clipboard?.readText()) ?? '';
  if (!rich) return { text, html: '' };
  try {
    const [item] = await navigator.clipboard.read();
    const html = item?.types.includes('text/html') ? await item.getType('text/html') : null;
    return { text, html: html ? await html.text() : '' };
  } catch {
    return { text, html: '' };
  }
}

/** Paste from the system clipboard when allowed, falling back to the in-app clipboard. */
export async function paste(at: Point | undefined = pasteAnchor()): Promise<void> {
  try {
    const picked = pickedCells();
    const { text, html } = await readSystemClipboard(!!picked);
    const envelope = text ? parseClipboardEnvelope(text) : null;
    if (picked && !envelope) {
      const cells = readCells(text, html, { one: true });
      if (cells || text.trim()) pasteCells(picked, cells ?? [[pastedText(text, html)]]);
      return;
    }
    if (envelope) useElementsStore.getState().setClipboardFromEnvelope(envelope);
  } catch {
    // Reading the clipboard needs permission; the in-app clipboard is fine
    // (but has only shapes: nothing for a table's cells)
    if (pickedCells()) return;
  }
  pasteInternal(at);
}

export function parseClipboardEnvelope(text: string): ClipboardEnvelope | null {
  if (!text.includes('mavisdraw-clipboard')) return null;
  try {
    const parsed = JSON.parse(text) as Partial<ClipboardEnvelope>;
    if (parsed.type === 'mavisdraw-clipboard' && Array.isArray(parsed.elements)) {
      return parsed as ClipboardEnvelope;
    }
  } catch {
    // Not ours
  }
  return null;
}

/** Labels go with their shape, and what's in a frame with it: not selected separately. */
function topLevelIds(elements: MavisElement[]): string[] {
  const ids = new Set(elements.map((el) => el.id));
  return withoutContents(
    elements.filter((el) => !(el.type === 'text' && el.containerId && ids.has(el.containerId))),
  ).map((el) => el.id);
}

export function duplicate(): void {
  const ids = selectedIds();
  if (ids.length === 0) return;
  const created = useElementsStore.getState().duplicateElements(ids);
  if (created.length > 0) useSelectionStore.getState().selectMultiple(topLevelIds(created));
}

/** Gap left between the selection and a copy placed beside it (Alt+Arrow). */
export const DUPLICATE_BESIDE_GAP = 40;

/**
 * Alt+Arrow (Miro): copy the selection and put the copy right next to it in
 * that direction — the fast way to lay out a row or column of services.
 */
export function duplicateBeside(direction: { x: -1 | 0 | 1; y: -1 | 0 | 1 }): void {
  const ids = selectedIds();
  const elements = selectedElements();
  if (ids.length === 0 || elements.length === 0) return;
  const bounds = unionVisualBounds(elements);
  if (!bounds) return;
  const offset = {
    x: direction.x * (bounds.width + DUPLICATE_BESIDE_GAP),
    y: direction.y * (bounds.height + DUPLICATE_BESIDE_GAP),
  };
  const created = useElementsStore.getState().duplicateElements(ids, offset);
  if (created.length > 0) useSelectionStore.getState().selectMultiple(topLevelIds(created));
  getCanvasController()?.invalidate();
}

/** Where a connector turns (see `elbowTurns`), told from its other end. */
const turnsBack = (turns: readonly number[]) =>
  turns.map((t, i) => (i % 2 === 0 ? 1 - t : t)).reverse();

/**
 * Reverse the selected connectors: they run the other way, between the same
 * shapes, with their arrowheads and label staying where they point. One
 * undo step. False when no connector is selected.
 */
export function reverseConnectors(): boolean {
  const connectors = selectedElements().filter(
    (el): el is LinearElement => (el.type === 'arrow' || el.type === 'line') && !el.isLocked,
  );
  if (connectors.length === 0) return false;
  const store = useElementsStore.getState();
  store.pushHistory();
  store.updateElementsSilent(
    connectors.map((c) => ({
      id: c.id,
      changes: {
        points: [...c.points].reverse(),
        startBinding: c.endBinding,
        endBinding: c.startBinding,
        startArrowhead: c.endArrowhead,
        endArrowhead: c.startArrowhead,
        ...(c.labelPosition !== undefined ? { labelPosition: 1 - c.labelPosition } : {}),
        ...(canTurn(c.elbowTurns) ? { elbowTurns: turnsBack(c.elbowTurns) } : {}),
      } as Partial<MavisElement>,
    })),
  );
  getCanvasController()?.invalidate();
  return true;
}

/** Shapes Ctrl/Cmd+Arrow adds the next step of a flow from. */
const FLOW_SHAPES = new Set(['rectangle', 'ellipse', 'diamond', 'triangle', 'cylinder', 'queue']);
/** Room between a shape and the next one added from it. */
const FLOW_GAP = 80;

/**
 * Ctrl/Cmd+Arrow (Excalidraw's flowchart keys): the next step of a flow.
 * A shape like the selected one, beside it that way, joined to it by a
 * connector, and selected so its label can be typed straight away. Another
 * press the same way goes alongside the last rather than on top of it.
 * `sourceId`: from that shape instead (a click on one of its hover arrows),
 * whatever is selected. False when there isn't one shape to add from.
 */
export function addConnectedShape(
  direction: { x: -1 | 0 | 1; y: -1 | 0 | 1 },
  sourceId?: string,
): boolean {
  const given = sourceId ? useElementsStore.getState().elements.get(sourceId) : undefined;
  const [source] = sourceId ? (given && !given.isDeleted ? [given] : []) : selectedElements();
  if (!sourceId && selectedIds().length !== 1) return false;
  if (!source || source.isLocked) return false;
  // (From a nested system: another one, with a diagram of its own)
  if (!FLOW_SHAPES.has(source.type) && source.type !== 'portal') return false;
  // From a sticky note: another note, on its own
  if (isNote(source)) return addNoteBeside(source.id, direction) !== null;
  const store = useElementsStore.getState();
  const { width, height } = source;
  const base = {
    x: source.x + direction.x * (width + FLOW_GAP),
    y: source.y + direction.y * (height + FLOW_GAP),
  };
  // Clear of what's there: alongside, one side then the other, further each time
  const others = Array.from(store.elements.values()).filter(
    (e) =>
      !e.isDeleted &&
      e.diagramId === source.diagramId &&
      e.type !== 'text' &&
      e.type !== 'arrow' &&
      e.type !== 'line' &&
      !isFrame(e),
  );
  const free = (x: number, y: number) =>
    !others.some(
      (e) => x < e.x + e.width && e.x < x + width && y < e.y + e.height && e.y < y + height,
    );
  let at = base;
  for (let i = 1; i <= 8 && !free(at.x, at.y); i++) {
    const k = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
    at =
      direction.x !== 0
        ? { x: base.x, y: base.y + k * (height + FLOW_GAP / 2) }
        : { x: base.x + k * (width + FLOW_GAP / 2), y: base.y };
  }

  const shape = store.createElement(source.type, source.diagramId, at.x, at.y, width, height);
  // Looks like the one it follows
  Object.assign(shape, {
    strokeColor: source.strokeColor,
    backgroundColor: source.backgroundColor,
    fillStyle: source.fillStyle,
    strokeWidth: source.strokeWidth,
    strokeStyle: source.strokeStyle,
    roughness: source.roughness,
    opacity: source.opacity,
    ...('roundness' in source ? { roundness: (source as { roundness?: number }).roundness } : {}),
    ...('stencil' in source ? { stencil: (source as { stencil?: string }).stencil } : {}),
    ...(source.type === 'portal' ? { portalStyle: (source as PortalElement).portalStyle } : {}),
  });
  const from = { x: source.x + width / 2, y: source.y + height / 2 };
  const to = { x: at.x + width / 2, y: at.y + height / 2 };
  const arrow = store.createElement('arrow', source.diagramId, from.x, from.y, 1, 1);
  (arrow as { points: [number, number][] }).points = [
    [0, 0],
    [to.x - from.x, to.y - from.y],
  ];

  store.beginHistoryBatch();
  try {
    store.addElement(shape);
    if (shape.type === 'portal') giveLevel(shape as PortalElement);
    store.addElement(arrow);
    // Bound, its ends go onto the outlines facing each other
    store.bindArrow(arrow.id, 'start', source.id, 4);
    store.bindArrow(arrow.id, 'end', shape.id, 4);
  } finally {
    store.endHistoryBatch();
  }
  useSelectionStore.getState().selectMade(shape.id);
  const controller = getCanvasController();
  controller?.reveal?.({ x: at.x, y: at.y, width, height });
  controller?.invalidate();
  return true;
}

/**
 * Give a connector's loose end a shape (picked where it was let go): beside
 * the end, its facing side on it, the end attached, styled like the shape
 * the connector leaves, selected so its label can be typed. An undo step
 * of its own (undone, the connector is loose again). False when the
 * connector isn't loose.
 */
export function shapeAtConnectorEnd(connectorId: string, choice: ShapeChoice): boolean {
  const store = useElementsStore.getState();
  const c = store.elements.get(connectorId) as LinearElement | undefined;
  if (!c || c.isDeleted || c.endBinding || c.points.length < 2) return false;
  const source = c.startBinding ? store.elements.get(c.startBinding.elementId) : undefined;
  const size =
    source && FLOW_SHAPES.has(source.type) && sameShape(shapeOf(source), choice)
      ? { width: source.width, height: source.height }
      : sizeOfShape(choice);
  const last = c.points[c.points.length - 1];
  const before = c.points[c.points.length - 2];
  const end = { x: c.x + last[0], y: c.y + last[1] };
  const dx = last[0] - before[0];
  const dy = last[1] - before[1];
  // The side facing the connector sits on its end
  const centre =
    Math.abs(dx) >= Math.abs(dy)
      ? { x: end.x + Math.sign(dx || 1) * (size.width / 2), y: end.y }
      : { x: end.x, y: end.y + Math.sign(dy || 1) * (size.height / 2) };
  const shape = newShape(
    choice,
    c.diagramId,
    centre.x - size.width / 2,
    centre.y - size.height / 2,
    size.width,
    size.height,
  );
  if (source && FLOW_SHAPES.has(source.type)) {
    Object.assign(shape, {
      strokeColor: source.strokeColor,
      backgroundColor: source.backgroundColor,
      fillStyle: source.fillStyle,
      strokeWidth: source.strokeWidth,
      strokeStyle: source.strokeStyle,
      roughness: source.roughness,
    });
  }
  store.beginHistoryBatch();
  try {
    store.addElement(shape);
    store.bindArrow(c.id, 'end', shape.id, 0);
  } finally {
    store.endHistoryBatch();
  }
  useSelectionStore.getState().selectMade(shape.id);
  const controller = getCanvasController();
  controller?.reveal?.({ x: shape.x, y: shape.y, width: shape.width, height: shape.height });
  controller?.invalidate();
  return true;
}

/** Shift+H / Shift+V: mirror the selection (one undo step; connectors stay attached). */
export function flip(axis: FlipAxis): void {
  // A frame stays put, and what's in it is mirrored inside it; a table takes
  // what's in its cells along as it is
  const { elements } = useElementsStore.getState();
  const ids = withContents(elements, selectedIds(), { moving: true });
  const tables = ids.filter((id) => isTable(elements.get(id)));
  const inCells = new Map(
    tables.flatMap((id) => {
      const { elements: shown } = useElementsStore.getState();
      return contentsOf(elements.get(id)!, shown.values()).map((el) => [el.id, id] as const);
    }),
  );
  const updates = flipChanges(
    ids.filter((id) => !inCells.has(id)).flatMap((id) => elements.get(id) ?? []),
    axis,
    unionVisualBounds(selectedElements().filter((el) => !el.isLocked)),
  );
  const flipped = new Map(updates.map((u) => [u.id, u.changes]));
  for (const [id, table] of inCells) {
    const [el, was, now] = [elements.get(id)!, elements.get(table)!, flipped.get(table)];
    if (!now || el.isLocked) continue;
    // (One that's turned leans the other way now, and they do with it)
    const { x = was.x, y = was.y, angle = 0 } = now;
    const middle = { x: was.x + was.width / 2, y: was.y + was.height / 2 };
    const turned = turnedAbout(el, middle, angle - (was.angle ?? 0));
    const [dx, dy] = [x - was.x, y - was.y];
    updates.push({
      id,
      changes: { ...turned, x: (turned.x ?? el.x) + dx, y: (turned.y ?? el.y) + dy },
    });
  }
  if (updates.length === 0) return;
  const store = useElementsStore.getState();
  store.pushHistory();
  store.updateElementsSilent(updates);
  getCanvasController()?.invalidate();
}

/** The style Ctrl/Cmd+Alt+C copied (this tab). */
let copiedStyle: StylePrefs | null = null;
/** Bold, italic…, when all of its text is, or none of it has a format. Not its links. */
let copiedFormat: Omit<TextFormat, 'link'> | null = null;
/** Whether it was a name in bold, or one that isn't; null: not a name. */
let copiedTitle: boolean | null = null;

/** The lines, stripes and room in its cells of a table it was copied from. */
let copiedGrid: GridLook | null = null;
/** A cell's look, when it was copied from one. */
let copiedCell: CellPaint | null = null;

function labelOf(el: MavisElement): TextElement | undefined {
  const elements = useElementsStore.getState().elements;
  for (const b of el.boundElements) {
    const text = b.type === 'text' ? elements.get(b.id) : undefined;
    if (text && !text.isDeleted) return text as TextElement;
  }
  return undefined;
}

/**
 * Ctrl/Cmd+Alt+C (Excalidraw, Figma): remember the first selected thing's
 * look, its label's font included. False when nothing is selected.
 */
export function copyStyle(): boolean {
  const source = selectedElements().find((el) => !(el.type === 'text' && el.containerId));
  if (!source) return false;
  copiedGrid = isTable(source)
    ? { lines: source.lines, striped: source.striped, compact: source.compact }
    : null;
  const style = pick(source as unknown as Record<string, unknown>);
  // Of a cell, when that's picked
  const cells = pickedCells();
  copiedCell = cells && lookOfCell(cells);
  if (cells && copiedCell) {
    const { backgroundColor, fontSize, fontFamily } = copiedCell.look;
    copiedStyle = {
      ...pick({ fontSize: fontSize ?? cells.table.fontSize }),
      ...pick({ fontFamily: fontFamily ?? cells.table.fontFamily }),
      ...(backgroundColor ? { backgroundColor, fillStyle: 'solid' as const } : {}),
    };
    copiedFormat = copiedCell.format;
    return true;
  }
  // A note has no outline: a shape given its look keeps its own
  if (isNote(source)) {
    delete style.strokeColor;
    delete style.strokeWidth;
    delete style.strokeStyle;
  }
  const label = labelOf(source);
  if (label) {
    style.fontFamily = label.fontFamily;
    style.fontSize = label.fontSize;
  }
  copiedStyle = style;
  const words = source.type === 'text' ? source : hasName(source) ? nameText(source) : label;
  copiedFormat = null;
  copiedTitle = null;
  if (words?.text.trim()) {
    const { link: _link, ...look } = rangeFormat(textRuns(words));
    if (Object.values(look).some(Boolean) || !isFormatted(words)) copiedFormat = look;
    if (hasName(source) && copiedFormat) {
      copiedTitle = look.bold;
      // (A card's title is in bold by itself: nothing for another shape's words)
      copiedFormat = { ...look, bold: look.bold && !usuallyBold(source) };
    }
  }
  return true;
}

const usuallyBold = (el: Named): boolean =>
  rangeFormat(textRuns(nameText({ ...el, runs: undefined }))).bold;

/** A name in the copied format; in bold where its style has it so, unless a name was copied. */
function namedAs(el: Named, format: Omit<TextFormat, 'link'>) {
  const name = nameText(el);
  const look = { ...format, bold: copiedTitle ?? (format.bold || usuallyBold(el)) };
  const changes = writtenChange(name, formatted(formatRange(textRuns(name), look)));
  return { id: name.id, changes: changes as Partial<MavisElement> };
}

/**
 * Ctrl/Cmd+Alt+V: give the selection the copied look, as far as it applies
 * (no fill on connectors; the font goes to text and to shapes' labels).
 * One undo step.
 */
export function pasteStyle(): void {
  const style = copiedStyle;
  if (!style) return;
  const cells = pickedCells();
  if (cells) {
    const { backgroundColor, fillStyle, fontSize, fontFamily } = style;
    const filled = backgroundColor !== 'transparent' && fillStyle !== 'none';
    const look = { ...(filled ? { backgroundColor } : {}), fontSize, fontFamily };
    paintCells(cells, copiedCell ?? { look, format: copiedFormat });
    return;
  }
  const font: StylePrefs = { fontFamily: style.fontFamily, fontSize: style.fontSize };
  const updates: { id: string; changes: Partial<MavisElement> }[] = [];
  const done = new Set<string>();
  const add = (el: MavisElement, changes: StylePrefs) => {
    if (done.has(el.id) || el.isLocked) return;
    const written =
      el.type === 'text' && copiedFormat && el.text.trim()
        ? writtenChange(el, formatted(formatRange(textRuns(el), copiedFormat)))
        : {};
    const all = { ...changes, ...written } as Partial<MavisElement>;
    if (Object.keys(all).length === 0) return;
    done.add(el.id);
    updates.push({ id: el.id, changes: all });
  };
  for (const el of selectedElements()) {
    const isLabel = el.type === 'text' && !!el.containerId;
    const { backgroundColor, fillStyle, opacity } = style;
    add(
      el,
      isLabel
        ? pick(font as Record<string, unknown>)
        : isNote(el)
          ? // Paper stays paper: a colour, no outline
            pick({
              opacity,
              ...(backgroundColor !== 'transparent' && fillStyle !== 'none'
                ? { backgroundColor }
                : {}),
            })
          : {
              ...styleFor(el.type, style),
              ...(isTable(el) && copiedGrid ? lookChange(el, copiedGrid) : null),
            },
    );
    const label = labelOf(el);
    if (label) add(label, pick(font as Record<string, unknown>));
    if (hasName(el) && !el.isLocked && copiedFormat) updates.push(namedAs(el, copiedFormat));
  }
  if (updates.length === 0) return;
  const store = useElementsStore.getState();
  store.pushHistory();
  store.updateElementsSilent(updates);
  getCanvasController()?.invalidate();
}

export function deleteSelection(): void {
  const ids = selectedIds();
  if (ids.length === 0) return;
  const store = useElementsStore.getState();
  store.deleteElements(withCellShapes(store.elements, ids));
  useSelectionStore.getState().clearSelection();
}

/**
 * Everything you could click on: not what's on hidden or locked layers, and
 * not locked shapes (Excalidraw). Ctrl/Cmd+A then Delete deleted shapes on
 * hidden layers, and one locked shape took the handles off everything.
 */
export function selectAll(): void {
  const diagramId = useDiagramStore.getState().activeDiagramId;
  const layers = useLayerStore.getState().layers;
  const known = new Set(layers.map((l) => l.id));
  const offLimits = new Set(layers.filter((l) => !l.isVisible || l.isLocked).map((l) => l.id));
  const ids: string[] = [];
  for (const el of useElementsStore.getState().elements.values()) {
    if (el.isDeleted || el.diagramId !== diagramId || el.isLocked) continue;
    if (known.has(el.layerId) && offLimits.has(el.layerId)) continue;
    if (el.type === 'text' && el.containerId) continue;
    ids.push(el.id);
  }
  useSelectionStore.getState().selectAll(ids);
}

/** Line the selection up (whole groups move as one; connectors follow). */
export function align(alignment: AlignmentType): void {
  const ids = selectedIds();
  if (ids.length >= 2) useElementsStore.getState().alignElements(ids, alignment);
}

/** Equal gaps between the selected shapes (three or more). */
export function distribute(direction: DistributeDirection): void {
  const ids = selectedIds();
  if (ids.length >= 3) useElementsStore.getState().distributeElements(ids, direction);
}

/** Figma's shortcuts (Alt+letter, by key position, so any layout works). */
export const ALIGN_SHORTCUTS: {
  code: string;
  alignment: AlignmentType;
  label: string;
  keys: string;
}[] = [
  { code: 'KeyA', alignment: 'left', label: 'Align left', keys: 'Alt+A' },
  {
    code: 'KeyH',
    alignment: 'center-horizontal',
    label: 'Align centres (horizontally)',
    keys: 'Alt+H',
  },
  { code: 'KeyD', alignment: 'right', label: 'Align right', keys: 'Alt+D' },
  { code: 'KeyW', alignment: 'top', label: 'Align top', keys: 'Alt+W' },
  {
    code: 'KeyV',
    alignment: 'center-vertical',
    label: 'Align middles (vertically)',
    keys: 'Alt+V',
  },
  { code: 'KeyS', alignment: 'bottom', label: 'Align bottom', keys: 'Alt+S' },
];

export function reorder(action: ZOrderAction): void {
  useElementsStore.getState().reorderElements(selectedIds(), action);
}

export function group(): void {
  const ids = selectedIds();
  if (ids.length >= 2) useElementsStore.getState().groupElements(ids);
}

export function ungroup(): void {
  const ids = selectedIds();
  if (ids.length > 0) useElementsStore.getState().ungroupElements(ids);
}

export function isSelectionLocked(): boolean {
  const els = selectedElements();
  return els.length > 0 && els.every((el) => el.isLocked);
}

export function toggleLock(): void {
  const ids = selectedIds();
  if (ids.length === 0) return;
  useElementsStore.getState().setElementsLocked(ids, !isSelectionLocked());
}

export function canGroup(): boolean {
  return selectedIds().length >= 2;
}

export function canUngroup(): boolean {
  return selectedElements().some((el) => el.groupIds.length > 0);
}

export async function copySelectionAsPng(): Promise<boolean> {
  const els = selectedElements();
  const diagramId = useDiagramStore.getState().activeDiagramId;
  const elements = useElementsStore.getState().elements;
  // Labels of selected shapes, and what's in selected frames, are part of the picture
  const ids = new Set(
    withContents(
      elements,
      els.map((e) => e.id),
    ),
  );
  for (const id of Array.from(ids)) {
    for (const b of elements.get(id)?.boundElements ?? []) if (b.type === 'text') ids.add(b.id);
  }
  const toRender =
    els.length > 0
      ? Array.from(ids)
          .map((id) => elements.get(id))
          .filter((el): el is MavisElement => !!el && !el.isDeleted)
      : Array.from(elements.values()).filter((el) => el.diagramId === diagramId && !el.isDeleted);
  if (toRender.length === 0) return false;
  const { copyElementsAsPng } = await import('../utils/exportImage');
  return copyElementsAsPng(toRender, useUIStore.getState().renderMode);
}

export function zoomToFit(): void {
  getCanvasController()?.zoomToFit();
}

/** What's selected in view, if it isn't: the view moves (and zooms out) only as far as it must. */
export function revealSelection(): void {
  const { elements } = useElementsStore.getState();
  const bounds = unionVisualBounds(
    selectedIds().flatMap((id) => {
      const el = elements.get(id);
      return el && !el.isDeleted ? [el] : [];
    }),
  );
  if (bounds) getCanvasController()?.reveal?.(bounds);
}

export function zoomToSelection(): void {
  getCanvasController()?.zoomToSelection();
}

/**
 * Auto-arrange the selection (2+ shapes) or the whole diagram along its
 * connections, as one undoable step.
 */
export async function tidyUp(): Promise<void> {
  const { tidyUpDiagram } = await import('../layout/autoLayout');
  const diagramId = useDiagramStore.getState().activeDiagramId;
  const ids = selectedIds();
  // Several shapes, or a frame (what's in it), rather than the whole diagram
  const { elements } = useElementsStore.getState();
  const some = ids.length >= 2 || isFrame(elements.get(ids[0]));
  const changed = await tidyUpDiagram(
    diagramId,
    some ? new Set(withContents(elements, ids)) : undefined,
  );
  if (changed) {
    getCanvasController()?.invalidate();
    if (!some) getCanvasController()?.zoomToFit();
  }
}
