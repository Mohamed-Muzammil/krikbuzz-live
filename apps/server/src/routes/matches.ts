import { Router } from "express";
import type pg from "pg";
import { runRate, oversText } from "../engine/engine.js";
import * as repo from "../matches/match.repo.js";
import { parseSeq } from "../matches/seq.js";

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

export function matchesRouter(pool: pg.Pool): Router {
  const router = Router();

  router.get("/", async (_req, res) => {
    res.json((await repo.listMatches(pool)).map(summary));
  });

  router.get("/:id/balls", async (req, res) => {
    const since = parseSeq(String(req.query.since ?? "0"));
    if (since === undefined) {
      res.status(400).json({ error: "invalid_since" });
      return;
    }
    if (!(await repo.findMatch(pool, req.params.id))) {
      res.status(404).json({ error: "match_not_found" });
      return;
    }
    res.json({ balls: await repo.ballsSince(pool, req.params.id, since) });
  });

  return router;
}
