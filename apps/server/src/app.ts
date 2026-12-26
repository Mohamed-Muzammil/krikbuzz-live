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
  ai?: AiGateway;
  askAi?: AiGateway; // separate, so its failures never affect chat
  broadcast?: Broadcast;
}

export function createApp({ pool, tokens, bowlers = new Map(), ai = new AiGateway([]), askAi = ai, broadcast = () => {} }: AppDeps) {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1); // behind a reverse proxy
  app.use(securityHeaders);
  app.use(compression());
  app.use(express.json({ limit: "10kb" }));

  app.use("/api/health", healthRouter);
  app.use("/api/auth", authRouter(pool, tokens));
  app.use("/api/matches", matchesRouter(pool, tokens, bowlers));
  app.use("/api/matches", predictionsRouter(pool, tokens));
  app.use("/api/matches", chatRouter(pool, tokens, createModerator(ai), broadcast));
  app.use("/api/matches", askRouter(pool, tokens, createUnderstand(askAi)));

  app.use(website());

  app.use((_req, res) => {
    res.status(404).json({ error: "not_found" });
  });
  app.use(handleError);

  return app;
}
