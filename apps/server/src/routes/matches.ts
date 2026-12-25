import { Router } from "express";
import type pg from "pg";
import { z } from "zod";
import { requireAdmin, requireUser } from "../auth/middleware.js";
import type { Tokens } from "../auth/tokens.js";
import { runRate, oversText } from "../engine/engine.js";
import { HttpError, tooMany } from "../http/errors.js";
import { RateLimiter } from "../http/rate-limit.js";
import * as repo from "../matches/match.repo.js";
import { parseSeq } from "../matches/seq.js";
import type { BallEvent } from "../matches/types.js";

/** Bowls one extra ball in a match right now and sends it to fans. */
export type Bowl = () => Promise<BallEvent>;

const simulateBody = z.object({ balls: z.int("balls must be a whole number").min(1, "balls must be 1 to 6").max(6, "balls must be 1 to 6").default(1) });

const matchNotFound = () => new HttpError(404, "match_not_found", "There is no match with this id.");

function summary(match: repo.MatchRow) {
  const current = match.state.innings.at(-1)!;
  return {
    id: match.id,
    teams: match.state.teams.map((team) => team.name),
    status: "live",
    overs: match.overs,
    lastSeq: match.last_seq,
    score: {
      innings: current.number,
      battingTeam: current.battingTeam,
      runs: current.runs,
      wickets: current.wickets,
      overs: oversText(current.legalBalls),
      runRate: runRate(current.runs, current.legalBalls),
      target: current.target,
      result: match.state.result,
    },
  };
}

export function matchesRouter(pool: pg.Pool, tokens: Tokens, bowlers: Map<string, Bowl>): Router {
  const router = Router();
  const simulations = new RateLimiter(10, 60_000);

  router.get("/", async (_req, res) => {
    res.json((await repo.listMatches(pool)).map(summary));
  });

  router.get("/:id/balls", async (req, res) => {
    const since = parseSeq(String(req.query.since ?? "0"));
    if (since === undefined) throw new HttpError(400, "invalid_since", "since must be a whole number, 0 or more.");
    if (!(await repo.findMatch(pool, req.params.id))) throw matchNotFound();
    res.json({ balls: await repo.ballsSince(pool, req.params.id, since) });
  });

  // Admin only: bowl 1 to 6 balls right now. Uses the same path as the clock, so order is kept.
  router.post("/:id/simulate", requireUser(pool, tokens), requireAdmin, async (req, res) => {
    const { balls: count } = simulateBody.parse(req.body ?? {});
    const bowl = bowlers.get(String(req.params.id));
    if (!bowl) throw matchNotFound();
    const wait = simulations.take("all");
    if (wait > 0) throw tooMany(wait);

    const balls: BallEvent[] = [];
    for (let i = 0; i < count; i++) balls.push(await bowl());
    res.json({ balls });
  });

  return router;
}
