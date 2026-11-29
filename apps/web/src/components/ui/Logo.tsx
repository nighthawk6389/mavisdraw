/**
 * MavisDraw's mark: a map with a level inside it (drill down), on the
 * accent colour. Original drawing.
 */
export function LogoMark({ size = 24, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect width="24" height="24" rx="6.5" className="fill-ui-accent" />
      <rect
        x="5"
        y="5.5"
        width="8"
        height="6"
        rx="1.6"
        fill="none"
        stroke="white"
        strokeWidth="1.6"
      />
      <rect x="11" y="12.5" width="8" height="6" rx="1.6" fill="white" fillOpacity="0.92" />
      <path
        d="M9 11.5v3.5h2"
        fill="none"
        stroke="white"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The mark and the name. */
export function Logo({ size = 24 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark size={size} />
      <span className="text-[15px] font-semibold tracking-tight text-ui-fg">MavisDraw</span>
    </span>
  );
}

/** Someone's initials on a colour that's always theirs. */
export function Avatar({
  name,
  size = 28,
  className = '',
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || '?';
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  const hue = Math.abs(hash) % 360;
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.4,
        background: `linear-gradient(135deg, hsl(${hue} 70% 58%), hsl(${(hue + 40) % 360} 70% 48%))`,
      }}
    >
      {initials}
    </span>
  );
}
