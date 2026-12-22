import express from "express";
import { healthRouter } from "./routes/health.js";

// Builds the app without starting it, so tests can call it directly.
export function createApp() {
  const app = express();

  app.disable("x-powered-by"); // don't advertise the framework
  app.use(express.json({ limit: "10kb" })); // small bodies only

  app.use("/api/health", healthRouter);

  // Anything we don't handle gets a clear JSON 404.
  app.use((_req, res) => {
    res.status(404).json({ error: "not_found" });
  });

  return app;
}
