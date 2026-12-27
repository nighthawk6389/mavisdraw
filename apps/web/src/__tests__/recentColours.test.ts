import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRecentColours } from '../stores/recentColoursStore';

const { used } = useRecentColours.getState();
const colours = () => useRecentColours.getState().colours;

describe('colours used lately', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useRecentColours.setState({ colours: [] });
  });
  afterEach(() => vi.useRealTimers());

  it('are the newest first, each once, and only so many', () => {
    for (let i = 1; i <= 9; i++) used(`#00000${i}`);
    used('#00000A');
    used('#000005');
    expect(colours()).toEqual(
      ['5', 'a', '9', '8', '7', '6', '4', '3'].map((last) => `#00000${last}`),
    );
  });

  it('keep the one a drag in the colour picker ends on, not those on the way', () => {
    used('#123456');
    for (const c of ['#111111', '#222222', '#333333']) {
      used(c, true);
      vi.advanceTimersByTime(50);
    }
    expect(colours()).toEqual(['#333333', '#123456']);
    vi.advanceTimersByTime(5000);
    used('#444444', true);
    expect(colours()).toEqual(['#444444', '#333333', '#123456']);
  });

  it('are there after a reload, less anything that isn’t a colour', async () => {
    localStorage.setItem('mavisdraw:recent-colours', '["#abcdef","red;x",7]');
    vi.resetModules();
    const again = await import('../stores/recentColoursStore');
    expect(again.useRecentColours.getState().colours).toEqual(['#abcdef']);
  });
});
