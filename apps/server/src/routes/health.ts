import { Router } from "express";

// Tells callers (the contest's tests, Dokploy, uptime checks) that the server is up.
export const healthRouter = Router();

healthRouter.get("/", (_req, res) => {
  res.json({ status: "ok" });
});
