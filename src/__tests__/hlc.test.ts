import { describe, expect, it } from 'vitest';
import { HlcClock } from '../domain/service/HlcClock';

describe('HlcClock', () => {
  it('produces zero-padded lexicographically ordered timestamps', () => {
    const clock = new HlcClock('nodeA', () => 1_700_000_000_000);
    const hlc = clock.tick();

    expect(hlc).toBe('1700000000000-0000-nodeA');
    expect(hlc.length).toBeLessThanOrEqual(64);
  });

  it('increments the counter when the clock does not advance', () => {
    let now = 1000;
    const clock = new HlcClock('nodeA', () => now);

    const first = clock.tick();
    const second = clock.tick();
    now = 2000;
    const third = clock.tick();

    expect(HlcClock.compare(first, second)).toBeLessThan(0);
    expect(HlcClock.compare(second, third)).toBeLessThan(0);
    expect(first).toBe('0000000001000-0000-nodeA');
    expect(second).toBe('0000000001000-0001-nodeA');
    expect(third).toBe('0000000002000-0000-nodeA');
  });

  it('compare matches String.compareTo semantics', () => {
    const a = '0000000001000-0000-nodeA';
    const b = '0000000002000-0000-nodeB';

    expect(HlcClock.compare(a, b)).toBe(-1);
    expect(HlcClock.compare(b, a)).toBe(1);
    expect(HlcClock.compare(a, a)).toBe(0);
  });
});
