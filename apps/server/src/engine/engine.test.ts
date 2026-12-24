import { describe, expect, it } from "vitest";
import { applyBall, newMatch, oversText, runRate } from "./engine.js";
import { DEMO_TEAMS } from "./teams.js";
import type { Delivery, MatchState, Outcome } from "./types.js";

const dot: Outcome = { runsBatter: 0, extra: null, extraRuns: 0, wicket: null };
const runs = (n: number): Outcome => ({ ...dot, runsBatter: n });
const wide: Outcome = { ...dot, extra: "wide", extraRuns: 1 };
const noBallFour: Outcome = { ...dot, runsBatter: 4, extra: "noball", extraRuns: 1 };
const legBye: Outcome = { ...dot, extra: "legbye", extraRuns: 1 };
const out = (kind: Outcome["wicket"]): Outcome => ({ ...dot, wicket: kind });

function play(balls: Outcome[], state: MatchState = newMatch(DEMO_TEAMS, 20)) {
  let delivery: Delivery | undefined;
  for (const b of balls) ({ state, delivery } = applyBall(state, b));
  return { state, inn: state.innings[state.innings.length - 1]!, delivery: delivery! };
}

describe("overs and run rate", () => {
  it("shows overs as overs.balls", () => {
    expect(oversText(87)).toBe("14.3");
    expect(oversText(6)).toBe("1.0");
    expect(oversText(0)).toBe("0.0");
  });

  it("works run rate out from balls, not from the 14.3 text", () => {
    expect(runRate(105, 61)).toBe(10.33); // 105 runs after 10.1 overs
    expect(runRate(0, 0)).toBe(0);
  });
});

describe("extras", () => {
  it("a wide gives the team 1 run, isn't a legal ball, and isn't faced", () => {
    const { inn } = play([wide]);
    expect(inn.runs).toBe(1);
    expect(inn.legalBalls).toBe(0);
    expect(inn.batters[0]!.balls).toBe(0);
    expect(inn.bowlers[0]!.runs).toBe(1);
  });

  it("an over with a wide has 7 deliveries", () => {
    const { delivery, inn } = play([dot, wide, dot, dot, dot, dot, dot]);
    expect(delivery.over).toBe(1);
    expect(delivery.delivery).toBe(7);
    expect(inn.legalBalls).toBe(6);
  });

  it("a no-ball hit for 4: team +5, batter +4 and a ball faced, not legal", () => {
    const { inn } = play([noBallFour]);
    expect(inn.runs).toBe(5);
    expect(inn.batters[0]!.runs).toBe(4);
    expect(inn.batters[0]!.balls).toBe(1);
    expect(inn.legalBalls).toBe(0);
  });

  it("a leg-bye counts for the team only, and the batters swap ends", () => {
    const { inn } = play([legBye]);
    expect(inn.runs).toBe(1);
    expect(inn.batters[0]!.runs).toBe(0);
    expect(inn.bowlers[0]!.runs).toBe(0);
    expect(inn.legalBalls).toBe(1);
    expect(inn.striker).toBe(1);
  });
});

describe("strike", () => {
  it("odd runs swap the batters, even runs don't", () => {
    expect(play([runs(1)]).inn.striker).toBe(1);
    expect(play([runs(2)]).inn.striker).toBe(0);
  });

  it("ends change after the over, so a single off the last ball keeps the strike", () => {
    const { inn } = play([dot, dot, dot, dot, dot, runs(1)]);
    expect(inn.striker).toBe(0);
  });

  it("a new bowler comes on each over", () => {
    const { inn } = play(Array(6).fill(dot));
    expect(inn.currentBowler).toBe(1);
  });
});

describe("wickets", () => {
  it("a bowled wicket goes to the bowler, a run-out doesn't", () => {
    expect(play([out("bowled")]).inn.bowlers[0]!.wickets).toBe(1);
    expect(play([out("runout")]).inn.bowlers[0]!.wickets).toBe(0);
  });

  it("the next batter comes in at the striker's end", () => {
    const { inn, delivery } = play([out("caught")]);
    expect(delivery.wicket).toEqual({ kind: "caught", playerOut: "Aarav Kulkarni" });
    expect(inn.batters[inn.striker]!.name).toBe("Ishaan Rao");
  });

  it("10 wickets ends the innings and sets the target", () => {
    const { state } = play([runs(4), ...Array(10).fill(out("bowled"))]);
    expect(state.innings[0]!.complete).toBe(true);
    expect(state.innings[1]!.target).toBe(5);
  });
});

describe("end of the match", () => {
  it("stops as soon as the chasing side passes the target", () => {
    const twoOvers = newMatch(DEMO_TEAMS, 1);
    const { state } = play([runs(4), ...Array(5).fill(dot), runs(6)], twoOvers);
    expect(state.finished).toBe(true);
    expect(state.result).toBe("Valley Vipers won by 10 wickets");
  });

  it("the side batting first wins when the chase falls short", () => {
    const { state } = play([runs(6), ...Array(5).fill(dot), ...Array(6).fill(dot)], newMatch(DEMO_TEAMS, 1));
    expect(state.result).toBe("Harbour Hawks won by 6 runs");
  });

  it("refuses a ball after the match is over", () => {
    const { state } = play([...Array(6).fill(dot), runs(1)], newMatch(DEMO_TEAMS, 1));
    expect(() => applyBall(state, dot)).toThrow("already finished");
  });

  it("never changes the old state", () => {
    const start = newMatch(DEMO_TEAMS, 20);
    applyBall(start, runs(4));
    expect(start.innings[0]!.runs).toBe(0);
  });
});
