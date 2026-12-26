// Reads commentary aloud. Lines often take longer than the 2.8 s between balls,
// so big moments go first and ordinary balls may be skipped.
import type { Ball } from "./liveMatch";

/** `done` gets false if nothing was heard. Speaking again stops the previous line. */
export interface Speaker {
  speak: (text: string, done: (heard: boolean) => void) => void;
  stop: () => void;
}

const ORDINARY = 0;
const BIG = 1;
const HUGE = 2;

export const HELLO = "Voice commentary is on.";

interface Line {
  text: string;
  size: number;
}

export function lineFor(ball: Ball, oversPerSide: number): Line {
  const { runs, wickets, overs, target, result } = ball.scoreAfter;
  const { battingTeam: team, commentary } = ball;
  if (result) return { size: HUGE, text: `${commentary} And that is the end of the match. ${result}.` };
  if (ball.innings === 1 && (wickets === 10 || overs === `${oversPerSide}.0`)) {
    const total = wickets === 10 ? `${team} are all out for ${runs}` : `${team} finish on ${runs} for ${wickets}`;
    return { size: HUGE, text: `${commentary} That is the end of the innings. ${total}. The target is ${runs + 1}.` };
  }
  const overEnds = ball.legal && overs.endsWith(".0");
  const need = target === null ? "" : ` They need ${target - runs} more.`;
  const score = overEnds ? ` After ${parseInt(overs)} over${overs === "1.0" ? "" : "s"}, ${runs} for ${wickets}.${need}` : "";
  if (ball.wicket) return { size: HUGE, text: `${commentary}${score || ` ${team} are ${runs} for ${wickets}.`}` };
  return { size: overEnds || ball.runsBatter >= 4 ? BIG : ORDINARY, text: commentary + score };
}

export class VoiceCommentary {
  private on = false;
  private paused = false;
  private now: Line | null = null;
  private waiting: Line[] = [];
  private lastSeq = 0;
  private silentInARow = 0;

  constructor(
    private readonly speaker: Speaker,
    private readonly oversPerSide: number,
    private readonly onProblem: () => void = () => {},
  ) {}

  /** Must be called from a tap, or phones block the sound. */
  start(latest: Ball | undefined) {
    this.on = true;
    this.paused = false;
    this.silentInARow = 0;
    this.lastSeq = latest?.seq ?? 0;
    this.say({ size: BIG, text: HELLO });
  }

  stop() {
    this.on = false;
    this.now = null;
    this.waiting = [];
    this.speaker.stop();
  }

  pause(on: boolean) {
    if (!this.on || this.paused === on) return;
    this.paused = on;
    if (!on) return;
    this.now = null;
    this.waiting = [];
    this.speaker.stop();
  }

  ball(ball: Ball) {
    if (!this.on || ball.seq <= this.lastSeq) return;
    this.lastSeq = ball.seq;
    if (this.paused) return;
    const line = lineFor(ball, this.oversPerSide);
    if (!this.now) return this.say(line);
    if (line.size === HUGE && this.now.size === ORDINARY) {
      this.waiting = this.waiting.filter((l) => l.size !== ORDINARY);
      if (this.waiting.length === 0) return this.say(line);
    }
    if (line.size === ORDINARY && this.waiting.some((l) => l.size !== ORDINARY)) return;
    this.waiting = [...this.waiting.filter((l) => l.size !== ORDINARY), line];
    if (this.waiting.length > 2) {
      const smallest = Math.min(...this.waiting.map((l) => l.size));
      this.waiting.splice(this.waiting.findIndex((l) => l.size === smallest), 1);
    }
  }

  private say(line: Line) {
    this.now = line;
    this.speaker.speak(line.text, (heard) => {
      if (this.now !== line) return;
      this.now = null;
      this.silentInARow = heard ? 0 : this.silentInARow + 1;
      if (this.silentInARow >= 2) {
        this.stop();
        this.onProblem();
        return;
      }
      const next = this.waiting.shift();
      if (next && this.on) this.say(next);
    });
  }
}
