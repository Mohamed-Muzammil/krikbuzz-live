import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { Tokens } from "./auth/tokens.js";
import { createPool } from "./db/pool.js";

// Nothing in these tests reaches the database, so this address is never used.
const app = createApp({ pool: createPool("postgres://nobody@localhost:1/none"), tokens: new Tokens("x".repeat(32)) });

describe("app", () => {
  it("GET /api/health says ok", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("unknown routes return a JSON 404", async () => {
    const res = await request(app).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "not_found" });
  });

  it("broken JSON returns 400, not a crash page", async () => {
    const res = await request(app).post("/api/health").type("json").send("{oops");
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "bad_request" });
  });

  it("a since that isn't a number returns 400", async () => {
    for (const since of ["abc", "-1", "1.5", "99999999999"]) {
      const res = await request(app).get(`/api/matches/demo/balls?since=${since}`);
      expect(res.status).toBe(400);
    }
  });
});
