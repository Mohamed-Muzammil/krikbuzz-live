// The words for one ball: what we tell the AI, how we check its line, and our own plain line.
// Everything here uses that one ball only.
import { DEMO_TEAMS } from "../engine/teams.js";
import type { Delivery } from "../engine/types.js";

const MAX_LENGTH = 140;
const HOW_OUT = { bowled: "bowled", caught: "caught", lbw: "leg before wicket (lbw)", runout: "run out" };
const RUNS = ["no run", "one run", "two runs", "three runs", "FOUR", "five runs", "SIX"];

/** The ball in plain words, for the AI. */
export function whatHappened(ball: Delivery): string {
  if (ball.wicket) return `WICKET, ${ball.batter} is out, ${HOW_OUT[ball.wicket.kind]}`;
  const bat = RUNS[ball.runsBatter] ?? `${ball.runsBatter} runs`;
  if (ball.extraType === "wide") return "wide ball, one extra";
  if (ball.extraType === "noball") return ball.runsBatter > 0 ? `no-ball, and ${bat} off the bat` : "no-ball, one extra";
  if (ball.extraType) return `${ball.extraType === "bye" ? "bye" : "leg-bye"}, not off the bat`;
  return ball.runsBatter === 0 ? "dot ball, no run" : `${bat} by ${ball.batter}`;
}

const ALL_NAMES = new Set(DEMO_TEAMS.flatMap((team) => team.players).flatMap((name) => name.split(" ")));

// Words that say something happened. Each is only allowed when it really did.
const CLAIMS: { words: RegExp; isTrue: (ball: Delivery) => boolean }[] = [
  { words: /\b(six|sixer|maximum)\b/i, isTrue: (b) => b.runsBatter === 6 },
  { words: /\bfour\b/i, isTrue: (b) => b.runsBatter === 4 },
  { words: /\b(boundary|boundaries|fence|ropes?)\b/i, isTrue: (b) => b.runsBatter === 4 || b.runsBatter === 6 },
  { words: /\b(out|wicket|gone|departs?|dismiss\w*|walks? back)\b/i, isTrue: (b) => b.wicket !== null },
  { words: /\bstrikes\b|\bbreakthrough\b/i, isTrue: (b) => b.wicket !== null },
  { words: /\b(caught|catch|catches)\b/i, isTrue: (b) => b.wicket?.kind === "caught" },
  { words: /\b(bowled|stumps?|timber|castled)\b/i, isTrue: (b) => b.wicket?.kind === "bowled" },
  { words: /\b(lbw|leg before|plumb)\b/i, isTrue: (b) => b.wicket?.kind === "lbw" },
  { words: /\b(run[ -]?out|short of (his|the|their))\b/i, isTrue: (b) => b.wicket?.kind === "runout" },
  { words: /\bwides?\b/i, isTrue: (b) => b.extraType === "wide" },
  { words: /\bno[ -]?ball\b/i, isTrue: (b) => b.extraType === "noball" },
  { words: /\b(leg[ -]?)?byes?\b/i, isTrue: (b) => b.extraType === "bye" || b.extraType === "legbye" },
  { words: /\b(dot|no runs?|scoreless)\b/i, isTrue: (b) => b.runsBatter === 0 && b.extraRuns === 0 },
  { words: /\b(two|couple|brace|double)\b/i, isTrue: (b) => b.runsBatter === 2 },
  { words: /\b(three|triple)\b/i, isTrue: (b) => b.runsBatter === 3 },
  { words: /\bsingles?\b/i, isTrue: (b) => b.runsBatter === 1 },
  { words: /\bone run\b/i, isTrue: (b) => b.runsBatter + b.extraRuns === 1 },
  // About other balls. Each line must stand on its own ball.
  { words: /\b(another|again|back[ -]to[ -]back|consecutive|in a row|(this|the|an) over|next ball|last ball|previous|off the mark|opens? (his|her|their|the) account|first (run|runs|ball|boundary|wicket))\b/i, isTrue: () => false },
  // Not in our data at all, so always made up.
  {
    words:
      /\b(covers?|mid-?(wicket|on|off)|long-?(on|off)|point|slips?|gully|third man|fine leg|square|yorker|bouncer|full toss|googly|slower|defen\w*|block(s|ed)?|edge[sd]?|swing\w*|spin\w*|pull(s|ed)?|driv(e|es|en)|drove|cuts?|hook(s|ed)?|sweeps?|swept|flick(s|ed)?|crowds?|fans|stands?|fielders?|keeper|umpire|captain|debut|hundred|century|fifty|hat-?trick|seven|eight|nine|ten)\b/i,
    isTrue: () => false,
  },
];

/** The cleaned line, or null if it says anything this ball's data doesn't. */
export function checkLine(raw: string, ball: Delivery): string | null {
  const line = raw.replace(/\s+/g, " ").replace(/^["“*\s]+|["”*\s]+$/g, "").replaceAll("—", ", ").replaceAll(" ,", ",").trim();
  if (line.length < 10 || line.length > MAX_LENGTH) return null;
  if (/[\d<>{}|]/.test(line)) return null; // no numbers from the AI, ever
  if (CLAIMS.some(({ words, isTrue }) => words.test(line) && !isTrue(ball))) return null;

  const allowed = new Set(`${ball.batter} ${ball.bowler}`.split(" "));
  for (const { 0: word, index } of line.matchAll(/\p{Lu}[\p{L}]+/gu)) {
    if (allowed.has(word)) continue;
    if (ALL_NAMES.has(word)) return null; // a player who had nothing to do with this ball
    const startsSentence = index === 0 || /[.!?:]["”']?\s+["“']?$/.test(line.slice(0, index));
    if (!startsSentence && word !== word.toUpperCase()) return null; // some other name
  }
  return line;
}

/** Our own line, for when the AI's isn't ready or didn't pass the check. */
export function plainLine(ball: Delivery, position: number): string {
  const { batter, bowler } = ball;
  const pick = (...options: string[]) => options[position % options.length]!;
  if (ball.wicket) {
    return {
      bowled: pick(`Bowled him! ${bowler} gets through ${batter}.`, `${bowler} hits the stumps, and ${batter} is gone.`),
      caught: pick(`Caught! ${batter} has to go, and ${bowler} has the wicket.`, `In the air, and caught. ${bowler} gets ${batter}.`),
      lbw: pick(`Leg before! ${bowler} traps ${batter}.`, `${batter} is out leg before to ${bowler}.`),
      runout: pick(`Run out! ${batter} doesn't make it.`, `Trouble between the wickets, and ${batter} is run out.`),
    }[ball.wicket.kind];
  }
  if (ball.extraType === "wide") return pick(`${bowler} sends it wide. A free run.`, `Too wide from ${bowler}.`);
  if (ball.extraType === "noball") return `No-ball from ${bowler}. That one does not count.`;
  if (ball.extraType) return `${batter} misses it, but they still run.`;
  if (ball.runsBatter === 6) return pick(`${batter} launches ${bowler} for six!`, `Six! That's huge from ${batter}.`);
  if (ball.runsBatter === 4) return pick(`${batter} finds the boundary off ${bowler}.`, `Four! Well hit by ${batter}.`);
  if (ball.runsBatter === 0) return pick(`${bowler} keeps ${batter} quiet.`, `No run. Good ball from ${bowler}.`, `${batter} can't get it away.`);
  if (ball.runsBatter === 1) return pick(`${batter} takes a single.`, `Just the one for ${batter}.`);
  return `${batter} runs hard and gets ${ball.runsBatter === 2 ? "two" : ball.runsBatter === 3 ? "three" : ball.runsBatter}.`;
}
