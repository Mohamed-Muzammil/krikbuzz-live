// Step 1: collect every sentence the voice can say, from the balls of a running match,
// and say how many of them have no sound yet.
// Usage: npx tsx tools/voice/texts.mts https://the-live-site texts.json
import { readFileSync, writeFileSync } from "node:fs";
import { DEMO_SEEDS, generateScript, playScript } from "../../apps/server/src/engine/script.js";
import type { BallEvent } from "../../apps/server/src/matches/types.js";
import { HELLO, lineFor } from "../../apps/web/src/live/voice.js";
import { soundName } from "../../apps/web/src/live/voice-files.js";

const [site, file] = process.argv.slice(2) as [string, string];
const have = new Set<string>(JSON.parse(readFileSync("apps/web/public/voice/list.json", "utf8")));
let silent = 0;
let texts: Record<string, string> = {};
try {
  texts = JSON.parse(readFileSync(file, "utf8"));
} catch {
  // first run
}
const add = (text: string) => {
  const name = soundName(text);
  if (texts[name] !== undefined && texts[name] !== text) throw new Error(`Two texts share one name: ${text}`);
  texts[name] = text;
};
add(HELLO);

const { balls } = (await (await fetch(`${site}/api/matches/demo/balls?since=0`)).json()) as { balls: BallEvent[] };
const same = (b: any) => [b.innings, b.over, b.delivery, b.runsBatter, b.extraRuns, b.batter, b.scoreAfter.runs].join();
const loops = new Map<number, Map<string, BallEvent>>();
for (const ball of balls) loops.set(ball.loop, (loops.get(ball.loop) ?? new Map()).set(same(ball), ball));
for (const seed of DEMO_SEEDS) {
  const wanted = playScript(generateScript(seed)).deliveries.map(same);
  const found = new Map<string, BallEvent>();
  for (const loop of loops.values()) if ([...loop.keys()].every((key) => wanted.includes(key))) for (const [key, ball] of loop) found.set(key, ball); // the newest wins
  for (const ball of found.values()) {
    const { text } = lineFor(ball, 20);
    add(text);
    if (!have.has(soundName(text))) silent += 1;
  }
  console.log(`match ${seed}: ${found.size} of ${wanted.length} balls`);
}
writeFileSync(file, JSON.stringify(texts, null, 1));
console.log(Object.keys(texts).length, "different sentences,", Object.values(texts).join("").length, "letters");
console.log(silent, "balls have no sound yet");
