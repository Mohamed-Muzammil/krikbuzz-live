import { beforeAll, describe, expect, it } from "vitest";
import { DEMO_SEED, DEMO_SEEDS, generateScript, nextSeed, playScript } from "./script.js";

describe("match script", () => {
  it("the same seed always gives the same match", () => {
    expect(generateScript(DEMO_SEED)).toEqual(generateScript(DEMO_SEED));
  });

  it("a different seed gives a different match", () => {
    expect(generateScript(1)).not.toEqual(generateScript(2));
  });

  it("the three demo matches are the ones we picked", () => {
    const played = DEMO_SEEDS.map((seed) => {
      const { final } = playScript(generateScript(seed));
      return [...final.innings.map((i) => `${i.runs}/${i.wickets}`), final.result];
    });
    expect(played).toEqual([
      ["167/7", "168/7", "Valley Vipers won by 3 wickets"],
      ["189/6", "184/3", "Harbour Hawks won by 5 runs"],
      ["140/10", "139/9", "Harbour Hawks won by 1 run"],
    ]);
  });

  it("goes through the matches in order, then starts again", () => {
    const [a, b, c] = DEMO_SEEDS;
    expect([a, b, c].map(nextSeed)).toEqual([b, c, a]);
    expect(nextSeed(2026)).toBe(a); // a match from before we had three
  });

  // Check the rules hold for lots of different matches, not just one.
  // Playing them takes a few seconds, so both tests below share the same 300.
  let matches: ReturnType<typeof playScript>[] = [];
  beforeAll(() => {
    matches = Array.from({ length: 300 }, (_, i) => playScript(generateScript(i + 1)));
  }, 60_000);

  it("the numbers always add up, across 300 random matches", { timeout: 30_000 }, () => {
    expect(matches).toHaveLength(300);
    for (const { deliveries, final } of matches) {
      for (const inn of final.innings) {
        const batterRuns = inn.batters.reduce((sum, b) => sum + b.runs, 0);
        expect(batterRuns + inn.extras).toBe(inn.runs);
        expect(inn.legalBalls).toBeLessThanOrEqual(120);
        expect(inn.wickets).toBeLessThanOrEqual(10);

        // No bowler bowls more than 4 overs.
        for (const bowler of inn.bowlers) expect(bowler.legalBalls).toBeLessThanOrEqual(24);
      }

      // Overs go 1, 2, 3... with no gaps inside each innings.
      for (const innings of [1, 2]) {
        const overs = deliveries.filter((d) => d.innings === innings).map((d) => d.over);
        for (let i = 1; i < overs.length; i++) {
          expect(overs[i]! - overs[i - 1]!).toBeGreaterThanOrEqual(0);
          expect(overs[i]! - overs[i - 1]!).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("feels like a real T20 on average", () => {
    let runs = 0;
    let balls = 0;
    for (const { final } of matches) {
      const first = final.innings[0]!;
      runs += first.runs;
      balls += first.legalBalls;
    }
    const perOver = (runs * 6) / balls;
    expect(perOver).toBeGreaterThan(6);
    expect(perOver).toBeLessThan(10);
  });
});
