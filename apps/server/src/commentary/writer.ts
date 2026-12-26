// Writes AI commentary ahead of time, one over per call, and keeps it for every replay.
// The match never waits for this: a ball uses the line that is ready, or our own plain one.
import type pg from "pg";
import type { AiGateway } from "../ai/gateway.js";
import { generateScript, playScript } from "../engine/script.js";
import type { Delivery } from "../engine/types.js";
import { checkLine, plainLine, whatHappened } from "./lines.js";

const LIMITS = { eachMs: 15_000, totalMs: 25_000 }; // nobody is waiting for these
const ROUNDS = 3; // a line that fails the check gets two more chances

const RULES = `You are a lively cricket commentator. You get the balls of one over as JSON. Write one line for each ball.

Rules for every line:
- 6 to 16 words, exciting but simple English.
- Use only what is written for that ball. The bowler bowls it and the batter faces it. Don't mix them up.
- Never invent details: no shot names, directions, fielding positions, type of delivery, crowd, weather or history.
- Never write digits, scores or totals.
- Only use the two names given for that ball. Say "out", "four" or "six" only if it happened on that ball.
- Don't mention other balls. Vary the wording.

Answer with one line per ball and nothing else, in this form:
1| your line
2| your line`;

interface Job {
  position: number; // place of the ball in the script
  ball: Delivery;
}

/** "3| Some text" on each line becomes a list. Null if there is nothing we can read. */
export function readLines(text: string): Map<number, string> | null {
  const lines = new Map<number, string>();
  for (const row of text.split("\n")) {
    const match = /^\s*(\d{1,2})\s*[|.:)]\s*(.+)$/.exec(row);
    if (match) lines.set(Number(match[1]), match[2]!);
  }
  return lines.size > 0 ? lines : null;
}

export class CommentaryWriter {
  private readonly ready = new Map<string, string>();

  constructor(
    private readonly pool: pg.Pool,
    private readonly ai: AiGateway,
    private readonly pauseMs = 2_000, // leaves room for chat and questions
  ) {}

  /** Get everything written earlier, so a restart costs no AI at all. */
  async load(): Promise<void> {
    const { rows } = await this.pool.query("SELECT seed, position, line FROM commentary");
    for (const row of rows) this.ready.set(`${row.seed}:${row.position}`, row.line);
  }

  /** Instant: only looks in memory. */
  lineFor = (seed: number, position: number, ball: Delivery): string => this.ready.get(`${seed}:${position}`) ?? plainLine(ball, position);

  /** Write what is missing, one over at a time. Only one server should do this. */
  async writeAll(seeds: readonly number[], mayWrite: () => boolean): Promise<void> {
    let total = 0;
    for (let round = 1; round <= ROUNDS; round++) {
      total = 0;
      for (const seed of seeds) {
        const { deliveries } = playScript(generateScript(seed));
        total += deliveries.length;
        for (const over of this.missingOvers(seed, deliveries)) {
          if (!mayWrite()) return;
          await this.writeOver(seed, over);
          await new Promise((resolve) => setTimeout(resolve, this.pauseMs));
        }
      }
    }
    console.log(`Commentary: ${this.ready.size} of ${total} lines are written by AI`);
  }

  private missingOvers(seed: number, deliveries: Delivery[]): Job[][] {
    const overs = new Map<string, Job[]>();
    deliveries.forEach((ball, position) => {
      if (this.ready.has(`${seed}:${position}`)) return;
      const key = `${ball.innings}-${ball.over}`;
      overs.set(key, [...(overs.get(key) ?? []), { position, ball }]);
    });
    return [...overs.values()];
  }

  private async writeOver(seed: number, jobs: Job[]): Promise<void> {
    const user = JSON.stringify(jobs.map(({ ball }, i) => ({ ball: i + 1, bowler: ball.bowler, batter: ball.batter, happened: whatHappened(ball) })));
    const answer = await this.ai.ask({ system: RULES, user, maxTokens: 60 * jobs.length, temperature: 0.8 }, LIMITS, readLines).catch(() => null);
    for (const [i, { position, ball }] of jobs.entries()) {
      const line = checkLine(answer?.value.get(i + 1) ?? "", ball);
      if (!line) continue;
      await this.pool.query("INSERT INTO commentary (seed, position, line, written_by) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [seed, position, line, answer!.by]);
      this.ready.set(`${seed}:${position}`, line);
    }
  }
}
