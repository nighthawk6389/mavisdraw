import { describe, expect, it } from 'vitest';
import type { FrameElement, PortalElement, TextRun } from '@mavisdraw/types';
import {
  nameChange,
  nameRead,
  nameSaid,
  nameText,
  nameTextId,
  parseNameTextId,
  PORTAL_TITLE,
  portalTile,
} from '../names.js';
import { fitRuns, formatRange, textRuns } from '../richText.js';
import { parseCellTextId } from '../tableCells.js';

const base = {
  id: 'p1',
  diagramId: 'd',
  x: 100,
  y: 200,
  width: 200,
  height: 120,
  angle: 0,
  opacity: 100,
  strokeColor: '#1971c2',
  backgroundColor: 'transparent',
  boundElements: [],
  groupIds: [],
  isDeleted: false,
};
const portal = (more: Partial<PortalElement> = {}) =>
  ({
    ...base,
    type: 'portal',
    label: 'Order service',
    portalStyle: 'card',
    ...more,
  }) as PortalElement;
const frame = (more: Partial<FrameElement> = {}) =>
  ({ ...base, id: 'f1', type: 'frame', name: 'Payments team', ...more }) as FrameElement;

/** A change, made. */
const after = <T extends PortalElement | FrameElement>(
  el: T,
  change: Parameters<typeof nameChange>[1],
): T => ({ ...el, ...nameChange(el, change) }) as T;
const looks = (el: PortalElement | FrameElement) => textRuns(nameText(el));
/** Where a card's name starts. */
const TILE = portalTile(portal())!;
const NAME_X = TILE.x + TILE.size + PORTAL_TITLE.pad;

describe('names as texts', () => {
  it('has a name’s own id, which no cell has', () => {
    expect(parseNameTextId(nameTextId('p1'))).toBe('p1');
    expect(parseNameTextId('p1')).toBeNull();
    expect(parseNameTextId('t1#row:column')).toBeNull();
    expect(parseCellTextId(nameTextId('p1'))).toBeNull();
  });

  it('is in bold in a card, as its title is, and not on a badge or a frame', () => {
    expect(looks(portal())).toEqual([{ text: 'Order service', bold: true }]);
    expect(looks(portal({ portalStyle: 'expanded' }))).toEqual([
      { text: 'Order service', bold: true },
    ]);
    expect(looks(portal({ portalStyle: 'badge' }))).toEqual([{ text: 'Order service' }]);
    expect(looks(frame())).toEqual([{ text: 'Payments team' }]);
  });

  it('is where it’s drawn: in the bar of a card, above a frame, turned with its shape', () => {
    expect(nameText(portal())).toMatchObject({
      // (Beside its icon's tile, and clear of the way in)
      x: 100 + NAME_X,
      width: 200 - NAME_X - PORTAL_TITLE.pad * 2 - PORTAL_TITLE.icon,
      fontSize: 14,
      angle: 0,
    });
    expect(nameText(portal()).y).toBeCloseTo(200 + (38 - 17.5) / 2);
    expect(nameText(frame())).toMatchObject({ x: 100, y: 175, width: 200, height: 18 });
    const turned = nameText(portal({ angle: Math.PI }));
    const straight = nameText(portal());
    expect(turned.x + turned.width / 2).toBeCloseTo(400 - (straight.x + straight.width / 2));
    expect(turned.y + turned.height / 2).toBeCloseTo(520 - (200 + 19));
  });

  it('keeps only what differs from how its style has it', () => {
    const plain = nameChange(portal(), { runs: [{ text: 'Order service', bold: true }] });
    expect(plain).toEqual({});

    const light = after(portal(), { runs: undefined });
    expect(light.runs).toEqual([{ text: 'Order service', bold: false }]);
    expect(looks(light)).toEqual([{ text: 'Order service' }]);
    // …and as a badge, where that's nothing special
    expect(looks({ ...light, portalStyle: 'badge' })).toEqual([{ text: 'Order service' }]);

    const italic = after(portal(), {
      runs: formatRange(looks(portal()), { italic: true }, 0, 5),
    });
    expect(italic.runs).toEqual([{ text: 'Order', italic: true }, { text: ' service' }]);
    expect(italic.label).toBe('Order service');
    // On a badge the same name isn't in bold
    expect(looks({ ...italic, portalStyle: 'badge' })).toEqual([
      { text: 'Order', italic: true },
      { text: ' service' },
    ]);
    // And with nothing left of it, it's as it was at first
    expect(after(italic, { runs: [{ text: 'Order service', bold: true }] }).runs).toBeUndefined();
  });

  it('keeps bold on a frame, and on a badge that turns into a card', () => {
    const bold = after(frame(), { runs: [{ text: 'Payments team', bold: true }] });
    expect(bold.runs).toEqual([{ text: 'Payments team', bold: true }]);
    const badge = after(portal({ portalStyle: 'badge' }), {
      runs: [{ text: 'Order', bold: true }, { text: ' service' }],
    });
    expect(looks({ ...badge, portalStyle: 'card' })).toEqual([
      { text: 'Order service', bold: true },
    ]);
  });

  it('is in ink until it’s given a colour, and that again after', () => {
    expect(nameText(portal()).strokeColor).toBe('#1e1e1e');
    // …in white on a dark card
    expect(nameText(portal({ backgroundColor: '#1864ab' })).strokeColor).toBe('#ffffff');
    expect(nameText(frame({ strokeColor: '#868e96' })).strokeColor).toBe('#495057');

    const red = after(portal(), { strokeColor: '#e03131' });
    expect(red.strokeColor).toBe('#1971c2');
    expect(red.runs).toEqual([{ text: 'Order service', color: '#e03131' }]);
    expect(nameText(red).strokeColor).toBe('#e03131');
    // Another format leaves its colour
    const both = after(red, { runs: [{ text: 'Order service', bold: true, italic: true }] });
    expect(both.runs).toEqual([{ text: 'Order service', color: '#e03131', italic: true }]);

    expect(after(red, { strokeColor: '#1e1e1e' }).runs).toBeUndefined();
  });

  it('is written again on one line, without links in it', () => {
    const next = after(frame(), {
      text: 'Money\nin',
      runs: [{ text: 'Money', bold: true, link: 'https://example.com' }, { text: '\nin' }],
    });
    expect(next.name).toBe('Money in');
    expect(next.runs).toEqual([{ text: 'Money', bold: true }, { text: ' in' }]);
  });

  it('goes on with its format when only its words change', () => {
    const runs: TextRun[] = [{ text: 'Order', italic: true }, { text: ' service' }];
    expect(looks(portal({ label: 'Order API', runs }))).toEqual([
      { text: 'Order', italic: true, bold: true },
      { text: ' API', bold: true },
    ]);
  });

  it('is nothing worse than plain when its format is broken', () => {
    const broken = [null, { text: 3 }, 'x'] as unknown as TextRun[];
    expect(looks(frame({ runs: broken }))).toEqual([{ text: 'Payments team' }]);
    expect(looks(frame({ runs: 'x' as unknown as TextRun[] }))).toEqual([
      { text: 'Payments team' },
    ]);
    expect(nameText(frame({ name: undefined as unknown as string })).text).toBe('');
  });

  it('changes nothing for what a name hasn’t got', () => {
    expect(nameChange(portal(), { fontSize: 30, textAlign: 'center' })).toEqual({});
  });
});

describe('words cut to fit', () => {
  /** Bold letters are twice as wide. */
  const measure = (text: string, { bold }: { bold: boolean }) => text.length * (bold ? 2 : 1);

  it('keeps them whole when they fit', () => {
    const runs = [{ text: 'ab', bold: true }, { text: 'cd' }];
    expect(fitRuns(runs, 6, measure)).toEqual(runs);
  });

  it('ends them in an ellipsis that looks like the last word left', () => {
    const runs = [{ text: 'abc', bold: true }, { text: 'def' }];
    expect(fitRuns(runs, 8, measure)).toEqual([{ text: 'abc', bold: true }, { text: 'd…' }]);
    expect(fitRuns(runs, 6, measure)).toEqual([{ text: 'ab…', bold: true }]);
    expect(fitRuns([{ text: 'one two' }], 5, measure)).toEqual([{ text: 'one…' }]);
  });

  it('shows nothing when not even a letter fits', () => {
    expect(fitRuns([{ text: 'abc' }], 1, measure)).toEqual([]);
  });
});

describe('names in writing', () => {
  const said = (el: PortalElement | FrameElement) => nameSaid(el);

  it('doesn’t say that a card’s title is in bold, unless only some of it is', () => {
    expect(said(portal())).toEqual({ text: 'Order service' });
    const partly = portal({ runs: [{ text: 'Order' }, { text: ' service', bold: false }] });
    expect(said(partly).runs).toEqual([{ text: 'Order', bold: true }, { text: ' service' }]);
    const badge = portal({ portalStyle: 'badge', runs: [{ text: 'Order service', bold: true }] });
    expect(said(badge).runs).toEqual([{ text: 'Order service', bold: true }]);
  });

  it('is read back as it was', () => {
    for (const el of [
      portal(),
      portal({
        runs: [
          { text: 'Order', italic: true },
          { text: ' service', bold: false },
        ],
      }),
      portal({ portalStyle: 'badge', runs: [{ text: 'Order', bold: true }, { text: ' service' }] }),
      frame({
        runs: [
          { text: 'Payments', code: true },
          { text: ' team', bold: true },
        ],
      }),
    ]) {
      const { runs: _runs, ...bare } = el;
      expect({ ...bare, ...nameRead(bare as PortalElement, nameSaid(el)) }).toEqual(el);
    }
  });

  it('leaves a card’s title that isn’t in bold that way when nothing is said of it', () => {
    const light = portal({ runs: [{ text: 'Order service', bold: false }] });
    expect(nameRead(light, { text: 'Billing' })).toEqual({
      label: 'Billing',
      runs: [{ text: 'Billing', bold: false }],
    });
  });
});
