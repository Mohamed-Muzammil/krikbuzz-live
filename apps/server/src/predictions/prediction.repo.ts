// The only file with SQL for predictions.
import type pg from "pg";
import type { OverId } from "../matches/over.js";
import { BUCKETS, type Bucket, pointsFor } from "./scoring.js";
import type { LeaderboardRow, Prediction } from "./types.js";

// ---- Called while a ball is being saved, inside the same transaction ----

export async function openOvers(db: pg.PoolClient, matchId: string, overs: OverId[]): Promise<void> {
  await db.query(
    `INSERT INTO over_windows (match_id, loop, innings, over_no)
     SELECT $1, * FROM unnest($2::int[], $3::int[], $4::int[]) ON CONFLICT DO NOTHING`,
    [matchId, overs.map((o) => o.loop), overs.map((o) => o.innings), overs.map((o) => o.over)],
  );
}

/** The first ball is being bowled: no more predictions for this over. */
export async function lockOver(db: pg.PoolClient, matchId: string, over: OverId): Promise<void> {
  await db.query(
    "UPDATE over_windows SET status = 'locked' WHERE match_id = $1 AND loop = $2 AND innings = $3 AND over_no = $4 AND status = 'open'",
    [matchId, over.loop, over.innings, over.over],
  );
}

/** The over is finished: count its runs and give everyone their points. */
export async function settleOver(db: pg.PoolClient, matchId: string, over: OverId): Promise<void> {
  const key = [matchId, over.loop, over.innings, over.over];
  const { rows } = await db.query<{ runs: number }>(
    `SELECT sum(runs_batter + extra_runs)::int AS runs FROM balls
     WHERE match_id = $1 AND loop = $2 AND innings = $3 AND over_no = $4`,
    key,
  );
  const runs = rows[0]!.runs;
  await db.query(
    `UPDATE predictions SET points = CASE bucket WHEN '0-5' THEN $5::int WHEN '6-10' THEN $6::int ELSE $7::int END
     WHERE match_id = $1 AND loop = $2 AND innings = $3 AND over_no = $4`,
    [...key, ...BUCKETS.map((bucket) => pointsFor(bucket, runs))],
  );
  await db.query(
    "UPDATE over_windows SET status = 'settled', runs = $5 WHERE match_id = $1 AND loop = $2 AND innings = $3 AND over_no = $4",
    [...key, runs],
  );
}

/** The innings ended early, so its remaining overs will never be bowled. */
export async function voidRemainingOvers(db: pg.PoolClient, matchId: string, loop: number, innings: number): Promise<void> {
  await db.query("UPDATE over_windows SET status = 'void' WHERE match_id = $1 AND loop = $2 AND innings = $3 AND status = 'open'", [
    matchId,
    loop,
    innings,
  ]);
}

// ---- Called by fans ----

export type SaveResult = "saved" | "already_predicted" | "locked";

/**
 * Save a guess only if the over is still open. FOR SHARE makes this wait if the first
 * ball is being saved at this very moment, and then checks "open" again. So a guess
 * can never sneak in after the over has started. The primary key allows one per fan.
 */
export async function savePrediction(
  pool: pg.Pool,
  userId: string,
  matchId: string,
  innings: number,
  over: number,
  bucket: Bucket,
): Promise<SaveResult> {
  const { rows } = await pool.query<{ open: boolean; saved: boolean }>(
    `WITH open_over AS (
       SELECT loop FROM over_windows
       WHERE match_id = $2 AND innings = $3 AND over_no = $4 AND status = 'open'
       FOR SHARE
     ), saved AS (
       INSERT INTO predictions (user_id, match_id, loop, innings, over_no, bucket)
       SELECT $1, $2, loop, $3, $4, $5 FROM open_over
       ON CONFLICT DO NOTHING
       RETURNING 1
     )
     SELECT EXISTS (SELECT 1 FROM open_over) AS open, EXISTS (SELECT 1 FROM saved) AS saved`,
    [userId, matchId, innings, over, bucket],
  );
  if (rows[0]!.saved) return "saved";
  return rows[0]!.open ? "already_predicted" : "locked";
}

export async function recentPredictions(pool: pg.Pool, userId: string, matchId: string): Promise<Prediction[]> {
  const { rows } = await pool.query<Prediction>(
    `SELECT p.loop, p.innings, p.over_no AS over, p.bucket, p.points, coalesce(w.status, 'settled') AS status, w.runs
     FROM predictions p
     LEFT JOIN over_windows w USING (match_id, loop, innings, over_no)
     WHERE p.user_id = $1 AND p.match_id = $2
     ORDER BY p.loop DESC, p.innings DESC, p.over_no DESC
     LIMIT 30`,
    [userId, matchId],
  );
  return rows;
}

/** Most points first. If equal, more exact guesses first. Fans equal on both share a rank. */
export async function leaderboard(pool: pg.Pool, matchId: string): Promise<LeaderboardRow[]> {
  const { rows } = await pool.query<LeaderboardRow>(
    `SELECT rank() OVER (ORDER BY sum(p.points) DESC, count(*) FILTER (WHERE p.points = 10) DESC)::int AS rank,
            u.id AS "userId", u.name, sum(p.points)::int AS points,
            count(*) FILTER (WHERE p.points = 10)::int AS exact, count(*)::int AS overs
     FROM predictions p JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1 AND p.points IS NOT NULL
     GROUP BY u.id, u.name
     ORDER BY rank, u.name
     LIMIT 50`,
    [matchId],
  );
  return rows;
}
