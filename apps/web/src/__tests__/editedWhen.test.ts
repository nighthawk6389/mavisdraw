import { describe, expect, it } from 'vitest';
import { editedWhen } from '../utils/editedWhen';

const NOW = new Date(2026, 4, 20, 15, 0, 0);
const at = (...args: [number, number, number, number, number]) =>
  editedWhen(new Date(...args).toISOString(), NOW);

describe('editedWhen', () => {
  it('says it as people do', () => {
    expect(at(2026, 4, 20, 14, 59)).toBe('Edited 1 minute ago');
    expect(editedWhen(NOW.toISOString(), NOW)).toBe('Edited just now');
    expect(at(2026, 4, 20, 12, 0)).toBe('Edited 3 hours ago');
    // Last night is yesterday, however few hours ago
    expect(at(2026, 4, 19, 23, 30)).toBe('Edited yesterday');
    expect(at(2026, 4, 16, 9, 0)).toBe('Edited 4 days ago');
  });

  it('gives the date after a week, with the year when it’s another', () => {
    expect(at(2026, 2, 4, 9, 0)).toMatch(/Mar/);
    expect(at(2026, 2, 4, 9, 0)).not.toMatch(/2026/);
    expect(at(2025, 11, 26, 9, 0)).toMatch(/2025/);
  });

  it('is not in the future when clocks disagree, and is quiet about a bad date', () => {
    expect(at(2026, 4, 20, 15, 1)).toBe('Edited just now');
    expect(editedWhen('nonsense', NOW)).toBe('');
  });
});
