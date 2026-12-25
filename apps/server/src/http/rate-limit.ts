/** Allows `max` actions per key in any `windowMs` period. Kept in memory. */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();
  private lastCleanUp = 0;

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  /** How long this key must wait, in ms. 0 means it can go ahead. */
  waitTime(key: string, now = Date.now()): number {
    const recent = this.recent(key, now);
    return recent.length < this.max ? 0 : recent[0]! + this.windowMs - now;
  }

  /** Count one action. Returns 0 if allowed, or how long to wait in ms. */
  take(key: string, now = Date.now()): number {
    const wait = this.waitTime(key, now);
    if (wait === 0) this.hits.set(key, [...this.recent(key, now), now]);
    this.cleanUp(now);
    return wait;
  }

  private recent(key: string, now: number): number[] {
    return (this.hits.get(key) ?? []).filter((time) => time > now - this.windowMs);
  }

  /** Forget keys nobody used lately, so the memory can't grow forever. */
  private cleanUp(now: number): void {
    if (now - this.lastCleanUp < this.windowMs) return;
    this.lastCleanUp = now;
    for (const key of this.hits.keys()) if (this.recent(key, now).length === 0) this.hits.delete(key);
  }
}
