import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';
import { addNextArrow } from './helpers/canvas';
import { keepStylePanelOpen } from './helpers/stylePanel';

type El = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  points?: [number, number][];
  startBinding?: { elementId: string } | null;
  endBinding?: { elementId: string } | null;
};
const elements = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }).__MAVISDRAW__
      .getActiveElements()
      .filter((e) => e.type !== 'text'),
  );

async function canvasBox(page: Page) {
  return (await page.locator('canvas').nth(1).boundingBox())!;
}

async function drag(page: Page, from: [number, number], to: [number, number]) {
  const b = await canvasBox(page);
  await page.mouse.move(b.x + from[0], b.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(b.x + to[0], b.y + to[1], { steps: 8 });
  await page.mouse.up();
}

test.describe('Connectors', () => {
  test.beforeEach(async ({ page }) => {
    await keepStylePanelOpen(page);
    await mockAuthAndOpenEditor(page);
  });

  test('an arrow drawn from one box into the middle of another joins them, and follows them', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [260, 180]);
    await page.keyboard.press('r');
    await drag(page, [500, 100], [660, 180]);
    const [a, b] = await elements(page);

    await page.keyboard.press('a');
    await drag(page, [180, 140], [580, 140]);
    const arrow = (await elements(page)).find((e) => e.type === 'arrow')!;
    expect(arrow.startBinding?.elementId).toBe(a.id);
    expect(arrow.endBinding?.elementId).toBe(b.id);
    // Its ends sit on the outlines, not in the middles
    const end = arrow.points!.at(-1)!;
    expect(arrow.x + end[0]).toBeCloseTo(500, 0);

    // Moving B takes the arrow's end with it
    await page.keyboard.press('Escape');
    await drag(page, [580, 170], [580, 370]);
    const moved = (await elements(page)).find((e) => e.type === 'arrow')!;
    const movedEnd = moved.points!.at(-1)!;
    expect(moved.y + movedEnd[1]).toBeGreaterThan(250);
  });

  test('deleting a box takes its connectors with it; undo brings both back', async ({ page }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [260, 180]);
    await page.keyboard.press('r');
    await drag(page, [500, 100], [660, 180]);
    await page.keyboard.press('a');
    await drag(page, [180, 140], [580, 140]);
    expect((await elements(page)).map((e) => e.type).sort()).toEqual([
      'arrow',
      'rectangle',
      'rectangle',
    ]);

    // Select B and delete it: no arrow is left pointing at nothing
    await page.keyboard.press('Escape');
    const b = await canvasBox(page);
    await page.mouse.click(b.x + 640, b.y + 170);
    await page.keyboard.press('Delete');
    expect((await elements(page)).map((e) => e.type)).toEqual(['rectangle']);

    await page.keyboard.press('Control+z');
    expect((await elements(page)).map((e) => e.type).sort()).toEqual([
      'arrow',
      'rectangle',
      'rectangle',
    ]);
  });

  test('grabbing a box by the middle of its edge moves it; the dot just outside draws a connector', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [260, 180]);
    await page.keyboard.press('Escape');
    const [box] = await elements(page);

    // The bottom edge, right at its middle
    await drag(page, [180, 180], [180, 280]);
    let all = await elements(page);
    expect(all).toHaveLength(1);
    expect(all[0].y).toBe(box.y + 100);

    // The dot 14px below that edge starts a connector
    await page.keyboard.press('Escape');
    const b = await canvasBox(page);
    await page.mouse.move(b.x + 180, b.y + 330);
    await drag(page, [180, 280 + 14], [180, 420]);
    all = await elements(page);
    expect(all.map((e) => e.type).sort()).toEqual(['arrow', 'rectangle']);
    expect(all.find((e) => e.type === 'arrow')!.startBinding?.elementId).toBe(box.id);
  });

  test('clicking point to point draws a connector with bends; double-click ends it', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [220, 180]);
    await page.keyboard.press('r');
    await drag(page, [520, 300], [640, 380]);
    const b = await canvasBox(page);
    await page.keyboard.press('a');
    await page.mouse.click(b.x + 160, b.y + 140);
    await page.mouse.click(b.x + 400, b.y + 140);
    await page.mouse.move(b.x + 500, b.y + 260, { steps: 4 });
    await page.mouse.dblclick(b.x + 580, b.y + 340);
    const all = await elements(page);
    const arrow = all.find((e) => e.type === 'arrow')!;
    expect(arrow.points).toHaveLength(3);
    const [box1, box2] = all.filter((e) => e.type === 'rectangle');
    expect(arrow.startBinding?.elementId).toBe(box1.id);
    expect(arrow.endBinding?.elementId).toBe(box2.id);
    // The double-click didn't start text, and the arrow is selected
    await expect(page.getByTestId('text-editor-frame')).toHaveCount(0);
    expect(
      await page.evaluate(() =>
        (
          window as unknown as { __MAVISDRAW__: { getSelectedIds: () => string[] } }
        ).__MAVISDRAW__.getSelectedIds(),
      ),
    ).toEqual([arrow.id]);
  });

  test('Escape ends a connector drawn by clicking, keeping its points', async ({ page }) => {
    const b = await canvasBox(page);
    await page.keyboard.press('l');
    await page.mouse.click(b.x + 100, b.y + 100);
    await page.mouse.click(b.x + 300, b.y + 100);
    await page.mouse.move(b.x + 300, b.y + 300, { steps: 4 });
    await page.keyboard.press('Escape');
    const [line] = await elements(page);
    expect(line.type).toBe('line');
    expect(line.points).toHaveLength(2);
    expect(line.width).toBeCloseTo(200);
  });

  test('picking another tool ends a connector drawn by clicking, keeping its points', async ({
    page,
  }) => {
    const b = await canvasBox(page);
    await page.keyboard.press('l');
    await page.mouse.click(b.x + 100, b.y + 100);
    await page.mouse.click(b.x + 300, b.y + 100);
    await page.mouse.move(b.x + 300, b.y + 300, { steps: 4 });
    // The rectangle tool, mid-connector: the connector ends where it was clicked
    await page.keyboard.press('r');
    const [line] = await elements(page);
    expect(line.type).toBe('line');
    expect(line.points).toHaveLength(2);
    // …and the next drag draws a rectangle, not another point
    await page.mouse.move(b.x + 120, b.y + 200);
    await page.mouse.down();
    await page.mouse.move(b.x + 220, b.y + 280, { steps: 4 });
    await page.mouse.up();
    expect((await elements(page)).map((e) => e.type).sort()).toEqual(['line', 'rectangle']);
  });

  test('a connector dragged from a connection dot keeps that side as the shapes move', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [220, 160]); // A: right middle at (220, 130)
    await page.keyboard.press('r');
    await drag(page, [400, 300], [520, 360]); // B: top middle at (460, 300)
    await page.keyboard.press('Escape');
    const b = await canvasBox(page);
    // Hover by A's right side, press its dot (just outside), drag onto B's top dot
    await page.mouse.move(b.x + 224, b.y + 130);
    await page.mouse.move(b.x + 234, b.y + 130, { steps: 2 });
    await page.mouse.down();
    await page.mouse.move(b.x + 350, b.y + 220, { steps: 6 });
    await page.mouse.move(b.x + 460, b.y + 286, { steps: 6 });
    await page.mouse.up();
    const arrow = (await elements(page)).find((e) => e.type === 'arrow')! as El & {
      startBinding: { anchor?: [number, number] } | null;
      endBinding: { anchor?: [number, number] } | null;
    };
    expect(arrow.startBinding?.anchor).toEqual([1, 0.5]);
    expect(arrow.endBinding?.anchor).toEqual([0.5, 0]);

    // Move A down, still left of B: the connector still leaves A's right side
    await page.keyboard.press('Escape');
    await drag(page, [160, 110], [160, 510]);
    const startOf = async () => {
      const all = await elements(page);
      const boxA = all.find(
        (e) => e.type === 'rectangle' && e.id === arrow.startBinding?.elementId,
      )!;
      const moved = all.find((e) => e.type === 'arrow')!;
      const start = moved.points![0];
      return { boxA, at: [moved.x + start[0], moved.y + start[1]] };
    };
    let { boxA, at } = await startOf();
    expect(at[0]).toBeCloseTo(boxA.x + boxA.width);
    expect(at[1]).toBeCloseTo(boxA.y + boxA.height / 2);

    // Past B to its right: leaving from the right would cut back across A,
    // so it leaves from the side facing B, until A moves back
    await drag(page, [160, 510], [700, 510]);
    ({ boxA, at } = await startOf());
    expect(at[0]).toBeLessThan(boxA.x + boxA.width - 1);
    await drag(page, [700, 510], [160, 510]);
    ({ boxA, at } = await startOf());
    expect(at[0]).toBeCloseTo(boxA.x + boxA.width);
    expect(at[1]).toBeCloseTo(boxA.y + boxA.height / 2);
  });

  test('an arrow stays on the spot of the outline it’s dropped at; dropped in the middle, it follows the facing side', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [260, 180]); // A
    await page.keyboard.press('r');
    await drag(page, [500, 100], [660, 260]); // B
    const [a, b] = await elements(page);
    const box = await canvasBox(page);
    const arrowEnd = async () => {
      const arrow = (await elements(page)).find((e) => e.type === 'arrow')!;
      const end = arrow.points!.at(-1)!;
      return { x: Math.round(arrow.x + end[0]), y: Math.round(arrow.y + end[1]) };
    };

    // Near the top of B's left side: drawn on the outline there already, before letting go
    await page.keyboard.press('a');
    await page.mouse.move(box.x + 180, box.y + 140);
    await page.mouse.down();
    await page.mouse.move(box.x + 485, box.y + 120, { steps: 6 });
    const target = await page.evaluate(() =>
      (
        window as unknown as { __MAVISDRAW__: { getSnapTarget: () => unknown } }
      ).__MAVISDRAW__.getSnapTarget(),
    );
    expect(target).toMatchObject({ id: b.id, pin: { x: 500, y: 120 } });
    await page.mouse.up();
    expect(await arrowEnd()).toEqual({ x: 500, y: 120 });

    // B moved to the far side of A: still on that spot of B
    await page.keyboard.press('Escape');
    await drag(page, [580, 257], [580, 457]);
    expect(await arrowEnd()).toEqual({ x: 500, y: 320 });

    // Dropped in the middle of B, the end goes with the side that faces A
    await page.keyboard.press('Escape');
    await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+z`);
    await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+z`);
    await page.keyboard.press('a');
    await drag(page, [180, 140], [580, 180]);
    const loose = (await elements(page)).find((e) => e.type === 'arrow')!;
    expect(loose.endBinding).toEqual({ elementId: b.id, gap: 0 });
    expect(loose.startBinding).toEqual({ elementId: a.id, gap: 0 });
    expect((await arrowEnd()).x).toBe(500);
  });

  test('an elbow connector goes around a shape in its way, and straight again once it’s moved', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [220, 160]); // A
    await page.keyboard.press('r');
    await drag(page, [600, 100], [720, 160]); // B
    await page.keyboard.press('r');
    await drag(page, [340, 70], [460, 190]); // C, between them
    await page.keyboard.press('a');
    await drag(page, [160, 130], [660, 130]);
    await page.keyboard.press('Escape');
    const b = await canvasBox(page);
    await page.mouse.click(b.x + 280, b.y + 130, { button: 'right' });
    await page.getByRole('menuitemcheckbox', { name: /Elbow connector/ }).click();
    await page.keyboard.press('Escape');

    // The route the canvas draws, in canvas coordinates
    const route = () =>
      page.evaluate(async () => {
        const { useElementsStore } = await import('/src/stores/elementsStore.ts');
        const { computeElbowPoints } = await import('/src/components/canvas/HitTesting.ts');
        const map = new Map(useElementsStore.getState().elements);
        const arrow = Array.from(map.values()).find((e) => e.type === 'arrow' && !e.isDeleted)!;
        return computeElbowPoints(arrow as never, map).map(([x, y]) => [arrow.x + x, arrow.y + y]);
      });
    const middle = (await elements(page)).find(
      (e) => e.type === 'rectangle' && e.x > 300 && e.x < 400,
    )!;
    const through = (points: number[][], box: El) =>
      points.some((p, i) => {
        const q = points[i + 1];
        if (!q) return false;
        const inX = (x: number) => x > box.x && x < box.x + box.width;
        const inY = (y: number) => y > box.y && y < box.y + box.height;
        return p[1] === q[1]
          ? inY(p[1]) && Math.max(p[0], q[0]) > box.x && Math.min(p[0], q[0]) < box.x + box.width
          : inX(p[0]) && Math.max(p[1], q[1]) > box.y && Math.min(p[1], q[1]) < box.y + box.height;
      });
    const around = await route();
    expect(around.length).toBeGreaterThan(2);
    expect(through(around, middle)).toBe(false);

    // C moved out of the way: straight across between A and B
    await drag(page, [400, 175], [400, 475]);
    await expect.poll(async () => (await route()).length).toBe(2);
  });

  test('a right-angled connector bent by hand stays square as its boxes and its end are dragged', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [220, 160]); // A
    await page.keyboard.press('r');
    await drag(page, [500, 300], [620, 360]); // B
    await page.keyboard.press('a');
    await drag(page, [160, 130], [560, 330]);
    await page.keyboard.press('Escape');
    const b = await canvasBox(page);
    await page.mouse.click(b.x + 260, b.y + 180, { button: 'right' });
    await page.getByRole('menuitemcheckbox', { name: /Elbow connector/ }).click();
    // Its middle leg, put further left
    await drag(page, [360, 230], [300, 230]);
    await page.keyboard.press('Escape');

    const route = async () => {
      const arrow = (await elements(page)).find((e) => e.type === 'arrow')!;
      return arrow.points!.map(([x, y]) => [Math.round(arrow.x + x), Math.round(arrow.y + y)]);
    };
    const square = (points: number[][]) =>
      points.slice(1).every(([x, y], i) => x === points[i][0] || y === points[i][1]);
    const bent = await route();
    expect(bent).toHaveLength(4);
    const leg = bent[1][0];

    // B dragged down and right: the leg stays, its last stretch follows
    await drag(page, [520, 350], [560, 440]);
    const moved = await route();
    expect(square(moved)).toBe(true);
    expect(moved[1]).toEqual(bent[1]);
    expect(moved[2][0]).toBe(leg);
    expect(moved[3][1] - bent[3][1]).toBe(moved[2][1] - bent[2][1]);
    expect(moved[3][1]).toBeGreaterThan(bent[3][1] + 50);

    // Both of them: all of it goes along
    await page.keyboard.press('Escape');
    await drag(page, [60, 60], [760, 520]);
    await drag(page, [120, 150], [170, 130]);
    const along = await route();
    const [dx, dy] = [along[0][0] - moved[0][0], along[0][1] - moved[0][1]];
    expect(dx).toBeGreaterThan(20);
    expect(along).toEqual(moved.map(([x, y]) => [x + dx, y + dy]));

    // Its end pulled off B, over empty canvas
    await page.keyboard.press('Escape');
    const view = await page.evaluate(() =>
      (
        window as unknown as {
          __MAVISDRAW__: { getViewport: () => { scrollX: number; scrollY: number; zoom: number } };
        }
      ).__MAVISDRAW__.getViewport(),
    );
    const onScreen = ([x, y]: number[]): [number, number] => [
      x * view.zoom + view.scrollX,
      y * view.zoom + view.scrollY,
    ];
    const [cornerX, cornerY] = onScreen(along[1]);
    await page.mouse.click(b.x + cornerX, b.y + cornerY + 40);
    const [endX, endY] = onScreen(along[3]);
    await drag(page, [endX, endY], [endX - 60, endY + 120]);
    const pulled = await route();
    expect(square(pulled)).toBe(true);
    expect(pulled[1]).toEqual(along[1]);
    expect(pulled[3][1]).toBeGreaterThan(along[3][1] + 80);
  });

  test('a connector the app placed goes around a shape when its end is dragged past it', async ({
    page,
  }) => {
    // Three boxes and a connector as an import or the map makes them
    const ids = await page.evaluate(async () => {
      const { useElementsStore } = await import('/src/stores/elementsStore.ts');
      const { useDiagramStore } = await import('/src/stores/diagramStore.ts');
      const { connectElements } = await import('/src/editor/elementFactory.ts');
      const store = useElementsStore.getState();
      const diagram = useDiagramStore.getState().activeDiagramId;
      const box = (x: number, y: number) =>
        store.createElement('rectangle', diagram, x, y, 120, 60);
      const a = box(100, 100);
      const b = box(600, 100);
      const c = box(300, 300);
      const arrow = connectElements(diagram, a, b);
      for (const el of [a, b, c, arrow]) store.addElement(el);
      return { b: b.id, c: c.id, arrow: arrow.id };
    });
    const state = () =>
      page.evaluate(async (ids) => {
        const { useElementsStore } = await import('/src/stores/elementsStore.ts');
        const els = useElementsStore.getState().elements;
        const arrow = els.get(ids.arrow) as unknown as {
          x: number;
          y: number;
          points: [number, number][];
          routingMode: string;
        };
        const c = els.get(ids.c)!;
        // As drawn: an elbow connector along its route
        const { computeElbowPoints } = await import('/src/components/canvas/HitTesting.ts');
        const local =
          arrow.routingMode === 'elbow' ? computeElbowPoints(arrow as never, els) : arrow.points;
        const pts = local.map(([x, y]) => [arrow.x + x, arrow.y + y]);
        let through = false;
        for (let i = 0; i < pts.length - 1; i++) {
          for (let t = 0; t <= 1; t += 0.02) {
            const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t;
            const y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t;
            if (x > c.x && x < c.x + c.width && y > c.y && y < c.y + c.height) through = true;
          }
        }
        return { bends: pts.length - 2, routing: arrow.routingMode, through };
      }, ids);
    expect(await state()).toEqual({ bends: 0, routing: 'straight', through: false });

    // Drag B down past C: the straight line from A would cross C, so it
    // becomes an elbow connector that goes around it
    await drag(page, [660, 130], [560, 630]);
    const bent = await state();
    expect(bent.bends).toBeGreaterThan(0);
    expect(bent.routing).toBe('elbow');
    expect(bent.through).toBe(false);
    // The dots shown over B are on B where it is now, not where it was
    const dots = await page.evaluate(() =>
      (
        window as unknown as {
          __MAVISDRAW__: { getConnectionDots: () => { id: string; y: number } | null };
        }
      ).__MAVISDRAW__.getConnectionDots(),
    );
    expect(dots === null || (dots.id === ids.b && dots.y === 600)).toBe(true);

    // Back beside A: straight again
    await drag(page, [560, 630], [660, 130]);
    expect(await state()).toEqual({ bends: 0, routing: 'straight', through: false });
  });

  test('dragging a connector’s label moves it along its line and off it; dragging the line bends it', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [220, 160]);
    await page.keyboard.press('r');
    await drag(page, [500, 100], [620, 160]);
    await page.keyboard.press('a');
    await drag(page, [160, 130], [560, 130]);
    // Its label
    await page.keyboard.press('Enter');
    await page.keyboard.type('HTTP');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const arrow = async () =>
      (await page.evaluate(() =>
        (
          window as unknown as {
            __MAVISDRAW__: { getActiveElements: () => Array<Record<string, unknown>> };
          }
        ).__MAVISDRAW__
          .getActiveElements()
          .find((e) => e.type === 'arrow'),
      )) as El & { labelPosition?: number; labelOffset?: [number, number] };
    const before = await arrow();
    expect(before.startBinding).toBeTruthy();
    expect(before.endBinding).toBeTruthy();

    // The label (drawn halfway, at x 360) dragged down and to the right
    await drag(page, [360, 130], [460, 200]);
    const slid = await arrow();
    expect(slid.startBinding?.elementId).toBe(before.startBinding?.elementId);
    expect(slid.endBinding?.elementId).toBe(before.endBinding?.elementId);
    expect(slid.points).toEqual(before.points);
    expect(slid.labelPosition).toBeGreaterThan(0.6);
    expect(slid.labelOffset![1]).toBeCloseTo(70, 0);
    // It's edited where it is now, and dragged from there back onto its line
    const canvas = await canvasBox(page);
    await page.mouse.dblclick(canvas.x + 460, canvas.y + 200);
    const editor = await page.locator('div[contenteditable]').boundingBox();
    expect(Math.abs(editor!.y + editor!.height / 2 - canvas.y - 200)).toBeLessThan(6);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    await drag(page, [460, 200], [440, 134]);
    expect((await arrow()).labelOffset).toBeUndefined();

    // Its line dragged: a bend where it was pressed, still on both boxes
    await page.keyboard.press('Escape');
    await drag(page, [280, 130], [280, 230]);
    const bent = await arrow();
    expect(bent.startBinding?.elementId).toBe(before.startBinding?.elementId);
    expect(bent.endBinding?.elementId).toBe(before.endBinding?.elementId);
    expect(bent.points).toHaveLength(3);
    const bend = bent.points![1];
    expect(bent.x + bend[0]).toBeCloseTo(280, 0);
    expect(bent.y + bend[1]).toBeCloseTo(230, 0);

    // Undo takes the bend away, then puts the label back
    await page.keyboard.press('Control+z');
    expect((await arrow()).points).toHaveLength(2);
    await page.keyboard.press('Control+z');
    expect((await arrow()).labelOffset![1]).toBeCloseTo(70, 0);
    await page.keyboard.press('Control+z');
    expect((await arrow()).labelPosition ?? 0.5).toBeCloseTo(0.5);
    expect((await arrow()).labelOffset).toBeUndefined();
  });

  test('a long connector label wraps instead of running across the diagram', async ({ page }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [220, 160]);
    await page.keyboard.press('r');
    await drag(page, [600, 100], [720, 160]);
    await page.keyboard.press('a');
    await drag(page, [160, 130], [660, 130]);
    await page.keyboard.press('Enter');
    await page.keyboard.type('publishes order events to the fulfilment service');
    await page.keyboard.press('Escape');
    const label = await page.evaluate(() =>
      (
        window as unknown as {
          __MAVISDRAW__: {
            getActiveElements: () => Array<{
              type: string;
              width: number;
              height: number;
              fontSize: number;
            }>;
          };
        }
      ).__MAVISDRAW__
        .getActiveElements()
        .find((e) => e.type === 'text'),
    );
    expect(label!.width).toBeLessThanOrEqual(212);
    expect(label!.height).toBeGreaterThan(label!.fontSize * 1.25 * 1.5);
  });

  test('a reply runs beside its request; a connector can be reversed', async ({ page }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [220, 160]);
    await page.keyboard.press('r');
    await drag(page, [500, 100], [620, 160]);
    await page.keyboard.press('a');
    await drag(page, [160, 130], [560, 130]);
    await page.keyboard.press('a');
    await drag(page, [560, 130], [160, 130]);
    await page.keyboard.press('Escape');
    const arrows = async () =>
      (await elements(page)).filter((e) => e.type === 'arrow') as Array<
        El & { startArrowhead: string; endArrowhead: string }
      >;
    const [one, two] = await arrows();
    expect(one.startBinding?.elementId).toBe(two.endBinding?.elementId);
    // Not on top of each other
    const yOf = (a: El, i: number) => a.y + a.points![i][1];
    expect(Math.abs(yOf(one, 0) - yOf(two, 1))).toBeGreaterThan(10);

    // The first reversed from its menu: it now runs from the right box to the left
    const b = await canvasBox(page);
    await page.mouse.click(b.x + 360, b.y + yOf(one, 0), { button: 'right' });
    await page.getByRole('menuitem', { name: 'Reverse direction' }).click();
    const reversed = (await arrows()).find((a) => a.id === one.id)!;
    expect(reversed.startBinding?.elementId).toBe(one.endBinding?.elementId);
    expect(reversed.endBinding?.elementId).toBe(one.startBinding?.elementId);
    expect(reversed.endArrowhead).toBe(one.startArrowhead);
    expect(reversed.startArrowhead).toBe(one.endArrowhead);
  });

  test('a connector let go over empty canvas offers a shape for its end', async ({ page }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [220, 160]); // right middle at (220, 130)
    await page.keyboard.press('Escape');
    const b = await canvasBox(page);
    // From its right connection dot, out to nothing
    await page.mouse.move(b.x + 224, b.y + 130);
    await page.mouse.move(b.x + 234, b.y + 130, { steps: 2 });
    await page.mouse.down();
    await page.mouse.move(b.x + 350, b.y + 130, { steps: 6 });
    await page.mouse.move(b.x + 450, b.y + 130, { steps: 6 });
    await page.mouse.up();
    const offer = page.getByTestId('shape-offer');
    await expect(offer).toBeVisible();
    await offer.getByRole('menuitem', { name: 'Database' }).click();
    await expect(offer).toHaveCount(0);
    // There, joined, and selected: typing labels it
    await page.keyboard.type('Orders DB');
    await page.keyboard.press('Escape');
    const all = (await page.evaluate(() =>
      (
        window as unknown as {
          __MAVISDRAW__: { getActiveElements: () => Array<Record<string, unknown>> };
        }
      ).__MAVISDRAW__.getActiveElements(),
    )) as Array<El & { text?: string; containerId?: string }>;
    const db = all.find((e) => e.type === 'cylinder')!;
    expect(db.x).toBeGreaterThan(440);
    const arrow = all.find((e) => e.type === 'arrow')!;
    expect(arrow.endBinding?.elementId).toBe(db.id);
    expect(all.find((e) => e.type === 'text' && e.containerId === db.id)?.text).toBe('Orders DB');

    // Escape instead leaves the end loose
    await page.keyboard.press('Escape');
    await page.mouse.move(b.x + 160, b.y + 165);
    await page.mouse.move(b.x + 160, b.y + 174, { steps: 2 });
    await page.mouse.down();
    await page.mouse.move(b.x + 160, b.y + 300, { steps: 8 });
    await page.mouse.up();
    await expect(offer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(offer).toHaveCount(0);
    const arrows = (await elements(page)).filter((e) => e.type === 'arrow');
    expect(arrows).toHaveLength(2);
    expect(arrows.filter((a) => !a.endBinding)).toHaveLength(1);
  });

  test('elbow connectors joining the same two shapes run side by side, and each can be picked', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [220, 160]); // A
    await page.keyboard.press('r');
    await drag(page, [420, 300], [540, 360]); // B, below and to the right
    await page.keyboard.press('Escape');
    await page.keyboard.press('a');
    await page.getByTestId('style-panel').getByRole('button', { name: 'Elbow' }).click();
    await drag(page, [160, 130], [480, 330]); // request
    await page.keyboard.press('a');
    await drag(page, [480, 330], [160, 130]); // reply
    await page.keyboard.press('Escape');

    // Each route as the canvas draws it, in canvas coordinates
    const routes = () =>
      page.evaluate(async () => {
        const { useElementsStore } = await import('/src/stores/elementsStore.ts');
        const { computeElbowPoints } = await import('/src/components/canvas/HitTesting.ts');
        const map = new Map(useElementsStore.getState().elements);
        return Array.from(map.values())
          .filter((e) => e.type === 'arrow' && !e.isDeleted)
          .map((arrow) => ({
            id: arrow.id,
            routing: (arrow as { routingMode?: string }).routingMode,
            points: computeElbowPoints(arrow as never, map).map(([x, y]) => [
              arrow.x + x,
              arrow.y + y,
            ]),
          }));
      });
    const [one, two] = await routes();
    expect([one.routing, two.routing]).toEqual(['elbow', 'elbow']);
    // They leave A's right side 16 apart
    expect(one.points[0][0]).toBeCloseTo(two.points[two.points.length - 1][0]);
    expect(Math.abs(one.points[0][1] - two.points[two.points.length - 1][1])).toBeCloseTo(16);
    // The legs across the gap are apart; a click on each picks that one
    const upright = (pts: number[][]) => {
      const i = pts.findIndex((p, k) => k > 0 && p[0] === pts[k - 1][0]);
      return { x: pts[i][0], y: (pts[i][1] + pts[i - 1][1]) / 2 };
    };
    const legOne = upright(one.points);
    const legTwo = upright(two.points);
    expect(Math.abs(legOne.x - legTwo.x)).toBeGreaterThanOrEqual(12);
    const b = await canvasBox(page);
    const selected = () =>
      page.evaluate(() =>
        (
          window as unknown as { __MAVISDRAW__: { getSelectedIds: () => string[] } }
        ).__MAVISDRAW__.getSelectedIds(),
      );
    await page.mouse.click(b.x + legOne.x, b.y + legOne.y);
    expect(await selected()).toEqual([one.id]);
    await page.mouse.click(b.x + legTwo.x, b.y + legTwo.y);
    expect(await selected()).toEqual([two.id]);
  });

  test('a hovered connector lights up along its line, not in a box round it', async ({ page }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [220, 160]);
    await page.keyboard.press('r');
    await drag(page, [500, 400], [620, 460]);
    await page.keyboard.press('a');
    await drag(page, [160, 130], [560, 430]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    expect((await elements(page)).map((e) => e.type)).toContain('arrow');
    const b = await canvasBox(page);
    // How opaque what's drawn over the canvas is at a point
    const over = (x: number, y: number) =>
      page
        .locator('canvas')
        .nth(1)
        .evaluate(
          (canvas: HTMLCanvasElement, [x, y]) => {
            const ratio = canvas.width / canvas.getBoundingClientRect().width;
            return canvas.getContext('2d')!.getImageData(x * ratio, y * ratio, 1, 1).data[3];
          },
          [x, y],
        );
    const arrow = (await elements(page)).find((e) => e.type === 'arrow')!;
    const [dx, dy] = arrow.points!.at(-1)!;
    const along = (t: number): [number, number] => [arrow.x + dx * t, arrow.y + dy * t];
    // Beside it, then on it: lit up some way along from the pointer
    await page.mouse.move(b.x + along(0.5)[0] + 60, b.y + along(0.5)[1]);
    expect(await over(...along(0.25))).toBe(0);
    await page.mouse.move(b.x + along(0.5)[0], b.y + along(0.5)[1], { steps: 4 });
    await expect.poll(() => over(...along(0.25))).toBeGreaterThan(40);
    // No box: nothing just past its bounds, where one would be drawn
    for (const pad of [3, 4, 5]) {
      expect(await over(along(0.5)[0], arrow.y - pad)).toBe(0);
      expect(await over(along(1)[0] + pad, along(0.3)[1])).toBe(0);
    }
  });

  test('arrows beside a hovered shape add the next one with a click, or a connector when dragged', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [220, 160]); // its right side's middle is (220, 130)
    await page.keyboard.press('Escape');
    const b = await canvasBox(page);
    // Hovered, the box shows an arrow beyond each connection dot
    await page.mouse.move(b.x + 160, b.y + 130);
    await page.mouse.move(b.x + 245, b.y + 130, { steps: 6 });
    await page.mouse.move(b.x + 258, b.y + 130, { steps: 4 });
    await expect(page.locator('canvas').nth(1)).toHaveCSS('cursor', 'pointer');
    await page.mouse.click(b.x + 258, b.y + 130);
    const boxes = async () => (await elements(page)).filter((e) => e.type === 'rectangle');
    await expect.poll(async () => (await boxes()).length).toBe(2);
    const [first, next] = await boxes();
    expect(next.x).toBeGreaterThan(first.x + first.width + 40);
    expect(next.y).toBe(first.y);
    const arrow = (await elements(page)).find((e) => e.type === 'arrow')!;
    expect(arrow.startBinding?.elementId).toBe(first.id);
    expect(arrow.endBinding?.elementId).toBe(next.id);
    // The new one is selected: typing labels it
    await page.keyboard.type('Next');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    // Dragged instead: a connector out of that side, and a shape offered where it's let go
    const bottom = { x: next.x + next.width / 2, y: next.y + next.height };
    await page.mouse.move(b.x + bottom.x, b.y + bottom.y - 20);
    await page.mouse.move(b.x + bottom.x, b.y + bottom.y + 25, { steps: 6 });
    await page.mouse.move(b.x + bottom.x, b.y + bottom.y + 38, { steps: 3 });
    await page.mouse.down();
    await page.mouse.move(b.x + bottom.x, b.y + bottom.y + 120, { steps: 8 });
    await page.mouse.move(b.x + bottom.x, b.y + bottom.y + 180, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByTestId('shape-offer')).toBeVisible();
    await page.keyboard.press('Escape');
    const drawn = (await elements(page)).filter((e) => e.type === 'arrow');
    expect(drawn).toHaveLength(2);
    expect(drawn.find((e) => e.id !== arrow.id)?.startBinding?.elementId).toBe(next.id);
    expect(await boxes()).toHaveLength(2);
  });

  test('a connector dragged from a hovered shape’s arrow is pulled onto a box it comes near', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [220, 160]); // its right arrow is at (258, 130)
    await page.keyboard.press('r');
    await drag(page, [500, 60], [640, 220]);
    await page.keyboard.press('Escape');
    const b = await canvasBox(page);
    const [first, second] = (await elements(page)).filter((e) => e.type === 'rectangle');

    // Grab the arrow and let go 30 px short of the other box, away from its side's dot
    await page.mouse.move(b.x + 160, b.y + 130);
    await page.mouse.move(b.x + 245, b.y + 130, { steps: 6 });
    await page.mouse.move(b.x + 258, b.y + 130, { steps: 4 });
    await page.mouse.down();
    await page.mouse.move(b.x + 400, b.y + 100, { steps: 8 });
    await page.mouse.move(b.x + 470, b.y + 90, { steps: 6 });
    await page.mouse.up();

    // Caught: attached to it, its end on the box's outline (not where it was let go)
    const arrow = (await elements(page)).find((e) => e.type === 'arrow')!;
    expect(arrow.startBinding?.elementId).toBe(first.id);
    expect(arrow.endBinding?.elementId).toBe(second.id);
    const end = arrow.points![arrow.points!.length - 1];
    expect(arrow.x + end[0]).toBeCloseTo(second.x, 0);
    await expect(page.getByTestId('shape-offer')).toHaveCount(0);

    // With Ctrl held, the same drag stays where it's let go (from the arrow
    // that side has now, beside the connector)
    await page.keyboard.press('Escape');
    await page.mouse.move(b.x + 160, b.y + 130);
    const [ax, ay] = await addNextArrow(page, 'right');
    expect(Math.abs(ay - (b.y + 130))).toBeGreaterThan(20);
    await page.mouse.move(b.x + 215, ay, { steps: 6 });
    await page.mouse.move(ax, ay, { steps: 4 });
    await page.mouse.down();
    await page.keyboard.down('Control');
    await page.mouse.move(b.x + 400, b.y + 100, { steps: 8 });
    await page.mouse.move(b.x + 470, b.y + 90, { steps: 6 });
    await page.mouse.up();
    await page.keyboard.up('Control');
    const free = (await elements(page))
      .filter((e) => e.type === 'arrow')
      .find((e) => e.id !== arrow.id)!;
    expect(free.endBinding ?? null).toBeNull();
  });

  test('the first bend of a straight connector curves it; Straight puts the corner back', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [220, 160]);
    await page.keyboard.press('r');
    await drag(page, [500, 100], [620, 160]);
    await page.keyboard.press('a');
    await drag(page, [160, 130], [560, 130]);
    const arrow = async () =>
      (await elements(page)).find((e) => e.type === 'arrow') as El & { routingMode: string };
    expect((await arrow()).routingMode).toBe('straight');

    // Its line dragged down: a curve through where it was let go
    await drag(page, [360, 130], [360, 230]);
    const curved = await arrow();
    expect(curved.routingMode).toBe('curved');
    expect(curved.points).toHaveLength(3);
    expect(curved.x + curved.points![1][0]).toBeCloseTo(360, 0);
    expect(curved.y + curved.points![1][1]).toBeCloseTo(230, 0);
    const style = page.getByTestId('style-panel');
    await expect(style.getByRole('button', { name: 'Curved' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Straight: the same bend, as a corner; bent again, it stays straight
    await style.getByRole('button', { name: 'Straight' }).click();
    const cornered = await arrow();
    expect(cornered.routingMode).toBe('straight');
    expect(cornered.points).toHaveLength(3);
    await drag(page, [290, 180], [290, 260]);
    const twice = await arrow();
    expect(twice.points).toHaveLength(4);
    expect(twice.routingMode).toBe('straight');

    // One undo takes a bend away with the curve it made
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    const back = await arrow();
    expect(back.points).toHaveLength(2);
    expect(back.routingMode).toBe('straight');
  });

  test('a curved connector leaves its dot straight out, and is clicked where it’s drawn', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [260, 180]);
    await page.keyboard.press('r');
    await drag(page, [560, 300], [720, 380]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('a');
    await drag(page, [260, 140], [560, 340]);
    const arrow = (await elements(page)).find((e) => e.type === 'arrow')!;
    const bar = page.getByTestId('selection-toolbar');
    await bar.getByRole('combobox', { name: 'Route' }).click();
    await page.getByRole('option', { name: 'Curved' }).click();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    const selected = () => bar.isVisible();
    const b = await canvasBox(page);
    // Not on the straight way between its ends
    await page.mouse.click(b.x + 335, b.y + 190);
    await page.waitForTimeout(300);
    expect(await selected()).toBe(false);
    await page.mouse.click(b.x + 334, b.y + 161);
    await expect.poll(selected).toBe(true);
    await page.keyboard.press('Delete');
    expect((await elements(page)).map((e) => e.id)).not.toContain(arrow.id);
  });

  test('Auto routing: straight while the way is clear, around a shape dragged into it', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [220, 160]); // A
    await page.keyboard.press('r');
    await drag(page, [600, 100], [720, 160]); // B
    await page.keyboard.press('r');
    await drag(page, [340, 250], [460, 310]); // C, out of the way
    await page.keyboard.press('a');
    await drag(page, [160, 130], [660, 130]);
    const style = page.getByTestId('style-panel');
    const auto = style.getByRole('button', { name: 'Auto' });
    await auto.click();
    await expect(auto).toHaveAttribute('aria-pressed', 'true');

    const state = () =>
      page.evaluate(async () => {
        const { useElementsStore } = await import('/src/stores/elementsStore.ts');
        const { computeElbowPoints } = await import('/src/components/canvas/HitTesting.ts');
        const map = new Map(useElementsStore.getState().elements);
        const arrow = Array.from(map.values()).find((e) => e.type === 'arrow' && !e.isDeleted) as {
          x: number;
          y: number;
          points: number[][];
          routingMode: string;
          autoRoute?: boolean;
        };
        const local =
          arrow.routingMode === 'elbow' ? computeElbowPoints(arrow as never, map) : arrow.points;
        const route = local.map(([x, y]) => [arrow.x + x, arrow.y + y]);
        const c = Array.from(map.values()).find(
          (e) => e.type === 'rectangle' && !e.isDeleted && e.x > 300 && e.x < 500,
        )!;
        // Whether any leg passes through C
        const through = route.some((p, i) => {
          const q = route[i + 1];
          if (!q) return false;
          for (let t = 0; t <= 1; t += 0.05) {
            const x = p[0] + (q[0] - p[0]) * t;
            const y = p[1] + (q[1] - p[1]) * t;
            if (x > c.x && x < c.x + c.width && y > c.y && y < c.y + c.height) return true;
          }
          return false;
        });
        return { routing: arrow.routingMode, auto: !!arrow.autoRoute, through, route };
      });
    expect(await state()).toMatchObject({ routing: 'straight', auto: true, through: false });

    // C dragged into its way (Ctrl: not as a step of it): it goes around, its ends where they were
    await page.keyboard.down('Control');
    await drag(page, [400, 300], [400, 140]);
    await page.keyboard.up('Control');
    await expect.poll(async () => (await state()).routing).toBe('elbow');
    expect((await state()).through).toBe(false);

    // Picked Straight: straight through C, and it stays the person's
    const { route } = await state();
    const [p, q] = route.slice(0, 2);
    const b = await canvasBox(page);
    await page.mouse.click(b.x + (p[0] + q[0]) / 2, b.y + (p[1] + q[1]) / 2);
    await style.getByRole('button', { name: 'Straight' }).click();
    expect(await state()).toMatchObject({ routing: 'straight', auto: false, through: true });
  });

  test('a request dragged out of one box and its reply out of the other run side by side', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await drag(page, [100, 100], [220, 160]); // A
    await page.keyboard.press('r');
    await drag(page, [500, 100], [620, 160]); // B
    await page.keyboard.press('Escape');
    const b = await canvasBox(page);
    const fromSide = async (hover: [number, number], side: string, to: [number, number]) => {
      await page.mouse.move(b.x + hover[0], b.y + hover[1]);
      const [x, y] = await addNextArrow(page, side);
      await page.mouse.move(x, y, { steps: 4 });
      await page.mouse.down();
      await page.mouse.move(b.x + to[0], b.y + to[1], { steps: 10 });
      await page.mouse.up();
      await page.keyboard.press('Escape');
    };
    await fromSide([200, 130], 'right', [560, 130]); // request, onto B
    await fromSide([520, 130], 'left', [160, 130]); // reply, onto A
    const arrows = (await elements(page)).filter((e) => e.type === 'arrow');
    expect(arrows).toHaveLength(2);
    const [request, reply] = arrows;
    const at = (a: El, i: number) => [a.x + a.points![i][0], a.y + a.points![i][1]];
    // Both joined, and apart at both boxes
    expect(request.startBinding?.elementId).toBe(reply.endBinding?.elementId);
    expect(Math.abs(at(request, 0)[1] - at(reply, 1)[1])).toBeGreaterThan(10);
    expect(Math.abs(at(request, 1)[1] - at(reply, 0)[1])).toBeGreaterThan(10);
  });

  test('an arrow holds on to words written on the canvas, and follows them', async ({ page }) => {
    await page.keyboard.press('r');
    await drag(page, [500, 100], [660, 180]);
    await page.keyboard.press('Escape');
    const b = await canvasBox(page);
    await page.keyboard.press('t');
    await page.mouse.click(b.x + 120, b.y + 300);
    await page.keyboard.type('Everyone');
    await page.keyboard.press('Escape');
    const words = () =>
      page.evaluate(() =>
        (window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }).__MAVISDRAW__
          .getActiveElements()
          .find((e) => e.type === 'text'),
      );
    const text = (await words())!;
    const middle: [number, number] = [text.x + text.width / 2, text.y + text.height / 2];

    // From the words to the box
    await page.keyboard.press('Escape');
    await page.keyboard.press('a');
    await drag(page, middle, [580, 140]);
    const arrow = async () => (await elements(page)).find((e) => e.type === 'arrow')!;
    expect((await arrow()).startBinding?.elementId).toBe(text.id);
    // It stops short of the letters, just beside them
    const beside = async () => {
      const [from, t] = [await arrow(), (await words())!];
      const [x, y] = [from.x + from.points![0][0], from.y + from.points![0][1]];
      const dx = Math.max(t.x - x, x - t.x - t.width);
      const dy = Math.max(t.y - y, y - t.y - t.height);
      return Math.max(dx, dy);
    };
    expect(await beside()).toBeGreaterThan(0);
    expect(await beside()).toBeLessThan(12);

    // Moved, the words bring that end along
    await page.keyboard.press('Escape');
    await drag(page, middle, [middle[0], middle[1] + 150]);
    const moved = (await words())!;
    expect(moved.y).toBeGreaterThan(text.y + 100);
    expect(await beside()).toBeGreaterThan(0);
    expect(await beside()).toBeLessThan(12);
  });
});
