import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { migrate } from "./db/migrate.js";
import { createPool } from "./db/pool.js";
import { newMatch } from "./engine/engine.js";
import { DEMO_SEED } from "./engine/script.js";
import { DEMO_TEAMS } from "./engine/teams.js";
import { ballsSince, createMatchIfMissing } from "./matches/match.repo.js";
import { Hub } from "./realtime/hub.js";
import { attachWebSocket } from "./realtime/socket.js";
import { MatchRunner } from "./simulator/runner.js";

const DEMO_MATCH = "demo";

const config = loadConfig();
const pool = createPool(config.databaseUrl, config.databaseCaCert);
const hub = new Hub();
const runner = new MatchRunner(pool, hub, DEMO_MATCH);

const server = createApp(pool).listen(config.port, () => {
  console.log(`Krikbuzz server listening on port ${config.port}`);
});
const closeWebSockets = attachWebSocket(server, hub);

let stopping = false;

/** Prepare the database, then start the match. Keeps trying if the database is down. */
async function startMatch(): Promise<void> {
  while (!stopping) {
    try {
      await migrate(pool);
      await createMatchIfMissing(pool, DEMO_MATCH, DEMO_SEED, newMatch(DEMO_TEAMS));
      hub.open(DEMO_MATCH, await ballsSince(pool, DEMO_MATCH, 0));
      if (!stopping) runner.start();
      return;
    } catch (error) {
      console.error("Database not ready, trying again in 3 s:", (error as Error).message);
      await new Promise((resolve) => setTimeout(resolve, 3_000));
    }
  }
}
void startMatch();

// Docker sends SIGTERM when stopping the container: finish the current ball, then exit.
async function shutdown() {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 8_000).unref(); // don't hang forever
  await runner.stop();
  closeWebSockets();
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
