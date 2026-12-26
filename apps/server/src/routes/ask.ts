import { Router } from "express";
import type pg from "pg";
import { z } from "zod";
import { answer } from "../ask/answers.js";
import type { Understand } from "../ask/understand.js";
import { currentUser, requireUser } from "../auth/middleware.js";
import type { Tokens } from "../auth/tokens.js";
import { tooMany } from "../http/errors.js";
import { RateLimiter } from "../http/rate-limit.js";
import { ballsOfLoop, requireMatch } from "../matches/match.repo.js";

const body = z.object({
  question: z.string("Write a question first").trim().min(1, "Write a question first").max(200, "Questions can have at most 200 characters"),
});

const NOT_NOW = "I can't answer that one from the match data. Try something like: what's the score? Or: who is the top scorer?";

export function askRouter(pool: pg.Pool, tokens: Tokens, understand: Understand): Router {
  const router = Router();
  const perFan = new RateLimiter(20, 60_000);

  router.post("/:id/ask", requireUser(pool, tokens), async (req, res) => {
    const wait = perFan.take(currentUser(res).id);
    if (wait > 0) throw tooMany(wait);
    const { question } = body.parse(req.body);
    const { state } = await requireMatch(pool, String(req.params.id));

    const asked = await understand(question, state.teams);
    if (!asked) {
      res.json({ answer: NOT_NOW, understoodAs: null });
      return;
    }

    // Read the match again: a ball may have been bowled while the AI was thinking.
    const match = await requireMatch(pool, String(req.params.id));
    const balls = await ballsOfLoop(pool, match.id, match.loop, match.last_seq);
    res.json({ answer: answer(asked, match.state, balls), understoodAs: asked.intent });
  });

  return router;
}
