// Demo matches: each is a list of ball outcomes generated from a seed.

import { applyBall, newMatch } from "./engine.js";
import { createRandom, pickWeighted, type Weighted } from "./random.js";
import { DEMO_TEAMS } from "./teams.js";
import type { Delivery, MatchState, Outcome, Team, WicketKind } from "./types.js";

/** Picked from 3,000 seeds because they are fun to watch. */
export const DEMO_SEEDS = [
  1042, // 167/7 v 168/7, won off the very last ball
  2751, // 189/6 v 184/3, lots of sixes
  2268, // 140 all out v 139/9, won by 1 run
] as const;
export const DEMO_SEED = DEMO_SEEDS[0];

export function nextSeed(seed: number): number {
  const index = (DEMO_SEEDS as readonly number[]).indexOf(seed);
  return DEMO_SEEDS[(index + 1) % DEMO_SEEDS.length]!;
}

const ball = (runsBatter: number, extra: Outcome["extra"] = null, extraRuns = 0): Outcome => ({
  runsBatter,
  extra,
  extraRuns,
  wicket: null,
});

// Rough T20 frequencies, out of 100.
// Works out to about 8 runs an over and a wicket every 3 to 4 overs.
const OUTCOMES: readonly Weighted<Outcome | "wicket">[] = [
  { value: ball(0), weight: 33 },
  { value: ball(1), weight: 30 },
  { value: ball(2), weight: 8 },
  { value: ball(3), weight: 1 },
  { value: ball(4), weight: 11 },
  { value: ball(6), weight: 4 },
  { value: "wicket", weight: 5 },
  { value: ball(0, "wide", 1), weight: 3 },
  { value: ball(0, "noball", 1), weight: 1 },
  { value: ball(0, "legbye", 1), weight: 2 },
  { value: ball(0, "bye", 1), weight: 1 },
];

const WICKETS: readonly Weighted<WicketKind>[] = [
  { value: "caught", weight: 50 },
  { value: "bowled", weight: 25 },
  { value: "lbw", weight: 15 },
  { value: "runout", weight: 10 },
];

function randomOutcome(random: () => number): Outcome {
  const picked = pickWeighted(random, OUTCOMES);
  if (picked === "wicket") return { ...ball(0), wicket: pickWeighted(random, WICKETS) };
  return { ...picked };
}

export function generateScript(seed: number, overs = 20, teams: [Team, Team] = DEMO_TEAMS): Outcome[] {
  const random = createRandom(seed);
  let state = newMatch(teams, overs);
  const script: Outcome[] = [];
  while (!state.finished) {
    const outcome = randomOutcome(random);
    script.push(outcome);
    state = applyBall(state, outcome).state;
  }
  return script;
}

export function playScript(
  script: readonly Outcome[],
  overs = 20,
  teams: [Team, Team] = DEMO_TEAMS,
): { deliveries: Delivery[]; final: MatchState } {
  let state = newMatch(teams, overs);
  const deliveries: Delivery[] = [];
  for (const outcome of script) {
    const step = applyBall(state, outcome);
    state = step.state;
    deliveries.push(step.delivery);
  }
  return { deliveries, final: state };
}
