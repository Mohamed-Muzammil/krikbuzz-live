import { AiGateway } from "./ai/gateway.js";
import { cloudflare, gemini, type Provider } from "./ai/providers.js";
import { createApp } from "./app.js";
import { hashPassword } from "./auth/passwords.js";
import { Tokens } from "./auth/tokens.js";
import { saveAdmin } from "./auth/user.repo.js";
import { CommentaryWriter } from "./commentary/writer.js";
import { loadConfig } from "./config.js";
import { migrate } from "./db/migrate.js";
import { createPool } from "./db/pool.js";
import { newMatch } from "./engine/engine.js";
import { DEMO_SEED, DEMO_SEEDS } from "./engine/script.js";
import { DEMO_TEAMS } from "./engine/teams.js";
import { ballsSince, createMatchIfMissing } from "./matches/match.repo.js";
import { Hub } from "./realtime/hub.js";
import { attachWebSocket } from "./realtime/socket.js";
import { MatchRunner } from "./simulator/runner.js";

const DEMO_MATCH = "demo";

const config = loadConfig();
const pool = createPool(config.databaseUrl, config.databaseCaCert);
// The match has its own two connections (its lock, and saving balls), so busy visitors can't delay a ball.
const matchPool = createPool(config.databaseUrl, config.databaseCaCert, 2);
const hub = new Hub();

const providers: Provider[] = [];
if (config.cloudflare) providers.push(cloudflare(config.cloudflare.accountId, config.cloudflare.token));
if (config.geminiKey) providers.push(gemini(config.geminiKey));
// Fans who are waiting use Cloudflare first. Background commentary uses Gemini first, so the
// two don't slow each other down. Each is still the backup for the other.
const ai = new AiGateway(providers);
const backgroundAi = new AiGateway([...providers].reverse(), "AI for commentary");

const commentary = new CommentaryWriter(pool, backgroundAi);
const runner = new MatchRunner(matchPool, hub, DEMO_MATCH, { lineFor: commentary.lineFor });

const app = createApp({
  pool,
  tokens: new Tokens(config.jwtSecret),
  bowlers: new Map([[DEMO_MATCH, () => runner.bowl()]]),
  ai,
  askAi: new AiGateway(providers, "AI for questions"),
  broadcast: (matchId, message) => hub.broadcast(matchId, message),
});
const server = app.listen(config.port, () => {
  console.log(`Krikbuzz server listening on port ${config.port}`);
});
const closeWebSockets = attachWebSocket(server, hub);

let stopping = false;

/** Prepare the database, then start the match. Keeps trying if the database is down. */
async function startMatch(): Promise<void> {
  while (!stopping) {
    try {
      await migrate(pool);
      if (config.admin) await saveAdmin(pool, config.admin.email, await hashPassword(config.admin.password));
      await createMatchIfMissing(pool, DEMO_MATCH, DEMO_SEED, newMatch(DEMO_TEAMS));
      await commentary.load();
      hub.open(DEMO_MATCH, await ballsSince(pool, DEMO_MATCH, 0));
      if (!stopping) runner.start();
      setTimeout(writeCommentary, 20_000).unref(); // by then, an old server has stopped bowling
      return;
    } catch (error) {
      console.error("Database not ready, trying again in 3 s:", (error as Error).message);
      await new Promise((resolve) => setTimeout(resolve, 3_000));
    }
  }
}
void startMatch();

/** In the background, and only on the server that bowls. */
async function writeCommentary(): Promise<void> {
  if (providers.length === 0 || stopping) return;
  if (!runner.isBowling) return void setTimeout(writeCommentary, 20_000).unref(); // not our turn yet
  try {
    await commentary.writeAll(DEMO_SEEDS, () => !stopping && runner.isBowling);
  } catch (error) {
    console.error("Commentary stopped, plain lines are used instead:", (error as Error).message);
  }
}
void ai.check();

// Docker sends SIGTERM when stopping the container: finish the current ball, then exit.
async function shutdown() {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 8_000).unref(); // don't hang forever
  await runner.stop();
  closeWebSockets();
  await new Promise((resolve) => server.close(resolve));
  await Promise.all([pool.end(), matchPool.end()]);
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
