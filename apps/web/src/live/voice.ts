// Reads the commentary aloud, like radio. A ball comes every 2.5 s and many lines take longer
// than that to say, so it never tries to read everything: big moments first, and an ordinary
// ball is skipped when a newer one is already here.
import type { Ball } from "./liveMatch";

/** Says one text and calls `done` when it ends. Starting a new one stops the old one. */
export interface Speaker {
  speak: (text: string, done: () => void) => void;
  stop: () => void;
}

const ORDINARY = 0;
const BIG = 1; // four, six, or the end of an over
const HUGE = 2; // wicket, end of an innings, result

interface Line {
  text: string;
  size: number;
}

/** What to say about a ball. Only uses that ball's data and its checked commentary line. */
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
  private now: Line | null = null;
  private waiting: Line[] = [];
  private lastSeq = 0;

  constructor(
    private readonly speaker: Speaker,
    private readonly oversPerSide: number,
  ) {}

  /** Call this straight from a tap: phones only allow sound that a tap has started. */
  start(latest: Ball | undefined) {
    this.on = true;
    this.lastSeq = latest?.seq ?? 0;
    const score = latest && !latest.scoreAfter.result ? ` ${latest.battingTeam} are ${latest.scoreAfter.runs} for ${latest.scoreAfter.wickets}.` : "";
    this.say({ size: BIG, text: `Voice commentary is on.${score}` });
  }

  stop() {
    this.on = false;
    this.now = null;
    this.waiting = [];
    this.speaker.stop();
  }

  ball(ball: Ball) {
    if (!this.on || ball.seq <= this.lastSeq) return;
    this.lastSeq = ball.seq;
    const line = lineFor(ball, this.oversPerSide);
    if (!this.now) return this.say(line);
    if (line.size === HUGE && this.now.size === ORDINARY) {
      this.waiting = this.waiting.filter((l) => l.size !== ORDINARY);
      if (this.waiting.length === 0) return this.say(line); // a wicket can't wait for a dot ball
    }
    if (line.size === ORDINARY && this.waiting.some((l) => l.size !== ORDINARY)) return; // already behind
    this.waiting = [...this.waiting.filter((l) => l.size !== ORDINARY), line];
    if (this.waiting.length > 2) {
      const smallest = Math.min(...this.waiting.map((l) => l.size));
      this.waiting.splice(this.waiting.findIndex((l) => l.size === smallest), 1);
    }
  }

  private say(line: Line) {
    this.now = line;
    this.speaker.speak(line.text, () => {
      if (this.now !== line) return; // it was cut short by a bigger moment
      this.now = null;
      const next = this.waiting.shift();
      if (next && this.on) this.say(next);
    });
  }
}

/** An Indian English voice if there is one, then British, then any English. */
export function pickVoice<V extends { lang: string }>(voices: readonly V[]): V | undefined {
  const lang = (voice: V) => voice.lang.replace("_", "-").toLowerCase(); // Android writes en_IN
  return ["en-in", "en-gb", "en"].map((wanted) => voices.find((voice) => lang(voice).startsWith(wanted))).find(Boolean);
}

const SILENT_MS = 8_000; // some voices load over the internet, so the first line can take a few seconds
const STUCK_MS = 20_000; // some browsers forget to say that a line has ended

export function browserSpeaker(onProblem: () => void): Speaker {
  const synth = window.speechSynthesis;
  let current: SpeechSynthesisUtterance | null = null; // kept, or Chrome may drop it halfway
  let timer: ReturnType<typeof setTimeout> | undefined;
  let problemsInARow = 0;

  function stop() {
    current = null;
    clearTimeout(timer);
    synth.cancel();
  }

  return {
    stop,
    speak(text, done) {
      if (current || synth.speaking) stop();
      const line = new SpeechSynthesisUtterance(text);
      const voice = pickVoice(synth.getVoices());
      if (voice) line.voice = voice;
      line.lang = voice?.lang ?? "en-IN";
      line.rate = 1.15;
      current = line;
      const finish = (problem: boolean) => {
        if (current !== line) return; // an old line, already replaced
        current = null;
        clearTimeout(timer);
        problemsInARow = problem ? problemsInARow + 1 : 0;
        if (problemsInARow >= 2) {
          problemsInARow = 0;
          onProblem();
        } else done(); // one bad line is just skipped
      };
      line.onstart = () => {
        if (current !== line) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          synth.cancel();
          finish(false);
        }, STUCK_MS);
      };
      line.onend = () => finish(false);
      line.onerror = () => finish(true);
      timer = setTimeout(() => {
        synth.cancel();
        finish(true);
      }, SILENT_MS);
      synth.speak(line);
    },
  };
}
