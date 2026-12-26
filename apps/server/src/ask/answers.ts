// Answers about the match. Every number here is worked out from saved balls, never by AI.
import { oversText, runRate } from "../engine/engine.js";
import type { BatterStats, BowlerStats, InningsState, MatchState } from "../engine/types.js";
import type { BallEvent } from "../matches/types.js";

export const INTENTS = {
  score: "the current score, or the score of one innings",
  result: "who won, or the result",
  target: "the target",
  needed: "runs still needed, balls left or required run rate in the chase",
  run_rate: "the current run rate",
  top_scorer: "which batter has the most runs",
  batter: "how one named player is batting: runs, balls, strike rate or if they are out",
  best_bowler: "which bowler has the most wickets",
  bowler: "how one named player is bowling: wickets, runs given or economy",
  batting_now: "who is batting now",
  bowling_now: "who is bowling now",
  partnership: "the current partnership",
  last_wicket: "the last wicket, or who got out last",
  wickets: "how many wickets have fallen or who is out",
  last_over: "runs in the last finished over",
  over: "runs in one over, given by its number",
  best_over: "the over with the most runs",
  sixes: "how many sixes, by a player or in total",
  fours: "how many fours, by a player or in total",
  extras: "how many extras",
  cannot_answer: "anything else",
} as const;
export type Intent = keyof typeof INTENTS;

export interface Asked {
  intent: Intent;
  player?: string | undefined; // full name
  innings?: number | undefined; // 1 or 2
  over?: number | undefined;
}

const some = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const list = (items: string[]) => (items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const runsOf = (ball: BallEvent) => ball.runsBatter + ball.extraRuns;
const HOW_OUT = { bowled: "bowled", caught: "caught", lbw: "leg before wicket", runout: "run out" };

export const CANNOT_ANSWER = "I can't answer that from this match's data. I can tell you about the score, a player, an over, wickets, or the target.";

/** `balls`: every ball of the match being played now, oldest first. */
export function answer(asked: Asked, state: MatchState, balls: BallEvent[]): string {
  const current = state.innings.at(-1)!;
  const innings = asked.innings === undefined ? undefined : state.innings[asked.innings - 1];
  if (asked.innings !== undefined && !innings) return "The second innings hasn't started yet.";
  const chosen = innings ?? current;
  const both = innings ? [innings] : state.innings; // no innings named: look at the whole match
  const batters = both.flatMap((inn) => inn.batters);
  const inningsOver = (b: BatterStats) => state.innings.some((inn) => inn.complete && inn.batters.includes(b));
  const bowlers = both.flatMap((inn) => inn.bowlers);

  switch (asked.intent) {
    case "score":
      if (innings) return scoreLine(innings);
      if (state.finished) return `${state.result}. ${state.innings.map(scoreLine).join(" ")}`;
      return current.number === 2 ? `${scoreLine(current)} ${chaseLine(state)}` : scoreLine(current);

    case "result":
      return state.result ? `${state.result}.` : `The match is still on. ${scoreLine(current)}`;

    case "target":
      if (state.innings.length < 2) return `There is no target yet. ${current.battingTeam} are still batting first.`;
      return `${state.innings[1]!.battingTeam} need ${state.innings[1]!.target} to win.`;

    case "needed":
      if (state.finished) return `The match is over. ${state.result}.`;
      return current.number === 2 ? chaseLine(state) : `There is no chase yet. ${current.battingTeam} are still batting first.`;

    case "run_rate":
      if (chosen.legalBalls === 0) return `${chosen.battingTeam} haven't faced a ball yet.`;
      return `${chosen.battingTeam} ${chosen.complete ? "scored" : "are scoring"} at ${runRate(chosen.runs, chosen.legalBalls).toFixed(2)} runs an over.`;

    case "top_scorer": {
      const most = Math.max(...batters.map((b) => b.runs));
      if (most <= 0) return "Nobody has scored a run yet.";
      return `${list(batters.filter((b) => b.runs === most).map((b) => batterText(b, inningsOver(b))))}. That's the most ${innings ? `for ${innings.battingTeam}` : "in this match so far"}.`;
    }

    case "batter": {
      if (!asked.player) return noPlayer;
      const batter = state.innings.flatMap((inn) => inn.batters).find((b) => b.name === asked.player);
      if (!batter) return `${asked.player} hasn't batted in this match${state.finished ? "" : " yet"}.`;
      const rate = batter.balls > 0 ? ` Strike rate ${((batter.runs * 100) / batter.balls).toFixed(1)}.` : "";
      return `${batterText(batter, inningsOver(batter))}, with ${some(batter.fours, "four")} and ${batter.sixes} ${batter.sixes === 1 ? "six" : "sixes"}${batter.out ? ", and is out" : ""}.${rate}`;
    }

    case "best_bowler": {
      const best = bowlers.filter((b) => b.wickets > 0).sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);
      if (best.length === 0) return "No bowler has taken a wicket yet.";
      const equal = best.filter((b) => b.wickets === best[0]!.wickets && b.runs === best[0]!.runs);
      return `Best bowling so far: ${list(equal.map(bowlerText))}.`;
    }

    case "bowler": {
      if (!asked.player) return noPlayer;
      const bowler = state.innings.flatMap((inn) => inn.bowlers).find((b) => b.name === asked.player && b.legalBalls + b.runs > 0);
      if (!bowler) return `${asked.player} hasn't bowled in this match${state.finished ? "" : " yet"}.`;
      const economy = bowler.legalBalls > 0 ? ` Economy ${runRate(bowler.runs, bowler.legalBalls).toFixed(2)}.` : "";
      return `${bowlerText(bowler)}.${economy}`;
    }

    case "batting_now": {
      if (state.finished) return `The match is over. ${state.result}.`;
      const [striker, other] = [current.batters[current.striker]!, current.batters[current.nonStriker]!];
      return `${striker.name} is facing, on ${striker.runs} from ${some(striker.balls, "ball")}. ${other.name} is at the other end, on ${other.runs} from ${some(other.balls, "ball")}.`;
    }

    case "bowling_now":
      if (state.finished) return `The match is over. ${state.result}.`;
      return `${current.bowlers[current.currentBowler]!.name} is bowling for ${current.bowlingTeam}. So far: ${bowlerText(current.bowlers[current.currentBowler]!)}.`;

    case "partnership": {
      if (state.finished) return `The match is over. ${state.result}.`;
      const played = balls.filter((b) => b.innings === current.number);
      const since = played.slice(played.findLastIndex((b) => b.wicket) + 1);
      const names = list([current.batters[current.striker]!.name, current.batters[current.nonStriker]!.name]);
      return `${names} have put on ${some(since.reduce((sum, b) => sum + runsOf(b), 0), "run")} from ${some(since.filter((b) => b.legal).length, "ball")}.`;
    }

    case "last_wicket": {
      const ball = balls.findLast((b) => b.wicket && (asked.innings === undefined || b.innings === asked.innings));
      if (!ball) return "No wicket has fallen yet.";
      const out = state.innings[ball.innings - 1]!.batters.find((b) => b.name === ball.wicket!.playerOut)!;
      const by = ball.wicket!.kind === "runout" ? "" : `, with ${ball.bowler} bowling`;
      return `${out.name} was the last to go: ${HOW_OUT[ball.wicket!.kind]} for ${out.runs}${by}. ${ball.battingTeam} were ${ball.scoreAfter.runs} for ${ball.scoreAfter.wickets}.`;
    }

    case "wickets": {
      if (asked.player) return answer({ ...asked, intent: "bowler" }, state, balls);
      const out = chosen.batters.filter((b) => b.out);
      if (out.length === 0) return `${chosen.battingTeam} haven't lost a wicket yet.`;
      return `${chosen.battingTeam} have lost ${some(chosen.wickets, "wicket")}: ${list(out.map((b) => `${b.name} (${b.runs})`))}.`;
    }

    case "last_over": {
      const done = oversOf(balls, asked.innings).filter((over) => over.finished);
      return done.length === 0 ? "No over has finished yet." : overLine(done.at(-1)!);
    }

    case "over": {
      if (!asked.over) return "Which over? Ask me like this: how many runs in over 5?";
      const over = oversOf(balls, chosen.number).find((o) => o.number === asked.over);
      if (over) return overLine(over);
      if (asked.over > state.overs) return `There are only ${state.overs} overs in an innings.`;
      return `Over ${asked.over} ${chosen.complete ? "wasn't bowled" : "hasn't been bowled yet"} in the ${chosen.battingTeam} innings.`;
    }

    case "best_over": {
      const overs = oversOf(balls, asked.innings);
      if (overs.length === 0) return "No over has been bowled yet.";
      const most = Math.max(...overs.map((o) => o.runs));
      return `The most runs in one over so far: ${overs.filter((o) => o.runs === most).map(overLine).join(" ")}`;
    }

    case "sixes":
    case "fours": {
      const [key, one, many] = asked.intent === "sixes" ? (["sixes", "six", "sixes"] as const) : (["fours", "four", "fours"] as const);
      const count = (n: number) => `${n} ${n === 1 ? one : many}`;
      if (asked.player) {
        const batter = batters.find((b) => b.name === asked.player);
        return batter ? `${batter.name} has hit ${count(batter[key])}.` : answer({ intent: "batter", player: asked.player }, state, balls);
      }
      return both.map((inn) => `${inn.battingTeam} have hit ${count(inn.batters.reduce((sum, b) => sum + b[key], 0))}.`).join(" ");
    }

    case "extras":
      return both.map((inn) => `${inn.battingTeam} have got ${some(inn.extras, "extra")}.`).join(" ");

    case "cannot_answer":
      return CANNOT_ANSWER;
  }
}

const noPlayer = "I can't find that player in this match. Please use a name from one of the two teams.";

const batterText = (b: BatterStats, inningsOver = false) =>
  `${b.name} ${b.out || inningsOver ? "made" : "has"} ${b.runs}${inningsOver && !b.out ? " not out" : ""} from ${some(b.balls, "ball")}`;
const bowlerText = (b: BowlerStats) => `${b.name}, ${some(b.wickets, "wicket")} for ${some(b.runs, "run")} in ${oversText(b.legalBalls)} overs`;

function scoreLine(inn: InningsState): string {
  if (inn.legalBalls === 0 && inn.runs === 0) return `${inn.battingTeam} haven't started batting yet.`;
  return `${inn.battingTeam} ${inn.complete ? "finished on" : "are"} ${inn.runs} for ${inn.wickets} ${inn.complete ? "in" : "after"} ${oversText(inn.legalBalls)} overs.`;
}

function chaseLine(state: MatchState): string {
  const inn = state.innings[1]!;
  const runs = inn.target! - inn.runs;
  const left = state.overs * 6 - inn.legalBalls;
  return `${inn.battingTeam} need ${some(runs, "run")} from ${some(left, "ball")} to win, which is ${runRate(runs, left).toFixed(2)} an over.`;
}

interface Over {
  number: number;
  team: string;
  bowler: string;
  runs: number;
  wickets: number;
  finished: boolean;
}

function oversOf(balls: BallEvent[], innings?: number): Over[] {
  const overs = new Map<string, Over & { legal: number }>();
  for (const ball of balls) {
    if (innings !== undefined && ball.innings !== innings) continue;
    const key = `${ball.innings}-${ball.over}`;
    const over = overs.get(key) ?? { number: ball.over, team: ball.battingTeam, bowler: ball.bowler, runs: 0, wickets: 0, legal: 0, finished: false };
    over.runs += runsOf(ball);
    if (ball.wicket) over.wickets += 1;
    if (ball.legal) over.legal += 1;
    // Six legal balls, or the innings ended in the middle of it.
    over.finished = over.legal === 6 || ball.scoreAfter.wickets === 10 || ball.scoreAfter.result !== null;
    overs.set(key, over);
  }
  return [...overs.values()];
}

const overLine = (o: Over) =>
  `Over ${o.number} of the ${o.team} innings, bowled by ${o.bowler}: ${some(o.runs, "run")}${o.wickets > 0 ? ` and ${some(o.wickets, "wicket")}` : ""}${o.finished ? "" : " so far"}.`;
