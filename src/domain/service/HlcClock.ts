/**
 * Pure domain service: Hybrid Logical Clock.
 * Format: "{millis:013}-{counter:04}-{nodeId}" — zero-padded so that
 * lexicographic comparison equals causal ordering (LWW contract with the
 * server's HlcConflictResolver).
 */
export class HlcClock {
  private lastMillis = 0;
  private counter = 0;

  constructor(
    private readonly nodeId: string,
    private readonly now: () => number = () => Date.now(),
  ) {}

  tick(): string {
    const millis = this.now();
    this.counter = millis === this.lastMillis ? this.counter + 1 : 0;
    this.lastMillis = Math.max(millis, this.lastMillis);
    return HlcClock.format(this.lastMillis, this.counter, this.nodeId);
  }

  static format(millis: number, counter: number, nodeId: string): string {
    return `${millis.toString().padStart(13, '0')}-${counter
      .toString()
      .padStart(4, '0')}-${nodeId}`;
  }

  /** -1 when a < b, 0 when equal, 1 when a > b — matches String.compareTo. */
  static compare(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
  }
}
