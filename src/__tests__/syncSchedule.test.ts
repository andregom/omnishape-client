import { afterEach, describe, expect, it, vi } from 'vitest';
import { startSyncReminder, SYNC_PROMPT_INTERVAL_MS } from '../ui/syncSchedule';

afterEach(() => vi.useRealTimers());

describe('sync reminder (every 10 min, asks — never syncs by itself)', () => {
  it('fires every interval until stopped', () => {
    vi.useFakeTimers();
    const due = vi.fn();
    const stop = startSyncReminder(due);
    expect(SYNC_PROMPT_INTERVAL_MS).toBe(600_000);
    vi.advanceTimersByTime(SYNC_PROMPT_INTERVAL_MS - 1);
    expect(due).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(due).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(SYNC_PROMPT_INTERVAL_MS);
    expect(due).toHaveBeenCalledTimes(2);
    stop();
    vi.advanceTimersByTime(SYNC_PROMPT_INTERVAL_MS * 3);
    expect(due).toHaveBeenCalledTimes(2);
  });
});
