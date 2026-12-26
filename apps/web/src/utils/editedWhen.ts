const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** The start of `date`'s day, in this person's time zone. */
const dayOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/**
 * When a project was last edited, as people say it: "Edited just now",
 * "Edited 3 hours ago", "Edited yesterday", "Edited 4 Mar" (with the year
 * once it isn't this one).
 */
export function editedWhen(iso: string, now = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const ago = now.getTime() - at.getTime();
  const count = (n: number, unit: string) => `Edited ${n} ${unit}${n === 1 ? '' : 's'} ago`;
  if (ago < MINUTE) return 'Edited just now';
  if (ago < HOUR) return count(Math.floor(ago / MINUTE), 'minute');
  // Whole days apart, whatever the hour (rounded: a day can be 23 or 25 hours)
  const days = Math.round((dayOf(now).getTime() - dayOf(at).getTime()) / (24 * HOUR));
  if (days === 0) return count(Math.floor(ago / HOUR), 'hour');
  if (days === 1) return 'Edited yesterday';
  if (days < 7) return count(days, 'day');
  return `Edited ${at.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  })}`;
}
