import { estimate, type Measure } from '../drawio/labels';
import { readLabelHtml } from '../html';
import type { MiroBoard, MiroBoardConnector, MiroBoardItem, MiroMindNode } from './board';
import { numberIn } from './looks';

/**
 * A board's mind maps as shapes joined by lines. Miro's API for them is an
 * experiment of its own, and may not say where a node is: then the whole map
 * is laid out again, as Miro does it, its root in the middle and what's
 * under it to either side.
 */

/** Between a node and those under it, and between two one above the other. */
const ACROSS = 90;
const DOWN = 18;
/** Between what's laid out here and the rest of the board. */
const APART = 200;

interface Node {
  id: string;
  given: MiroMindNode;
  width: number;
  height: number;
  under: Node[];
}

const contentOf = (node: MiroMindNode): string => {
  const view = node.data?.nodeView;
  const said = view?.data?.content ?? view?.content;
  return typeof said === 'string' ? said : '';
};

const fontSizeOf = ({ given }: Pick<Node, 'given'>) => numberIn(given.style?.fontSize, 14) || 14;

/** How high a node is with all that's under it. */
function highOf(node: Node): number {
  const under = node.under.reduce((sum, n) => sum + highOf(n) + DOWN, -DOWN);
  return Math.max(node.height, under);
}

const placed = (node: MiroMindNode) =>
  typeof node.position?.x === 'number' && typeof node.position?.y === 'number';

/** The board with each node an item, and a line from each to those under it. */
export function mindMapBoard(board: MiroBoard, measure: Measure = estimate): MiroBoard {
  const nodes = new Map<string, Node>();
  for (const given of board.mindMap ?? []) {
    if (!given?.id) continue;
    const fontSize = fontSizeOf({ given });
    const said = readLabelHtml(contentOf(given));
    const words = { ...said, fontSize, fontFamily: 'sans-serif' as const, lineHeight: 1.25 };
    const drawn = measure(words, 280);
    nodes.set(String(given.id), {
      id: String(given.id),
      given,
      width: Math.max(numberIn(given.geometry?.width, 0), Math.ceil(drawn.width) + 32),
      height: Math.max(numberIn(given.geometry?.height, 0), Math.ceil(drawn.height) + 20),
      under: [],
    });
  }
  const tops: Node[] = [];
  const over = new Map<Node, Node>();
  for (const node of nodes.values()) {
    const parent = nodes.get(String(node.given.parent?.id ?? ''));
    // (Not one that's under itself)
    let up = parent;
    while (up && up !== node) up = over.get(up);
    if (!parent || up === node) tops.push(node);
    else {
      over.set(node, parent);
      parent.under.push(node);
    }
  }

  const at = new Map<Node, { x: number; y: number }>();
  let free = belowOf(board.items);
  for (const top of tops) {
    const all = withUnder(top);
    if (all.every(({ given }) => placed(given))) {
      for (const node of all)
        at.set(node, { x: node.given.position!.x!, y: node.given.position!.y! });
      continue;
    }
    const sides = [1, -1].map((side) => ({
      side,
      // (One that doesn't say goes to the right)
      nodes: top.under.filter((n) => (n.given.data?.direction === 'start' ? -1 : 1) === side),
    }));
    const high = Math.max(...sides.map(({ nodes }) => highOf({ ...top, under: nodes })));
    const middle = { x: 0, y: free + high / 2 };
    at.set(top, middle);
    for (const { side, nodes } of sides) spread(top, nodes, side, middle, at);
    free += high + APART;
  }

  const ids = new Set(nodes.keys());
  const items: MiroBoardItem[] = [...nodes.values()].map((node) => ({
    id: node.id,
    type: 'shape',
    data: { shape: shapeOf(node), content: contentOf(node.given) },
    style: paintOf(node),
    position: at.get(node)!,
    geometry: { width: node.width, height: node.height },
  }));
  const lines: MiroBoardConnector[] = [...over].map(([node, parent]) => ({
    id: `${parent.id}-${node.id}`,
    shape: 'curved',
    startItem: { id: parent.id },
    endItem: { id: node.id },
    style: {
      startStrokeCap: 'none',
      endStrokeCap: 'none',
      strokeColor: node.given.style?.nodeColor,
      strokeWidth: '2',
    },
  }));
  return {
    ...board,
    // (Those it has among its items, without what they say)
    items: [...board.items.filter((item) => !ids.has(String(item?.id))), ...items],
    connectors: [...board.connectors, ...lines],
    mindMap: [],
  };
}

const withUnder = (node: Node): Node[] => [node, ...node.under.flatMap(withUnder)];

/** Put nodes in a column beside the one they're under, and theirs beside them. */
function spread(
  over: Node,
  nodes: Node[],
  side: number,
  from: { x: number; y: number },
  at: Map<Node, { x: number; y: number }>,
): void {
  let y = from.y - highOf({ ...over, height: 0, under: nodes }) / 2;
  for (const node of nodes) {
    const high = highOf(node);
    const x = from.x + side * (over.width / 2 + ACROSS + node.width / 2);
    at.set(node, { x, y: y + high / 2 });
    spread(node, node.under, side, { x, y: y + high / 2 }, at);
    y += high + DOWN;
  }
}

/** Below everything there is that comes along. */
function belowOf(items: readonly MiroBoardItem[]): number {
  const coming = items.filter((item) => item?.geometry && !item.parent?.id);
  const bottoms = coming.map(
    (item) => numberIn(item?.position?.y, 0) + numberIn(item?.geometry?.height, 0) / 2,
  );
  return bottoms.length > 0 ? bottoms.reduce((a, b) => Math.max(a, b)) + APART : 0;
}

const shapeOf = ({ given }: Node) =>
  ({ pill: 'flow_chart_terminator', rectangle: 'rectangle' })[String(given.style?.shape)] ??
  'round_rectangle';

function paintOf({ given }: Node): Record<string, unknown> {
  const { nodeColor, shape, fontSize } = given.style ?? {};
  // (Words with nothing round them, but for a root)
  const bare = shape === 'none' || (!shape && !given.data?.isRoot);
  return {
    fontSize,
    borderColor: nodeColor ?? '#4262ff',
    borderWidth: '2',
    borderOpacity: bare ? '0' : '1',
    ...(bare ? {} : { fillColor: '#ffffff' }),
  };
}
