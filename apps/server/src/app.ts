import express, { type ErrorRequestHandler } from "express";
import type pg from "pg";
import { healthRouter } from "./routes/health.js";
import { matchesRouter } from "./routes/matches.js";

// Turns crashes and bad JSON into a clean reply, without leaking details to the caller.
const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status >= 400 && error.status < 500 ? error.status : 500;
  if (status === 500) console.error(error);
  res.status(status).json({ error: status === 500 ? "server_error" : "bad_request" });
};

// Builds the app without starting it, so tests can call it directly.
export function createApp(pool: pg.Pool) {
  const app = express();

  app.disable("x-powered-by"); // don't advertise the framework
  app.use(express.json({ limit: "10kb" })); // small bodies only

  app.use("/api/health", healthRouter);
  app.use("/api/matches", matchesRouter(pool));

  // Anything we don't handle gets a clear JSON 404.
  app.use((_req, res) => {
    res.status(404).json({ error: "not_found" });
  });
  app.use(handleError);

  return app;
}
