/** What can be typed into the style panel's fields, checked before it's applied. */

/** A colour typed in: #rgb, #rrggbb (with or without #) or transparent; null when it isn't one. */
export function parseColour(raw: string): string | null {
  const v = raw.trim().toLowerCase();
  if (v === 'transparent') return v;
  const hex = v.startsWith('#') ? v.slice(1) : v;
  if (/^[0-9a-f]{3}$/.test(hex)) return `#${[...hex].map((c) => c + c).join('')}`;
  if (/^[0-9a-f]{6}$/.test(hex)) return `#${hex}`;
  return null;
}

/** A font size typed in, kept to 8–200 and whole; null when it isn't a number. */
export function parseFontSize(raw: string): string | null {
  const n = Number.parseFloat(raw.trim());
  if (!Number.isFinite(n)) return null;
  return String(Math.min(200, Math.max(8, Math.round(n))));
}
