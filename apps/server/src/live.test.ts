// The whole live feed against a real Postgres. Needs TEST_DATABASE_URL (GitHub sets it).
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { createApp } from "./app.js";
import { Tokens } from "./auth/tokens.js";
import { migrate } from "./db/migrate.js";
import { createPool } from "./db/pool.js";
import { newMatch } from "./engine/engine.js";
import { DEMO_SEED, DEMO_SEEDS, generateScript, playScript } from "./engine/script.js";
import { DEMO_TEAMS } from "./engine/teams.js";
import { ballsSince, createMatchIfMissing, findMatch } from "./matches/match.repo.js";
import { LOOPS_KEPT, playNextBall } from "./matches/match.service.js";
import { Hub } from "./realtime/hub.js";
import { attachWebSocket } from "./realtime/socket.js";
import { MatchRunner } from "./simulator/runner.js";

const url = process.env.TEST_DATABASE_URL;
const tokens = new Tokens("x".repeat(32));
const FAST = { ballEveryMs: 20, followEveryMs: 20 };

describe.skipIf(!url)("live feed with a real database", () => {
  let pool: pg.Pool;

  beforeAll(async () => {
    // These tests write data, so never let them near a real database.
    if (!["localhost", "127.0.0.1"].includes(new URL(url!).hostname)) throw new Error("tests only run on a local database");
    pool = createPool(url!);
    await Promise.all([migrate(pool), migrate(pool)]); // two servers starting at once is fine
  });
  afterAll(() => pool.end());

  async function createMatch(overs = 1, seed: number = DEMO_SEED): Promise<string> {
    const id = `test-${randomUUID()}`;
    await createMatchIfMissing(pool, id, seed, newMatch(DEMO_TEAMS, overs));
    return id;
  }

  async function startServer(id: string) {
    const hub = new Hub();
    hub.open(id, await ballsSince(pool, id, 0));
    const server: Server = createServer(createApp({ pool, tokens }));
    const closeWebSockets = attachWebSocket(server, hub);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws?matchId=${id}`;
    const stop = async () => {
      closeWebSockets();
      await new Promise((resolve) => server.close(resolve));
    };
    return { hub, address, stop };
  }

  const until = async (check: () => boolean) => {
    while (!check()) await new Promise((resolve) => setTimeout(resolve, 10));
  };

  it("saves the whole demo match with the right final score, then loops", async () => {
    const id = await createMatch();
    const script = generateScript(DEMO_SEED, 1);
    const expected = playScript(script, 1).final;
    for (let i = 0; i < script.length + 1; i++) await playNextBall(pool, id);

    const balls = await ballsSince(pool, id, 0);
    expect(balls.map((b) => b.seq)).toEqual(balls.map((_, i) => i + 1));
    const last = balls[script.length - 1]!;
    expect(last.scoreAfter.result).toBe(expected.result);
    expect(last.scoreAfter.runs).toBe(expected.innings[1]!.runs);
    expect(balls.at(-1)).toMatchObject({ loop: 2, innings: 1, over: 1, delivery: 1 }); // seq kept going
  });

  it("finishes the match it is on, then plays the three demo matches in turn", async () => {
    const order = [2026, ...DEMO_SEEDS, DEMO_SEED]; // 2026: the old match, still going when this version starts
    const id = await createMatch(1, order[0]);
    for (const [i, seed] of order.entries()) {
      const script = generateScript(seed, 1);
      const expected = playScript(script, 1).deliveries.map((d) => [d.runsBatter, d.extraRuns, d.batter, d.bowler]);
      const played = [];
      for (const _ of script) played.push(await playNextBall(pool, id));
      expect(played.map((b) => [b.runsBatter, b.extraRuns, b.batter, b.bowler])).toEqual(expected);
      expect(new Set(played.map((b) => b.loop))).toEqual(new Set([i + 1]));
      expect(played.at(-1)!.scoreAfter.result).not.toBeNull();
    }
  });

  it("keeps only the last few loops", async () => {
    const id = await createMatch();
    let ball = await playNextBall(pool, id);
    while (ball.loop < LOOPS_KEPT + 2) ball = await playNextBall(pool, id);
    const loops = new Set((await ballsSince(pool, id, 0)).map((b) => b.loop));
    expect([...loops]).toEqual([3, 4, 5]);
  });

  it("20 balls asked for at the same moment still get 20 different seqs with no gap", async () => {
    const id = await createMatch(5);
    await Promise.all(Array.from({ length: 20 }, () => playNextBall(pool, id)));
    expect((await ballsSince(pool, id, 0)).map((b) => b.seq)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it("REST: ?since returns every ball after it, exactly as it was sent", async () => {
    const id = await createMatch();
    const sent = [];
    for (let i = 0; i < 5; i++) sent.push(await playNextBall(pool, id));
    const app = createApp({ pool, tokens });
    const res = await request(app).get(`/api/matches/${id}/balls?since=2`);
    expect(res.body).toEqual({ balls: sent.slice(2) });
    for (const wrong of ["nope", "%00"]) expect((await request(app).get(`/api/matches/${wrong}/balls`)).status).toBe(404);
    const list = (await request(app).get("/api/matches")).body;
    expect(list.find((m: any) => m.id === id)).toMatchObject({ lastSeq: 5 });
  });

  it("50 fans who keep losing their connection each get every ball once, in order", async () => {
    const id = await createMatch(5);
    const { hub, address, stop } = await startServer(id);
    const runner = new MatchRunner(pool, hub, id, FAST);
    let finished = false;

    const fans = Array.from({ length: 50 }, () => ({ seqs: [] as number[], ws: null as WebSocket | null }));
    const connect = (fan: (typeof fans)[number]) => {
      const ws = new WebSocket(`${address}&since=${fan.seqs.at(-1) ?? 0}`);
      fan.ws = ws;
      ws.on("message", (data) => {
        if (fan.ws !== ws) return; // this connection was already dropped
        const message = JSON.parse(String(data));
        if (message.type !== "ball") return;
        fan.seqs.push(message.seq);
        if (!finished && Math.random() < 0.1) {
          fan.ws = null;
          ws.terminate();
          setTimeout(() => connect(fan), Math.random() * 100);
        }
      });
      ws.on("error", () => {});
    };
    fans.forEach(connect);

    runner.start();
    await until(() => hub.lastSeq(id) >= 60);
    await runner.stop();
    finished = true;
    const everything = Array.from({ length: hub.lastSeq(id) }, (_, i) => i + 1);
    await until(() => fans.every((fan) => (fan.seqs.at(-1) ?? 0) >= everything.length));

    for (const fan of fans) expect(fan.seqs).toEqual(everything);
    await stop();
  }, 30_000);

  it("with two servers only one bowls, fans of both see every ball, and the second takes over", async () => {
    const id = await createMatch(5);
    const hubs = [new Hub(), new Hub()];
    const got: number[][] = [[], []];
    hubs.forEach((hub, i) => {
      hub.open(id, []);
      hub.join(id, { bufferedAmount: 0, terminate() {}, send: (t) => { const m = JSON.parse(t); if (m.type === "ball") got[i]!.push(m.seq); } }, 0);
    });
    const first = new MatchRunner(pool, hubs[0]!, id, FAST);
    const second = new MatchRunner(pool, hubs[1]!, id, FAST);
    first.start();
    await until(() => first.isBowling);
    second.start();
    await until(() => got[1]!.length >= 10);
    expect(second.isBowling).toBe(false);

    await first.stop();
    const stoppedAt = hubs[0]!.lastSeq(id);
    await until(() => hubs[1]!.lastSeq(id) >= stoppedAt + 5);
    expect(second.isBowling).toBe(true);
    await second.stop();
    expect(got[1]).toEqual(Array.from({ length: got[1]!.length }, (_, i) => i + 1));
    expect((await findMatch(pool, id))!.last_seq).toBe(got[1]!.length);
  }, 20_000);

  it("the WebSocket refuses a bad since and an unknown match", async () => {
    const id = await createMatch();
    const { address, stop } = await startServer(id);
    const status = (target: string) =>
      new Promise((resolve) => {
        const ws = new WebSocket(target);
        ws.on("error", () => {});
        ws.on("unexpected-response", (req, res) => { resolve(res.statusCode); req.destroy(); });
      });
    expect(await status(`${address}&since=abc`)).toBe(400);
    expect(await status(address.replace(id, "nope"))).toBe(404);
    await stop();
  });
});
