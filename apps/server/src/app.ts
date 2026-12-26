import compression from "compression";
import express from "express";
import type pg from "pg";
import { AiGateway } from "./ai/gateway.js";
import { createUnderstand } from "./ask/understand.js";
import type { Tokens } from "./auth/tokens.js";
import { createModerator } from "./chat/moderation.js";
import { handleError } from "./http/errors.js";
import { securityHeaders, website } from "./http/website.js";
import { askRouter } from "./routes/ask.js";
import { authRouter } from "./routes/auth.js";
import { type Broadcast, chatRouter } from "./routes/chat.js";
import { healthRouter } from "./routes/health.js";
import { type Bowl, matchesRouter } from "./routes/matches.js";
import { predictionsRouter } from "./routes/predictions.js";

export interface AppDeps {
  pool: pg.Pool;
  tokens: Tokens;
  bowlers?: Map<string, Bowl>;
  ai?: AiGateway; // for chat
  askAi?: AiGateway; // its own, so trouble with questions never affects chat
  broadcast?: Broadcast; // sends a message to every fan of a match
}

// Builds the app without starting it, so tests can call it directly.
export function createApp({ pool, tokens, bowlers = new Map(), ai = new AiGateway([]), askAi = ai, broadcast = () => {} }: AppDeps) {
  const app = express();

  app.disable("x-powered-by"); // don't advertise the framework
  app.set("trust proxy", 1); // our reverse proxy tells us the caller's real address
  app.use(securityHeaders);
  app.use(compression()); // text is sent at about a third of its size
  app.use(express.json({ limit: "10kb" })); // small bodies only

  app.use("/api/health", healthRouter);
  app.use("/api/auth", authRouter(pool, tokens));
  app.use("/api/matches", matchesRouter(pool, tokens, bowlers));
  app.use("/api/matches", predictionsRouter(pool, tokens));
  app.use("/api/matches", chatRouter(pool, tokens, createModerator(ai), broadcast));
  app.use("/api/matches", askRouter(pool, tokens, createUnderstand(askAi)));

  app.use(website());

  // Anything we don't handle gets a clear JSON 404.
  app.use((_req, res) => {
    res.status(404).json({ error: "not_found" });
  });
  app.use(handleError);

  return app;
}
