import { describe, expect, it } from "vitest";
import { DEMO_SEED, generateScript, playScript } from "./script.js";

describe("match script", () => {
  it("the same seed always gives the same match", () => {
    expect(generateScript(DEMO_SEED)).toEqual(generateScript(DEMO_SEED));
  });

  it("a different seed gives a different match", () => {
    expect(generateScript(1)).not.toEqual(generateScript(2));
  });

  it("the demo match plays to a finish exactly on its last ball", () => {
    const script = generateScript(DEMO_SEED);
    const { final } = playScript(script);
    expect(final.finished).toBe(true);
    expect(final.innings).toHaveLength(2);
    expect(final.result).toMatch(/won by|tied/);
  });

  // Check the rules hold for lots of different matches, not just one.
  it("the numbers always add up, across 300 random matches", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const { deliveries, final } = playScript(generateScript(seed));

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
    for (let seed = 1; seed <= 300; seed++) {
      const first = playScript(generateScript(seed)).final.innings[0]!;
      runs += first.runs;
      balls += first.legalBalls;
    }
    const perOver = (runs * 6) / balls;
    expect(perOver).toBeGreaterThan(6);
    expect(perOver).toBeLessThan(10);
  });
});
