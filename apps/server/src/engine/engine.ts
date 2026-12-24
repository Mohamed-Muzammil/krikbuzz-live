// The cricket rules. Pure functions: old state + one ball = new state.
// No database, no network, no clock, so every rule is easy to test.

import type { Delivery, InningsState, MatchState, Outcome, Team } from "./types.js";

const BOWLERS_PER_SIDE = 5; // the last 5 players in the list
const BALLS_PER_OVER = 6;
const ALL_OUT = 10;

/** "14.3" means 14 overs and 3 legal balls, which is 87 balls. */
export function oversText(legalBalls: number): string {
  return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
}

/** Runs per over, from balls (not from the "14.3" text, which isn't a real decimal). */
export function runRate(runs: number, legalBalls: number): number {
  if (legalBalls === 0) return 0;
  return Math.round((runs * BALLS_PER_OVER * 100) / legalBalls) / 100;
}

function startInnings(number: 1 | 2, batting: Team, bowling: Team, target: number | null): InningsState {
  const newBatter = (name: string) => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false });
  return {
    number,
    battingTeam: batting.name,
    bowlingTeam: bowling.name,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    target,
    batters: [newBatter(batting.players[0]!), newBatter(batting.players[1]!)],
    striker: 0,
    nonStriker: 1,
    bowlers: bowling.players
      .slice(-BOWLERS_PER_SIDE)
      .map((name) => ({ name, legalBalls: 0, runs: 0, wickets: 0 })),
    currentBowler: 0,
    deliveriesThisOver: 0,
    complete: false,
  };
}

export function newMatch(teams: [Team, Team], overs = 20): MatchState {
  return {
    overs,
    teams,
    innings: [startInnings(1, teams[0], teams[1], null)],
    finished: false,
    result: null,
  };
}

function swapStrike(inn: InningsState): void {
  [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
}

function resultText(first: InningsState, second: InningsState): string {
  const target = second.target!;
  if (second.runs >= target) {
    const left = ALL_OUT - second.wickets;
    return `${second.battingTeam} won by ${left} wicket${left === 1 ? "" : "s"}`;
  }
  if (second.runs === target - 1) return "Match tied";
  const margin = target - 1 - second.runs;
  return `${first.battingTeam} won by ${margin} run${margin === 1 ? "" : "s"}`;
}

/** Apply one ball. Returns a NEW state (the old one is never changed) and what happened. */
export function applyBall(state: MatchState, outcome: Outcome): { state: MatchState; delivery: Delivery } {
  if (state.finished) throw new Error("match is already finished");

  const next = structuredClone(state);
  const inn = next.innings[next.innings.length - 1]!;
  const over = Math.floor(inn.legalBalls / BALLS_PER_OVER) + 1;
  inn.deliveriesThisOver += 1;

  const striker = inn.batters[inn.striker]!;
  const bowler = inn.bowlers[inn.currentBowler]!;
  const { runsBatter, extra, extraRuns } = outcome;
  const legal = extra !== "wide" && extra !== "noball";
  const total = runsBatter + extraRuns;

  // Runs: everything goes to the team. Only bat runs go to the batter.
  inn.runs += total;
  inn.extras += extraRuns;
  striker.runs += runsBatter;
  if (runsBatter === 4) striker.fours += 1;
  if (runsBatter === 6) striker.sixes += 1;

  // A wide is not a ball faced. A no-ball is.
  if (extra !== "wide") striker.balls += 1;

  // Byes and leg-byes are not the bowler's fault.
  if (extra !== "bye" && extra !== "legbye") bowler.runs += total;

  // Only legal balls move the over forward. A wide or no-ball is bowled again.
  if (legal) {
    inn.legalBalls += 1;
    bowler.legalBalls += 1;
  }

  let wicket: Delivery["wicket"] = null;
  if (outcome.wicket) {
    striker.out = true;
    inn.wickets += 1;
    if (outcome.wicket !== "runout") bowler.wickets += 1; // a run-out isn't credited to the bowler
    wicket = { kind: outcome.wicket, playerOut: striker.name };
    if (inn.wickets < ALL_OUT) {
      const battingTeam = next.teams.find((t) => t.name === inn.battingTeam)!;
      inn.batters.push({ name: battingTeam.players[inn.batters.length]!, runs: 0, balls: 0, fours: 0, sixes: 0, out: false });
      inn.striker = inn.batters.length - 1; // new batter takes the striker's end
    }
  }

  // Odd runs that were actually run mean the batters swapped ends.
  // The 1 run penalty on a wide or no-ball isn't run, so it doesn't count.
  const ran = extra === "wide" || extra === "noball" ? runsBatter : runsBatter + extraRuns;
  if (ran % 2 === 1) swapStrike(inn);

  const delivery: Delivery = {
    innings: inn.number,
    over,
    delivery: inn.deliveriesThisOver,
    legal,
    batter: striker.name,
    bowler: bowler.name,
    runsBatter,
    extraType: extra,
    extraRuns,
    wicket,
    scoreAfter: { runs: inn.runs, wickets: inn.wickets, overs: oversText(inn.legalBalls) },
  };

  const overDone = legal && inn.legalBalls % BALLS_PER_OVER === 0;
  const inningsDone =
    inn.wickets === ALL_OUT ||
    inn.legalBalls === next.overs * BALLS_PER_OVER ||
    (inn.target !== null && inn.runs >= inn.target);

  if (inningsDone) {
    inn.complete = true;
    if (inn.number === 1) {
      next.innings.push(startInnings(2, next.teams[1], next.teams[0], inn.runs + 1));
    } else {
      next.finished = true;
      next.result = resultText(next.innings[0]!, inn);
    }
  } else if (overDone) {
    swapStrike(inn); // ends change after every over
    inn.deliveriesThisOver = 0;
    inn.currentBowler = over % BOWLERS_PER_SIDE; // next bowler; nobody bowls two overs in a row
  }

  return { state: next, delivery };
}
