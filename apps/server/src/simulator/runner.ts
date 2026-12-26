// Keeps a match moving: one ball every 2.8 seconds, forever.
//
// Two servers may be running for a moment (during a deploy). A database lock makes
// sure only one of them bowls. The other just follows, and takes over if the first stops.
import type pg from "pg";
import { ballsSince } from "../matches/match.repo.js";
import { type LineFor, playNextBall } from "../matches/match.service.js";
import { leaderboard } from "../predictions/prediction.repo.js";
import { endsOver } from "../matches/over.js";
import type { BallEvent } from "../matches/types.js";
import type { Hub } from "../realtime/hub.js";

interface Options {
  ballEveryMs?: number;
  overs?: number; // overs per side
  lineFor?: LineFor; // commentary
  followEveryMs?: number; // also how long we wait after an error
}

export class MatchRunner {
  private stopped = false;
  private wake: () => void = () => {};
  private done: Promise<void> = Promise.resolve();
  private lockConnection: pg.PoolClient | null = null;
  private readonly ballEveryMs: number;
  private readonly followEveryMs: number;
  private readonly overs: number;
  private readonly lineFor: LineFor | undefined;

  constructor(
    private readonly pool: pg.Pool,
    private readonly hub: Hub,
    private readonly matchId: string,
    options: Options = {},
  ) {
    this.ballEveryMs = options.ballEveryMs ?? 2_800;
    this.followEveryMs = options.followEveryMs ?? 500;
    this.overs = options.overs ?? 20;
    this.lineFor = options.lineFor;
  }

  start(): void {
    this.done = this.run();
  }

  /** Finish the current ball, then give up the lock. */
  async stop(): Promise<void> {
    this.stopped = true;
    this.wake();
    await this.done;
    this.dropLock();
  }

  get isBowling(): boolean {
    return this.lockConnection !== null;
  }

  private async run(): Promise<void> {
    let nextBallAt = Date.now();
    while (!this.stopped) {
      try {
        if (!this.isBowling && !(await this.tryLock())) {
          await this.sync();
          await this.sleep(this.followEveryMs);
          nextBallAt = Date.now();
          continue;
        }

        await this.bowl();

        // Count from the planned time, not from now, so small delays don't add up.
        nextBallAt = Math.max(nextBallAt + this.ballEveryMs, Date.now());
        await this.sleep(nextBallAt - Date.now());
      } catch (error) {
        console.error("Could not bowl the next ball, trying again:", (error as Error).message);
        await this.sleep(this.followEveryMs);
      }
    }
  }

  /** Save one ball, then send it to fans. */
  async bowl(): Promise<BallEvent> {
    const ball = await playNextBall(this.pool, this.matchId, this.lineFor);
    if (!this.hub.publish(ball)) await this.sync();
    else if (this.isOverEnd(ball)) void this.sendLeaderboard();
    return ball;
  }

  /** Send any saved balls that this server hasn't sent yet. */
  private async sync(): Promise<void> {
    const balls = await ballsSince(this.pool, this.matchId, this.hub.lastSeq(this.matchId));
    for (const ball of balls) this.hub.publish(ball);
    if (balls.some((ball) => this.isOverEnd(ball))) void this.sendLeaderboard();
  }

  private isOverEnd(ball: BallEvent): boolean {
    return endsOver(ball, this.overs);
  }

  /** Points only change when an over ends, so that's the only time we work this out. */
  private async sendLeaderboard(): Promise<void> {
    try {
      const rows = await leaderboard(this.pool, this.matchId);
      this.hub.broadcast(this.matchId, { type: "leaderboard", matchId: this.matchId, leaderboard: rows });
    } catch (error) {
      console.error("Could not send the leaderboard:", (error as Error).message); // the match goes on
    }
  }

  private async tryLock(): Promise<boolean> {
    const db = await this.pool.connect();
    try {
      const { rows } = await db.query("SELECT pg_try_advisory_lock(hashtext($1)) AS ok", [`krikbuzz:runner:${this.matchId}`]);
      if (!rows[0].ok) {
        db.release();
        return false;
      }
    } catch (error) {
      db.release(true);
      throw error;
    }
    // The lock lives as long as this connection. If it drops, we stop bowling and try again.
    db.on("error", () => this.dropLock());
    this.lockConnection = db;
    console.log(`This server is now bowling match ${this.matchId}`);
    return true;
  }

  private dropLock(): void {
    this.lockConnection?.release(true); // closing the connection frees the lock
    this.lockConnection = null;
  }

  private sleep(ms: number): Promise<void> {
    if (this.stopped) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      this.wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }
}
