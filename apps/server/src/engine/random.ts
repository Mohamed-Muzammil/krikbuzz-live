// A seeded random number generator.
// Same seed in = same numbers out, every time, on every machine.
// That is what makes our pretend match repeatable (the "recorded dice" idea).

/** mulberry32: a tiny, well known generator. Returns numbers from 0 (included) to 1 (not included). */
export function createRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Weighted<T> {
  value: T;
  weight: number;
}

/** Pick one item, where a bigger weight means it comes up more often. */
export function pickWeighted<T>(random: () => number, items: readonly Weighted<T>[]): T {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let roll = random() * total;
  for (const item of items) {
    roll -= item.weight;
    if (roll < 0) return item.value;
  }
  return items[items.length - 1]!.value; // only reached through rounding
}
