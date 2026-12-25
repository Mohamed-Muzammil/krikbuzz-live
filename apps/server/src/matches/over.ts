// Small questions about where a match is. Pure, so the website uses this file too.
import type { BallEvent } from "./types.js";

type Ball = Pick<BallEvent, "loop" | "innings" | "over" | "legal" | "scoreAfter">;

export interface OverId {
  loop: number;
  innings: number;
  over: number;
}

/** Was this the last ball of its innings? */
export function endsInnings(ball: Ball, oversPerSide: number): boolean {
  const { wickets, overs, target, runs, result } = ball.scoreAfter;
  return result !== null || wickets === 10 || overs === `${oversPerSide}.0` || (target !== null && runs >= target);
}

/** Was this the last ball of its over? An over also ends when the innings does. */
export function endsOver(ball: Ball, oversPerSide: number): boolean {
  return (ball.legal && ball.scoreAfter.overs.endsWith(".0")) || endsInnings(ball, oversPerSide);
}

/** The first over that hasn't started yet: the one fans can still predict. */
export function nextOver(ball: Ball, oversPerSide: number): OverId {
  if (ball.over < oversPerSide && !endsInnings(ball, oversPerSide)) return { loop: ball.loop, innings: ball.innings, over: ball.over + 1 };
  return ball.innings === 1 ? { loop: ball.loop, innings: 2, over: 1 } : { loop: ball.loop + 1, innings: 1, over: 1 };
}
