/** Each readable under white initials and names (4.5:1 or better). */
export const PERSON_COLORS = [
  '#b91c1c',
  '#c2410c',
  '#a16207',
  '#4d7c0f',
  '#15803d',
  '#0f766e',
  '#0e7490',
  '#1d4ed8',
  '#4f46e5',
  '#7e22ce',
  '#a21caf',
  '#be185d',
] as const;

/**
 * Someone's colour: the same one everywhere they appear (their avatar, their
 * cursor and selection, their comments), on everyone's screen.
 */
export function personColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  return PERSON_COLORS[Math.abs(hash) % PERSON_COLORS.length];
}
