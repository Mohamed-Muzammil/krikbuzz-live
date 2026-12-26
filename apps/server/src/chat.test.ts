// Chat rules, the AI gateway with fake services, and the real API with a local Postgres.
import { randomUUID } from "node:crypto";
import type pg from "pg";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AiGateway } from "./ai/gateway.js";
import { AiError, cloudflare, gemini, type Provider } from "./ai/providers.js";
import { createApp } from "./app.js";
import { Tokens } from "./auth/tokens.js";
import { createFan } from "./auth/user.repo.js";
import { hasBlockedWord } from "./chat/blocked-words.js";
import { createModerator } from "./chat/moderation.js";
import { migrate } from "./db/migrate.js";
import { createPool } from "./db/pool.js";
import { newMatch } from "./engine/engine.js";
import { DEMO_TEAMS } from "./engine/teams.js";
import { createMatchIfMissing } from "./matches/match.repo.js";

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A pretend AI service. `reply` can be text, an error, or a function of the message. */
function fakeAi(name: string, reply: string | Error | ((user: string) => string)) {
  const ask = vi.fn(async ({ user }: { user: string }) => {
    if (reply instanceof Error) throw reply;
    return typeof reply === "string" ? reply : reply(user);
  });
  return { name, ask } satisfies Provider;
}
const neverAnswers: Provider = {
  name: "slow",
  ask: (_question, signal) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
};

describe("blocked words", () => {
  it("catches abuse, also when it is disguised", () => {
    for (const text of ["you bastard", "FUCK this", "f u c k you", "f.u.c.k", "fuuuuck", "b1tch", "fück", "chutiya umpire", "go kill yourself", "go die", "GO DIE!!", "go die hardik", "just die hard loser", "you bastard!!", "b!tch", "i'll kill you", "Moodra vaiya", "vaaya moodu da"]) {
      expect(hasBlockedWord(text), text).toBe(true);
    }
  });

  it("leaves normal cricket talk alone", () => {
    for (const text of ["He killed that ball!", "what an assist", "Scunthorpe fans here", "SIX!!!", "a b c d", "4 6 4 W", "shoot, he dropped it", "वाह क्या शॉट है", "Dickwella is batting", "good mood today", "vaiya what a shot", "moody pitch", "Hum jeet dengey!", "just die hard fans", "just die-hard fans"]) {
      expect(hasBlockedWord(text), text).toBe(false);
    }
  });
});

describe("AI gateway", () => {
  const question = { system: "s", user: "u", maxTokens: 5 };
  const limits = { eachMs: 50, totalMs: 200 };
  const same = (text: string) => text;

  it("uses the next service when the first is slow, broken or makes no sense", async () => {
    const backup = fakeAi("backup", "ok");
    expect(await new AiGateway([neverAnswers, backup]).ask(question, limits, same)).toEqual({ value: "ok", by: "backup" });
    expect(await new AiGateway([fakeAi("a", new Error("down")), backup]).ask(question, limits, same)).toEqual({ value: "ok", by: "backup" });
    expect(await new AiGateway([fakeAi("a", "nonsense"), backup]).ask(question, limits, (t) => (t === "ok" ? t : null))).toEqual({ value: "ok", by: "backup" });
  });

  it("says null in time when nobody answers", async () => {
    const started = Date.now();
    expect(await new AiGateway([neverAnswers, { ...neverAnswers, name: "slow2" }]).ask(question, limits, same)).toBeNull();
    expect(Date.now() - started).toBeLessThan(400);
  });

  it("gives a busy service a rest instead of asking again", async () => {
    const busy = fakeAi("busy", new AiError("busy", "status 429"));
    const ai = new AiGateway([busy, fakeAi("backup", "ok")]);
    await ai.ask(question, limits, same);
    await ai.ask(question, limits, same);
    expect(busy.ask).toHaveBeenCalledTimes(1);
  });

  it("keeps using a service after answers it can't read, because the service itself works", async () => {
    const odd = fakeAi("odd", (user) => (user === "odd" ? "???" : "ok"));
    const ai = new AiGateway([odd]);
    const read = (text: string) => (text === "ok" ? text : null);
    for (let i = 0; i < 5; i++) expect(await ai.ask({ ...question, user: "odd" }, limits, read)).toBeNull();
    expect(await ai.ask(question, limits, read)).toEqual({ value: "ok", by: "odd" });
  });

  it("reads the real reply format of both services, and keeps keys out of the address", async () => {
    const calls: string[] = [];
    const answerWith = (body: object, status = 200) =>
      vi.stubGlobal("fetch", async (url: string) => {
        calls.push(url);
        return new Response(JSON.stringify(body), { status });
      });
    const signal = AbortSignal.timeout(1_000);

    answerWith({ result: { choices: [{ message: { content: " ALLOW\n" } }] }, success: true });
    expect(await cloudflare("acc", "secret").ask(question, signal)).toBe("ALLOW");
    answerWith({ candidates: [{ content: { parts: [{ text: "hmm", thought: true }, { text: "BLOCK" }] } }] });
    expect(await gemini("secret").ask(question, signal)).toBe("BLOCK");
    answerWith({ errors: [{ code: 3036 }] }, 429);
    await expect(cloudflare("acc", "secret").ask(question, signal)).rejects.toMatchObject({ problem: "daily_limit" });
    answerWith({ promptFeedback: { blockReason: "PROHIBITED_CONTENT" } });
    await expect(gemini("secret").ask(question, signal)).rejects.toMatchObject({ problem: "refused" });
    expect(calls.join()).not.toContain("secret");
  });
});

describe("moderation", () => {
  it("asks the AI only when the word list finds nothing, and remembers the answer", async () => {
    const ai = fakeAi("ai", (user) => (user.includes("useless clown") ? "BLOCK" : "ALLOW"));
    const moderate = createModerator(new AiGateway([ai]));
    expect(await moderate("you bastard")).toEqual({ allowed: false, by: "words" });
    expect(ai.ask).not.toHaveBeenCalled();
    expect(await moderate("you useless clown")).toEqual({ allowed: false, by: "ai" });
    expect(await moderate("SIX!!")).toEqual({ allowed: true, by: "ai" });
    expect(await moderate("six!!")).toEqual({ allowed: true, by: "ai" });
    expect(ai.ask).toHaveBeenCalledTimes(2);
  });

  it("keeps chat working when no AI answers, and blocks what the AI refuses to read", async () => {
    expect(await createModerator(new AiGateway([]))("nice shot")).toEqual({ allowed: true, by: "words_only" });
    const refuses = new AiGateway([fakeAi("ai", new AiError("refused", "no"))]);
    expect((await createModerator(refuses)("something awful")).allowed).toBe(false);
  });
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("chat API", () => {
  const tokens = new Tokens("x".repeat(32));
  let pool: pg.Pool;
  let matchId: string;
  let app: ReturnType<typeof createApp>;
  let sent: any[];

  beforeAll(async () => {
    if (!["localhost", "127.0.0.1"].includes(new URL(url!).hostname)) throw new Error("tests only run on a local database");
    pool = createPool(url!);
    await migrate(pool);
  });
  beforeEach(async () => {
    matchId = `test-${randomUUID()}`;
    await createMatchIfMissing(pool, matchId, 1, newMatch(DEMO_TEAMS));
    sent = [];
    const ai = new AiGateway([fakeAi("ai", (user) => (user.includes("clown") ? "BLOCK" : "ALLOW"))]);
    app = createApp({ pool, tokens, ai, broadcast: (id, message) => sent.push({ id, message }) });
  });
  afterAll(() => pool.end());

  async function newFan(name = "Asha") {
    const user = await createFan(pool, `${randomUUID()}@example.com`, name, "not-a-real-hash");
    const auth = `Bearer ${await tokens.create(user!.id)}`;
    return { id: user!.id, say: (text: unknown) => request(app).post(`/api/matches/${matchId}/chat`).set("Authorization", auth).send({ text }) };
  }
  const history = async () => (await request(app).get(`/api/matches/${matchId}/chat`)).body.messages;

  it("saves a message, sends it to everyone and shows it in the history", async () => {
    const fan = await newFan();
    const res = await fan.say("  What a \n shot! ");
    expect(res.status).toBe(201);
    expect(res.body.message).toMatchObject({ userId: fan.id, name: "Asha", text: "What a shot!" });
    expect(sent).toEqual([{ id: matchId, message: { type: "chat", matchId, message: res.body.message } }]);
    expect(await history()).toEqual([res.body.message]);
  });

  it("answers abuse with 422, and nobody sees it", async () => {
    const fan = await newFan();
    expect((await fan.say("you bastard")).status).toBe(422); // word list
    expect((await fan.say("you clown")).status).toBe(422); // AI
    expect(sent).toEqual([]);
    expect(await history()).toEqual([]);
  });

  it("lets 5 of 20 messages sent at once through, and doesn't slow down other fans", async () => {
    const [fan, other] = [await newFan(), await newFan("Ravi")];
    const replies = await Promise.all(Array.from({ length: 20 }, (_, i) => fan.say(`go team ${i}`)));
    expect(replies.filter((r) => r.status === 201)).toHaveLength(5);
    const refused = replies.filter((r) => r.status === 429);
    expect(refused).toHaveLength(15);
    expect(Number(refused[0]!.headers["retry-after"])).toBeGreaterThan(0);
    expect((await other.say("hello")).status).toBe(201);
  });

  it("refuses bad requests", async () => {
    expect((await request(app).post(`/api/matches/${matchId}/chat`).send({ text: "hi" })).status).toBe(401);
    const fan = await newFan();
    const blankFan = await newFan(); // the limit counts refused messages too
    for (const blank of ["   ", "\u200b", "\u2800", "\0"]) expect((await blankFan.say(blank)).status).toBe(400);
    expect((await fan.say("x".repeat(201))).status).toBe(400);
    expect((await fan.say(undefined)).status).toBe(400);
    expect((await request(app).get("/api/matches/nope/chat")).status).toBe(404);
  });

  it("keeps abusive names out, because everyone sees them", async () => {
    const res = await request(app).post("/api/auth/signup").send({ email: `${randomUUID()}@example.com`, password: "long-enough", name: "bastard" });
    expect(res.status).toBe(400);
  });
});
