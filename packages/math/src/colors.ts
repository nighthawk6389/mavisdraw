/** The app's colours, by the names people pick them by. */
export type Swatch = { value: string; name: string };

export const STROKE_COLORS: Swatch[] = [
  { value: '#1e1e1e', name: 'Black' },
  { value: '#e03131', name: 'Red' },
  { value: '#2f9e44', name: 'Green' },
  { value: '#1971c2', name: 'Blue' },
  { value: '#f08c00', name: 'Orange' },
  { value: '#7048e8', name: 'Violet' },
  { value: '#0c8599', name: 'Teal' },
  { value: '#e64980', name: 'Pink' },
  { value: '#868e96', name: 'Grey' },
  { value: '#ffffff', name: 'White' },
];

/** Fills are lighter tints, so outlines and labels stay readable (Excalidraw). */
export const BACKGROUND_COLORS: Swatch[] = [
  { value: '#ffc9c9', name: 'Light red' },
  { value: '#b2f2bb', name: 'Light green' },
  { value: '#a5d8ff', name: 'Light blue' },
  { value: '#ffec99', name: 'Light yellow' },
  { value: '#ffd8a8', name: 'Light orange' },
  { value: '#d0bfff', name: 'Light violet' },
  { value: '#99e9f2', name: 'Light teal' },
  { value: '#fcc2d7', name: 'Light pink' },
  { value: '#e9ecef', name: 'Light grey' },
  { value: '#ffffff', name: 'White' },
];

const OTHERWISE: Record<string, string> = { gray: 'grey', purple: 'violet', cyan: 'teal' };

/**
 * A colour as someone writes it, by a name of the app's or as `#rrggbb`; null
 * for anything else. A fill called only "red" is the light one people pick.
 */
export function colorCalled(written: string, of: 'stroke' | 'fill'): string | null {
  const said = written.trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(said);
  if (short) return `#${short.slice(1).map((digit) => digit + digit).join('')}`; // prettier-ignore
  if (/^#[0-9a-f]{6}$/.test(said)) return said;
  const name = said.replace(/[\s_-]+/g, ' ').replace(/\w+/g, (word) => OTHERWISE[word] ?? word);
  const named = (swatches: Swatch[], as: string) =>
    swatches.find((s) => s.name.toLowerCase() === as)?.value;
  const light = named(BACKGROUND_COLORS, `light ${name}`);
  return (
    (of === 'fill' ? light : undefined) ??
    named(STROKE_COLORS, name) ??
    named(BACKGROUND_COLORS, name) ??
    light ??
    null
  );
}

/** What to call a colour so that `colorCalled` finds it again: its name, when it has one. */
export function colorName(value: string, of: 'stroke' | 'fill'): string {
  const swatches = of === 'fill' ? BACKGROUND_COLORS : [...STROKE_COLORS, ...BACKGROUND_COLORS];
  const name = swatches.find((s) => s.value === value.toLowerCase())?.name.toLowerCase();
  return name && colorCalled(name, of) === value.toLowerCase() ? name : value.toLowerCase();
}
