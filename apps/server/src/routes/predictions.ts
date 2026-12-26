import { Router } from "express";
import type pg from "pg";
import { z } from "zod";
import { currentUser, requireUser } from "../auth/middleware.js";
import type { Tokens } from "../auth/tokens.js";
import { HttpError, tooMany } from "../http/errors.js";
import { RateLimiter } from "../http/rate-limit.js";
import { requireMatch } from "../matches/match.repo.js";
import * as repo from "../predictions/prediction.repo.js";
import { BUCKETS } from "../predictions/scoring.js";

const body = z.object({
  innings: z.int("innings must be 1 or 2").min(1, "innings must be 1 or 2").max(2, "innings must be 1 or 2"),
  over: z.int("over must be a whole number").min(1, "over must be 1 or more").max(50, "There is no such over"),
  bucket: z.enum(BUCKETS, `bucket must be one of ${BUCKETS.join(", ")}`),
});

export function predictionsRouter(pool: pg.Pool, tokens: Tokens): Router {
  const router = Router();
  const perFan = new RateLimiter(60, 60_000);

  router.post("/:id/predictions", requireUser(pool, tokens), async (req, res) => {
    const user = currentUser(res);
    const wait = perFan.take(user.id);
    if (wait > 0) throw tooMany(wait);

    const { innings, over, bucket } = body.parse(req.body);
    const match = await requireMatch(pool, String(req.params.id));
    const result = await repo.savePrediction(pool, user.id, match.id, innings, over, bucket);
    if (result === "already_predicted") throw new HttpError(409, result, "You already predicted this over.");
    if (result === "locked") throw new HttpError(409, "over_locked", "This over has already started or isn't open.");
    res.status(201).json({ prediction: { innings, over, bucket } });
  });

  // Your own guesses, newest first.
  router.get("/:id/predictions", requireUser(pool, tokens), async (req, res) => {
    const match = await requireMatch(pool, String(req.params.id));
    res.json({ predictions: await repo.recentPredictions(pool, currentUser(res).id, match.id) });
  });

  router.get("/:id/leaderboard", async (req, res) => {
    const match = await requireMatch(pool, req.params.id);
    res.json({ leaderboard: await repo.leaderboard(pool, match.id) });
  });

  return router;
}
