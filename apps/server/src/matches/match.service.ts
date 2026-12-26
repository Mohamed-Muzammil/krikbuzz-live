import type pg from "pg";
import { plainLine } from "../commentary/lines.js";
import { inTransaction } from "../db/pool.js";
import { applyBall, newMatch, runRate } from "../engine/engine.js";
import { generateScript, nextSeed } from "../engine/script.js";
import type { Delivery, Outcome } from "../engine/types.js";
import * as predictions from "../predictions/prediction.repo.js";
import * as repo from "./match.repo.js";
import { endsInnings, endsOver, nextOver, type OverId } from "./over.js";
import type { BallEvent } from "./types.js";

export const LOOPS_KEPT = 3; // about 750 balls, or half an hour of play

/** Gives the commentary for a ball. Must be instant, because the match waits for it. */
export type LineFor = (seed: number, position: number, ball: Delivery) => string;

const scripts = new Map<string, Outcome[]>();

/** The script is always the same for a seed, so make it once and remember it. */
function scriptFor(match: repo.MatchRow): Outcome[] {
  const key = `${match.seed}:${match.overs}`;
  let script = scripts.get(key);
  if (!script) {
    script = generateScript(match.seed, match.overs, match.state.teams);
    scripts.set(key, script);
  }
  return script;
}

/**
 * Bowl the next ball and save it. Everything happens in one transaction, so the
 * score, the ball and its seq can never disagree. The caller sends the ball to
 * fans only after this returns, so fans never see a ball that wasn't saved.
 */
export async function playNextBall(pool: pg.Pool, matchId: string, lineFor: LineFor = (_seed, position, ball) => plainLine(ball, position)): Promise<BallEvent> {
  return inTransaction(pool, async (db) => {
    const match = await repo.lockMatch(db, matchId);
    if (!match) throw new Error(`match ${matchId} does not exist`);
    let script = scriptFor(match);

    // Match over? Start the next one from ball one. seq keeps counting up.
    if (match.state.finished || match.script_position >= script.length) {
      match.loop += 1;
      match.seed = nextSeed(match.seed);
      script = scriptFor(match);
      match.script_position = 0;
      match.state = newMatch(match.state.teams, match.overs);
      await repo.deleteLoopsBefore(db, matchId, match.loop - LOOPS_KEPT + 1);
    }

    const { state, delivery } = applyBall(match.state, script[match.script_position]!);
    const innings = state.innings[delivery.innings - 1]!;
    const commentary = lineFor(match.seed, match.script_position, delivery);
    match.state = state;
    match.script_position += 1;
    match.last_seq += 1;

    const ball: BallEvent = {
      ...delivery,
      type: "ball",
      matchId,
      seq: match.last_seq,
      loop: match.loop,
      battingTeam: innings.battingTeam,
      scoreAfter: {
        ...delivery.scoreAfter,
        runRate: runRate(innings.runs, innings.legalBalls),
        target: innings.target,
        result: state.result,
      },
      commentary,
      emittedAt: new Date().toISOString(),
    };
    await repo.insertBall(db, ball);
    await updatePredictions(db, ball, match.overs);
    await repo.saveProgress(db, match);
    return ball;
  });
}

/** Lock, score and open overs. Same transaction as the ball, so they can't disagree. */
async function updatePredictions(db: pg.PoolClient, ball: BallEvent, oversPerSide: number): Promise<void> {
  if (ball.delivery === 1) {
    await predictions.lockOver(db, ball.matchId, ball);
    await predictions.openOvers(db, ball.matchId, upcomingOvers(ball, oversPerSide));
  }
  if (endsOver(ball, oversPerSide)) await predictions.settleOver(db, ball.matchId, ball);
  if (endsInnings(ball, oversPerSide)) await predictions.voidRemainingOvers(db, ball.matchId, ball.loop, ball.innings);
}

/** Every over left in this innings, and the first over of the next one. */
function upcomingOvers(ball: BallEvent, oversPerSide: number): OverId[] {
  const { loop, innings, over } = ball;
  const rest = Array.from({ length: oversPerSide - over }, (_, i) => ({ loop, innings, over: over + 1 + i }));
  return [...rest, nextOver({ ...ball, over: oversPerSide }, oversPerSide)];
}
