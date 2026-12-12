/**
 * Periodic sync REMINDER (REQUISITOS-2026-12-12 #10): every interval, ask the user whether to
 * sync now — never sync on its own. 10 minutes to start with; configurable later.
 */
export const SYNC_PROMPT_INTERVAL_MS = 10 * 60 * 1000;

/** Calls `onDue` every `intervalMs` until the returned stop function is called. */
export function startSyncReminder(onDue: () => void, intervalMs: number = SYNC_PROMPT_INTERVAL_MS): () => void {
  const timer = setInterval(onDue, intervalMs);
  return () => clearInterval(timer);
}
