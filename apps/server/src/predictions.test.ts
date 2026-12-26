// Predictions against a real Postgres. Needs TEST_DATABASE_URL (GitHub sets it).
import { randomUUID } from "node:crypto";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { Tokens } from "./auth/tokens.js";
import { createFan } from "./auth/user.repo.js";
import { migrate } from "./db/migrate.js";
import { createPool } from "./db/pool.js";
import { newMatch } from "./engine/engine.js";
import { DEMO_TEAMS } from "./engine/teams.js";
import { ballsSince, createMatchIfMissing, lockMatch } from "./matches/match.repo.js";
import { playNextBall } from "./matches/match.service.js";
import { endsInnings, endsOver, nextOver } from "./matches/over.js";
import type { BallEvent } from "./matches/types.js";
import { bucketFor, pointsFor } from "./predictions/scoring.js";
import { Hub } from "./realtime/hub.js";
import { MatchRunner } from "./simulator/runner.js";

describe("prediction rules", () => {
  it("puts runs in the right bucket", () => {
    expect([0, 5, 6, 10, 11, 30].map(bucketFor)).toEqual(["0-5", "0-5", "6-10", "6-10", "11+", "11+"]);
  });

  it("gives 10 for the right bucket, 3 for the next one, 0 for two away", () => {
    expect([pointsFor("0-5", 5), pointsFor("0-5", 6), pointsFor("0-5", 11)]).toEqual([10, 3, 0]);
    expect([pointsFor("6-10", 5), pointsFor("6-10", 6), pointsFor("6-10", 11)]).toEqual([3, 10, 3]);
    expect([pointsFor("11+", 5), pointsFor("11+", 6), pointsFor("11+", 11)]).toEqual([0, 3, 10]);
  });

  it("knows which over comes next, also across innings and loops", () => {
    const at = (loop: number, innings: number, over: number, score = {}) =>
      ({ loop, innings, over, legal: true, scoreAfter: { runs: 10, wickets: 2, overs: `${over - 1}.3`, target: null, result: null, ...score } }) as BallEvent;
    expect(nextOver(at(1, 1, 4), 20)).toEqual({ loop: 1, innings: 1, over: 5 });
    expect(nextOver(at(1, 1, 20), 20)).toEqual({ loop: 1, innings: 2, over: 1 });
    expect(nextOver(at(1, 1, 7, { wickets: 10 }), 20)).toEqual({ loop: 1, innings: 2, over: 1 });
    expect(nextOver(at(1, 2, 7, { target: 10, runs: 10 }), 20)).toEqual({ loop: 2, innings: 1, over: 1 });
  });
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("predictions", () => {
  const tokens = new Tokens("x".repeat(32));
  const OVERS = 3;
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let matchId: string;

  beforeAll(async () => {
    if (!["localhost", "127.0.0.1"].includes(new URL(url!).hostname)) throw new Error("tests only run on a local database");
    pool = createPool(url!);
    await migrate(pool);
  });
  beforeEach(async () => {
    matchId = `test-${randomUUID()}`;
    await createMatchIfMissing(pool, matchId, 7, newMatch(DEMO_TEAMS, OVERS));
    app = createApp({ pool, tokens });
  });
  afterAll(() => pool.end());

  async function newFan(name = "Fan") {
    const user = await createFan(pool, `${randomUUID()}@example.com`, name, "not-a-real-hash");
    const auth = `Bearer ${await tokens.create(user!.id)}`;
    return {
      id: user!.id,
      guess: (innings: number, over: number, bucket: string) =>
        request(app).post(`/api/matches/${matchId}/predictions`).set("Authorization", auth).send({ innings, over, bucket }),
      mine: async () => (await request(app).get(`/api/matches/${matchId}/predictions`).set("Authorization", auth)).body.predictions,
    };
  }
  const board = async () => (await request(app).get(`/api/matches/${matchId}/leaderboard`)).body.leaderboard;

  async function playUntil(done: (ball: BallEvent) => boolean): Promise<BallEvent> {
    for (;;) {
      const ball = await playNextBall(pool, matchId);
      if (done(ball)) return ball;
    }
  }
  const runsInOver = async (innings: number, over: number) =>
    (await ballsSince(pool, matchId, 0)).filter((b) => b.loop === 1 && b.innings === innings && b.over === over).reduce((n, b) => n + b.runsBatter + b.extraRuns, 0);

  it("a guess is saved, locked when the over starts, and scored when it ends", async () => {
    await playNextBall(pool, matchId); // over 1 has started
    const [a, b, c] = [await newFan("Asha"), await newFan("Bala"), await newFan("Chitra")];
    expect((await a.guess(1, 2, "0-5")).status).toBe(201);
    expect((await b.guess(1, 2, "6-10")).status).toBe(201);
    expect((await c.guess(1, 2, "11+")).status).toBe(201);
    expect(await board()).toEqual([]); // no points before the over is done

    await playUntil((ball) => ball.over === 2);
    const late = await (await newFan()).guess(1, 2, "0-5");
    expect(late.status).toBe(409);
    expect(late.body.error).toBe("over_locked");

    await playUntil((ball) => endsOver(ball, OVERS));
    const runs = await runsInOver(1, 2);
    expect((await a.mine())[0]).toEqual({ loop: 1, innings: 1, over: 2, bucket: "0-5", points: pointsFor("0-5", runs), status: "settled", runs });
    const rows = await board();
    expect(rows.map((r: any) => r.points)).toEqual([pointsFor("0-5", runs), pointsFor("6-10", runs), pointsFor("11+", runs)].sort((x, y) => y - x));
    expect(rows[0]).toMatchObject({ rank: 1, points: 10, exact: 1, overs: 1 });
    expect(JSON.stringify(rows)).not.toContain("@"); // emails stay private
  });

  it("50 guesses at the same moment: one is saved, 49 are refused", async () => {
    await playNextBall(pool, matchId);
    const fan = await newFan();
    const replies = await Promise.all(Array.from({ length: 50 }, () => fan.guess(1, 2, "6-10")));
    expect(replies.filter((r) => r.status === 201)).toHaveLength(1);
    expect(replies.filter((r) => r.status === 409 && r.body.error === "already_predicted")).toHaveLength(49);
  });

  it("nobody can sneak a guess in while the first ball is being saved", async () => {
    await playUntil((ball) => endsOver(ball, OVERS));
    const fan = await newFan();

    // Hold the ball's transaction open half way, exactly like a slow moment in real life.
    const ball = await pool.connect();
    await ball.query("BEGIN");
    await ball.query("UPDATE over_windows SET status = 'locked' WHERE match_id = $1 AND loop = 1 AND innings = 1 AND over_no = 2", [matchId]);
    const guess = fan.guess(1, 2, "11+").then((r) => r); // starts now, has to wait
    await new Promise((resolve) => setTimeout(resolve, 150));
    await ball.query("COMMIT");
    ball.release();

    expect((await guess).status).toBe(409);
    expect(await fan.mine()).toEqual([]);
  });

  it("a guess doesn't have to wait for a ball that is being saved, so the two can't block each other", async () => {
    await playNextBall(pool, matchId);
    const fan = await newFan();
    const ball = await pool.connect();
    await ball.query("BEGIN");
    await lockMatch(ball, matchId);
    const reply = await Promise.race([fan.guess(1, 2, "11+"), new Promise<null>((resolve) => setTimeout(resolve, 2_000, null))]);
    await ball.query("ROLLBACK");
    ball.release();
    expect(reply?.status).toBe(201);
  });

  it("the first over of the next innings and the next match can be predicted", async () => {
    const fan = await newFan();
    await playNextBall(pool, matchId);
    expect((await fan.guess(2, 1, "6-10")).status).toBe(201);
    await playUntil((ball) => ball.innings === 2);
    expect((await fan.guess(1, 1, "0-5")).status).toBe(201); // over 1 of the next match
    expect((await fan.mine())[0]).toMatchObject({ loop: 2, innings: 1, over: 1, status: "open" });
    await playUntil((ball) => ball.loop === 2 && endsOver(ball, OVERS));
    expect((await fan.mine()).map((p: any) => p.status)).toEqual(["settled", "settled"]);
  });

  it("overs that are never bowled give no points", async () => {
    await playUntil((ball) => ball.innings === 2);
    const fan = await newFan();
    await fan.guess(2, OVERS, "0-5");
    // Pretend the chase needs only 1 run, so the innings ends early.
    await pool.query("UPDATE matches SET state = jsonb_set(state, '{innings,1,target}', '1') WHERE id = $1", [matchId]);
    await playUntil((ball) => endsInnings(ball, OVERS));
    expect((await fan.mine())[0]).toMatchObject({ status: "void", points: null });
    expect(await board()).toEqual([]);
  });

  it("refuses bad guesses and unknown matches", async () => {
    const fan = await newFan();
    await playNextBall(pool, matchId);
    for (const [innings, over, bucket] of [[1, 2, "7"], [3, 1, "0-5"], [1, 0, "0-5"], [1, 1.5, "0-5"]] as const) {
      expect((await fan.guess(innings, over, bucket)).status).toBe(400);
    }
    expect((await fan.guess(1, 40, "0-5")).status).toBe(409);
    expect((await request(app).post(`/api/matches/${matchId}/predictions`).send({})).status).toBe(401);
    expect((await request(app).get("/api/matches/nope/leaderboard")).status).toBe(404);
  });

  it("sends the new leaderboard to fans when an over ends", async () => {
    await playNextBall(pool, matchId);
    const fan = await newFan("Asha");
    await fan.guess(1, 2, "6-10");
    const hub = new Hub();
    hub.open(matchId, await ballsSince(pool, matchId, 0));
    const boards: any[] = [];
    hub.join(matchId, { bufferedAmount: 0, terminate() {}, send: (t) => { const m = JSON.parse(t); if (m.type === "leaderboard") boards.push(m); } }, null);
    const runner = new MatchRunner(pool, hub, matchId, { ballEveryMs: 10, overs: OVERS });
    runner.start();
    while (!boards.some((m) => m.leaderboard.length > 0)) await new Promise((resolve) => setTimeout(resolve, 10));
    await runner.stop();
    expect(boards.at(-1).leaderboard[0]).toMatchObject({ name: "Asha", overs: 1 });
  });
});
