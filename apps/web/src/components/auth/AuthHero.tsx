import { PATTERN_TONES, stencilById, type StencilId } from '@mavisdraw/export/library';

/** One shape of the picture: a pattern, where it goes, what it says. */
interface Node {
  id: StencilId;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

const NODES: Node[] = [
  { id: 'person', x: 24, y: 112, w: 70, h: 78, label: 'Customer' },
  { id: 'web-client', x: 134, y: 104, w: 120, h: 86, label: 'Storefront' },
  { id: 'gateway', x: 300, y: 122, w: 130, h: 52, label: 'API' },
  { id: 'topic', x: 300, y: 228, w: 150, h: 48, label: 'orders' },
  { id: 'cache', x: 478, y: 20, w: 112, h: 72, label: 'Sessions' },
  { id: 'function', x: 492, y: 230, w: 112, h: 46, label: 'Billing' },
  { id: 'external-system', x: 474, y: 330, w: 128, h: 56, label: 'Payments' },
];

const EDGES: Array<[string, string]> = [
  ['Customer', 'Storefront'],
  ['Storefront', 'API'],
  ['API', 'Sessions'],
  ['API', 'orders'],
  ['orders', 'Billing'],
  ['Billing', 'Payments'],
];

const centre = (n: Node) => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 });

/**
 * The sign-in page's picture: a small system drawn with MavisDraw's own
 * pattern shapes (a customer, a storefront, an API gateway, a topic, a
 * cache…), so the first thing people see is what they'll make.
 */
export default function AuthHero() {
  const byLabel = new Map(NODES.map((n) => [n.label, n]));
  return (
    <svg
      viewBox="0 0 630 400"
      className="h-auto w-full max-w-[560px]"
      role="img"
      aria-label="An example architecture map"
    >
      <defs>
        <marker
          id="hero-arrow"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path
            d="M 1 1 L 9 5 L 1 9"
            fill="none"
            stroke="rgb(255 255 255 / 0.55)"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </marker>
      </defs>
      {EDGES.map(([from, to], i) => {
        const a = centre(byLabel.get(from)!);
        const b = centre(byLabel.get(to)!);
        const mx = (a.x + b.x) / 2;
        return (
          <path
            key={i}
            d={`M ${a.x} ${a.y} C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}`}
            fill="none"
            stroke="rgb(255 255 255 / 0.32)"
            strokeWidth="1.5"
            strokeDasharray="5 5"
            markerEnd="url(#hero-arrow)"
            className="animate-[hero-flow_1.6s_linear_infinite]"
          />
        );
      })}
      {NODES.map((n, i) => {
        const def = stencilById(n.id)!;
        const tone = PATTERN_TONES[def.tone ?? 'compute'];
        const { body, details, shade = [] } = def.paths(n.w, n.h);
        const insets = def.insets(n.w, n.h);
        return (
          <g
            key={n.label}
            transform={`translate(${n.x} ${n.y})`}
            className="animate-pop-in"
            style={{ animationDelay: `${120 + i * 70}ms`, animationFillMode: 'backwards' }}
          >
            <path d={body} fill={tone.backgroundColor} stroke="none" />
            {shade.map((d, k) => (
              <path key={k} d={d} fill={tone.strokeColor} fillOpacity={0.16} />
            ))}
            <path d={body} fill="none" stroke={tone.strokeColor} strokeWidth="1.8" />
            {details.map((d, k) => (
              <path
                key={k}
                d={d}
                fill="none"
                stroke={tone.strokeColor}
                strokeWidth="1.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
            <text
              x={insets.left + (n.w - insets.left - insets.right) / 2}
              y={insets.top + (n.h - insets.top - insets.bottom) / 2}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="12"
              fontWeight="600"
              fill="#1e1e1e"
              style={{ fontFamily: 'Inter Variable, sans-serif' }}
            >
              {n.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
