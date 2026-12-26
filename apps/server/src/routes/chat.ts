import { Router } from "express";
import type pg from "pg";
import { z } from "zod";
import { currentUser, requireUser } from "../auth/middleware.js";
import type { Tokens } from "../auth/tokens.js";
import * as repo from "../chat/chat.repo.js";
import type { Moderate } from "../chat/moderation.js";
import { MAX_MESSAGE_LENGTH } from "../chat/types.js";
import { HttpError } from "../http/errors.js";
import { RateLimiter } from "../http/rate-limit.js";
import { hasVisibleText } from "../http/text.js";
import { requireMatch } from "../matches/match.repo.js";

const body = z.object({
  text: z
    .string("Write a message first")
    .transform((text) => text.replace(/[\p{Cc}\s]+/gu, " ").trim()) // one line, no control characters
    .pipe(z.string().max(MAX_MESSAGE_LENGTH, `Messages can have at most ${MAX_MESSAGE_LENGTH} characters`))
    .refine(hasVisibleText, "Write a message first"),
});

export type Broadcast = (matchId: string, message: object) => void;

export function chatRouter(pool: pg.Pool, tokens: Tokens, moderate: Moderate, broadcast: Broadcast): Router {
  const router = Router();
  const perFan = new RateLimiter(5, 10_000);

  router.get("/:id/chat", async (req, res) => {
    const match = await requireMatch(pool, req.params.id);
    res.json({ messages: await repo.recentMessages(pool, match.id) });
  });

  router.post("/:id/chat", requireUser(pool, tokens), async (req, res) => {
    const user = currentUser(res);
    // Count it before the slow AI check. Otherwise 20 messages sent at once would all get past the limit.
    const wait = perFan.take(user.id);
    if (wait > 0) {
      const seconds = Math.ceil(wait / 1000);
      throw new HttpError(429, "too_many_messages", `You can send 5 messages in 10 seconds. Try again in ${seconds} s.`, wait);
    }

    const { text } = body.parse(req.body);
    const match = await requireMatch(pool, String(req.params.id));

    const verdict = await moderate(text);
    if (!verdict.allowed) throw new HttpError(422, "message_blocked", "This message looks abusive, so it wasn't sent. Please keep it friendly.");

    const message = await repo.saveMessage(pool, match.id, user, text, verdict.by);
    broadcast(match.id, { type: "chat", matchId: match.id, message });
    res.status(201).json({ message });
  });

  return router;
}
