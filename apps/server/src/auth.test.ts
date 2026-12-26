// Sign up, login and roles against a real Postgres. Needs TEST_DATABASE_URL (GitHub sets it).
import { randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { hashPassword } from "./auth/passwords.js";
import { Tokens } from "./auth/tokens.js";
import { saveAdmin } from "./auth/user.repo.js";
import { migrate } from "./db/migrate.js";
import { createPool } from "./db/pool.js";
import { newMatch } from "./engine/engine.js";
import { DEMO_TEAMS } from "./engine/teams.js";
import { RateLimiter } from "./http/rate-limit.js";
import { ballsSince, createMatchIfMissing } from "./matches/match.repo.js";
import { playNextBall } from "./matches/match.service.js";

describe("rate limiter", () => {
  it("allows 5 in 10 seconds, then says how long to wait", () => {
    const limiter = new RateLimiter(5, 10_000);
    for (let i = 0; i < 5; i++) expect(limiter.take("a", i * 1_000)).toBe(0);
    expect(limiter.take("a", 5_000)).toBe(5_000);
    expect(limiter.take("b", 5_000)).toBe(0); // other people aren't affected
    expect(limiter.take("a", 10_001)).toBe(0); // the first one is now too old to count
  });
});

const url = process.env.TEST_DATABASE_URL;
const secret = "s".repeat(32);

describe.skipIf(!url)("login and roles", () => {
  const tokens = new Tokens(secret);
  const matchId = `test-${randomUUID()}`;
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    if (!["localhost", "127.0.0.1"].includes(new URL(url!).hostname)) throw new Error("tests only run on a local database");
    pool = createPool(url!);
    await migrate(pool);
    await createMatchIfMissing(pool, matchId, 1, newMatch(DEMO_TEAMS));
  });
  beforeEach(() => {
    app = createApp({ pool, tokens, bowlers: new Map([[matchId, () => playNextBall(pool, matchId)]]) }); // fresh limits
  });
  afterAll(() => pool.end());

  const newPerson = () => ({ email: `${randomUUID()}@example.com`, password: "a good password", name: "Priya" });
  const post = (path: string, body: object, token?: string) => {
    const req = request(app).post(path);
    return (token ? req.set("Authorization", `Bearer ${token}`) : req).send(body);
  };
  const me = (token: string) => request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);

  it("sign up, then log in, then use the token", async () => {
    const person = newPerson();
    const signup = await post("/api/auth/signup", person);
    expect(signup.status).toBe(201);
    expect(signup.body.user).toEqual({ id: expect.any(String), email: person.email, name: "Priya", role: "fan" });

    const login = await post("/api/auth/login", { ...person, email: person.email.toUpperCase() });
    expect(login.status).toBe(200);
    expect((await me(login.body.token)).body.user).toEqual(signup.body.user);
  });

  it("never stores the real password", async () => {
    const person = newPerson();
    await post("/api/auth/signup", person);
    const { rows } = await pool.query("SELECT * FROM users WHERE email = $1", [person.email]);
    expect(rows[0].password_hash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(rows[0])).not.toContain(person.password);
  });

  it("nobody can sign up as an admin", async () => {
    const res = await post("/api/auth/signup", { ...newPerson(), role: "admin" });
    expect(res.body.user.role).toBe("fan");
  });

  it("the same email can't be used twice, even at the same moment", async () => {
    const person = newPerson();
    const replies = await Promise.all([1, 2, 3, 4, 5].map(() => post("/api/auth/signup", person)));
    expect(replies.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
  });

  it("bad input gets a 400 with a helpful message", async () => {
    const good = newPerson();
    for (const bad of [{ email: "nope" }, { password: "short" }, { name: "  " }, { name: "\0" }, { name: "\u200b" }, { email: undefined }, { password: 12345678 }]) {
      const res = await post("/api/auth/signup", { ...good, ...bad });
      expect(res.status).toBe(400);
      expect(res.body.message).toEqual(expect.any(String));
    }
  });

  it("a wrong password and an unknown email get the same reply", async () => {
    const person = newPerson();
    await post("/api/auth/signup", person);
    const wrong = await post("/api/auth/login", { ...person, password: "not this one" });
    const unknown = await post("/api/auth/login", newPerson());
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it("10 wrong passwords block more tries for that account", async () => {
    const person = newPerson();
    await post("/api/auth/signup", person);
    for (let i = 0; i < 10; i++) await post("/api/auth/login", { ...person, password: "guess" });
    const res = await post("/api/auth/login", person);
    expect(res.status).toBe(429);
    expect(Number(res.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("refuses missing, fake and expired tokens", async () => {
    const { body } = await post("/api/auth/signup", newPerson());
    const fake = await new Tokens("f".repeat(32)).create(body.user.id);
    const expired = await new SignJWT().setProtectedHeader({ alg: "HS256" }).setSubject(body.user.id).setExpirationTime(1).sign(new TextEncoder().encode(secret));
    const unsigned = `${btoa('{"alg":"none"}')}.${btoa(JSON.stringify({ sub: body.user.id, exp: 9999999999 }))}.`.replaceAll("=", "");
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    for (const token of [fake, expired, unsigned, "rubbish"]) expect((await me(token)).status).toBe(401);
  });

  it("simulate: 401 without login, 403 for a fan, works for an admin", async () => {
    const path = `/api/matches/${matchId}/simulate`;
    const fan = (await post("/api/auth/signup", newPerson())).body.token;
    expect((await post(path, {})).status).toBe(401);
    expect((await post(path, {}, fan)).status).toBe(403);
    expect(await ballsSince(pool, matchId, 0)).toEqual([]);

    const admin = newPerson();
    await saveAdmin(pool, admin.email, await hashPassword(admin.password));
    const { token, user } = (await post("/api/auth/login", admin)).body;
    expect(user.role).toBe("admin");
    const res = await post(path, { balls: 3 }, token);
    expect(res.status).toBe(200);
    expect(res.body.balls.map((b: any) => b.seq)).toEqual([1, 2, 3]);
    expect((await post(path, { balls: 100 }, token)).status).toBe(400);
    expect((await post("/api/matches/nope/simulate", {}, token)).status).toBe(404);

    // Taking the role away works at once, even with the old token.
    await pool.query("UPDATE users SET role = 'fan' WHERE id = $1", [user.id]);
    expect((await post(path, {}, token)).status).toBe(403);
  });
});
