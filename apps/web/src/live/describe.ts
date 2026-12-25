// Turns the facts of a ball into words. No numbers are made up here.
import type { Ball } from "./liveMatch";

const HOW_OUT = { bowled: "bowled", caught: "caught", lbw: "leg before wicket", runout: "run out" };
const EXTRA = { wide: ["Wide", "wd"], noball: ["No-ball", "nb"], bye: ["Bye", "b"], legbye: ["Leg-bye", "lb"] } as const;

export type Tone = "wicket" | "six" | "four" | "extra" | "run" | "dot";

export const ballRuns = (ball: Ball) => ball.runsBatter + ball.extraRuns;

export function tone(ball: Ball): Tone {
  if (ball.wicket) return "wicket";
  if (ball.runsBatter === 6) return "six";
  if (ball.runsBatter === 4) return "four";
  if (ball.extraType) return "extra";
  return ball.runsBatter > 0 ? "run" : "dot";
}

/** The short mark a scorer would write in the book. */
export function mark(ball: Ball): string {
  if (ball.wicket) return "W";
  if (ball.extraType) return `${ballRuns(ball) > 1 ? ballRuns(ball) : ""}${EXTRA[ball.extraType][1]}`;
  return ball.runsBatter === 0 ? "•" : String(ball.runsBatter);
}

export function describe(ball: Ball): string {
  if (ball.wicket) return `Out! ${ball.wicket.playerOut}, ${HOW_OUT[ball.wicket.kind]}`;
  const bat = ball.runsBatter === 6 ? "Six!" : ball.runsBatter === 4 ? "Four!" : `${ball.runsBatter} run${ball.runsBatter === 1 ? "" : "s"}`;
  if (ball.extraType) return ball.runsBatter > 0 ? `${EXTRA[ball.extraType][0]} and ${bat.toLowerCase()}` : EXTRA[ball.extraType][0];
  return ball.runsBatter === 0 ? "No run" : bat;
}

export interface Over {
  key: string;
  innings: number;
  number: number;
  bowler: string;
  balls: Ball[]; // oldest first
}

/** Groups balls into overs, newest over first. */
export function toOvers(balls: Ball[]): Over[] {
  const overs: Over[] = [];
  for (const ball of balls) {
    const key = `${ball.loop}-${ball.innings}-${ball.over}`;
    if (overs.at(-1)?.key !== key) overs.push({ key, innings: ball.innings, number: ball.over, bowler: ball.bowler, balls: [] });
    overs.at(-1)!.balls.push(ball);
  }
  return overs.reverse();
}
