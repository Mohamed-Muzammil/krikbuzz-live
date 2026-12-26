// The only file with SQL for matches and balls.
import type pg from "pg";
import type { MatchState } from "../engine/types.js";
import { HttpError } from "../http/errors.js";
import type { BallEvent } from "./types.js";

type Db = pg.Pool | pg.PoolClient;

export interface MatchRow {
  id: string;
  overs: number;
  seed: number;
  loop: number;
  script_position: number;
  last_seq: number;
  state: MatchState;
}

export async function createMatchIfMissing(db: Db, id: string, seed: number, state: MatchState): Promise<void> {
  await db.query(
    "INSERT INTO matches (id, overs, seed, state) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING",
    [id, state.overs, seed, JSON.stringify(state)],
  );
}

export async function listMatches(db: Db): Promise<MatchRow[]> {
  return (await db.query<MatchRow>("SELECT * FROM matches ORDER BY id")).rows;
}

export async function findMatch(db: Db, id: string): Promise<MatchRow | undefined> {
  if (id.includes("\0")) return undefined; // Postgres can't read this character
  return (await db.query<MatchRow>("SELECT * FROM matches WHERE id = $1", [id])).rows[0];
}

/** Same, but a missing match becomes a 404 reply. */
export async function requireMatch(db: Db, id: string): Promise<MatchRow> {
  const match = await findMatch(db, id);
  if (!match) throw matchNotFound();
  return match;
}

export const matchNotFound = () => new HttpError(404, "match_not_found", "There is no match with this id.");

/**
 * Locks the row, so only one ball can be bowled at a time. "NO KEY" lets fans save a guess
 * for this match meanwhile. With a plain FOR UPDATE, the ball and a guess could block each other.
 */
export async function lockMatch(db: pg.PoolClient, id: string): Promise<MatchRow | undefined> {
  return (await db.query<MatchRow>("SELECT * FROM matches WHERE id = $1 FOR NO KEY UPDATE", [id])).rows[0];
}

export async function saveProgress(db: pg.PoolClient, match: MatchRow): Promise<void> {
  await db.query("UPDATE matches SET loop = $2, script_position = $3, last_seq = $4, state = $5, seed = $6 WHERE id = $1", [
    match.id,
    match.loop,
    match.script_position,
    match.last_seq,
    JSON.stringify(match.state),
    match.seed, // so a restart carries on with the same match
  ]);
}

export async function insertBall(db: pg.PoolClient, ball: BallEvent): Promise<void> {
  await db.query(
    `INSERT INTO balls (match_id, seq, loop, innings, over_no, delivery, legal, batting_team, batter, bowler,
                        runs_batter, extra_type, extra_runs, wicket_kind, player_out, score_after, emitted_at, commentary)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
    [
      ball.matchId,
      ball.seq,
      ball.loop,
      ball.innings,
      ball.over,
      ball.delivery,
      ball.legal,
      ball.battingTeam,
      ball.batter,
      ball.bowler,
      ball.runsBatter,
      ball.extraType,
      ball.extraRuns,
      ball.wicket?.kind ?? null,
      ball.wicket?.playerOut ?? null,
      JSON.stringify(ball.scoreAfter),
      ball.emittedAt,
      ball.commentary,
    ],
  );
}

/** Every saved ball after `since`, oldest first. */
export async function ballsSince(db: Db, matchId: string, since: number): Promise<BallEvent[]> {
  const { rows } = await db.query("SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq", [matchId, since]);
  return rows.map(toBallEvent);
}

/** Every ball of one play-through, up to a seq. */
export async function ballsOfLoop(db: Db, matchId: string, loop: number, upTo: number): Promise<BallEvent[]> {
  const { rows } = await db.query("SELECT * FROM balls WHERE match_id = $1 AND loop = $2 AND seq <= $3 ORDER BY seq", [matchId, loop, upTo]);
  return rows.map(toBallEvent);
}

export async function deleteLoopsBefore(db: pg.PoolClient, matchId: string, loop: number): Promise<void> {
  await db.query("DELETE FROM balls WHERE match_id = $1 AND loop < $2", [matchId, loop]);
  await db.query("DELETE FROM over_windows WHERE match_id = $1 AND loop < $2", [matchId, loop]);
}

function toBallEvent(row: any): BallEvent {
  return {
    type: "ball",
    matchId: row.match_id,
    seq: row.seq,
    loop: row.loop,
    innings: row.innings,
    over: row.over_no,
    delivery: row.delivery,
    legal: row.legal,
    battingTeam: row.batting_team,
    batter: row.batter,
    bowler: row.bowler,
    runsBatter: row.runs_batter,
    extraType: row.extra_type,
    extraRuns: row.extra_runs,
    wicket: row.wicket_kind ? { kind: row.wicket_kind, playerOut: row.player_out } : null,
    scoreAfter: row.score_after,
    commentary: row.commentary,
    emittedAt: row.emitted_at.toISOString(),
  };
}
