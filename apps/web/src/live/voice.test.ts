import { describe, expect, it } from "vitest";
import type { Ball } from "./liveMatch";
import { lineFor, pickVoice, VoiceCommentary } from "./voice";

const ball = (seq: number, change: Partial<Ball> = {}, score: Partial<Ball["scoreAfter"]> = {}) =>
  ({
    seq, innings: 1, legal: true, runsBatter: 0, wicket: null, battingTeam: "Hawks", commentary: `Line ${seq}.`,
    ...change, scoreAfter: { runs: 50, wickets: 2, overs: "7.3", target: null, result: null, ...score },
  }) as Ball;
const wicket = (seq: number) => ball(seq, { wicket: { kind: "caught", playerOut: "A" } });
const six = (seq: number) => ball(seq, { runsBatter: 6 });

/** Remembers what was said. `end()` finishes the current line. */
function setup() {
  const said: string[] = [];
  let done = () => {};
  const voice = new VoiceCommentary({ speak: (text, onDone) => void (said.push(text), (done = onDone)), stop: () => said.push("(stopped)") }, 20);
  return { voice, said, end: () => done() };
}
function started() {
  const s = setup();
  s.voice.start(ball(1));
  s.end();
  s.said.length = 0;
  return s;
}

describe("voice commentary", () => {
  it("says nothing until it is turned on, and nothing after it is turned off", () => {
    const { voice, said } = setup();
    voice.ball(ball(1));
    expect(said).toEqual([]);
    voice.start(ball(1));
    expect(said).toEqual(["Voice commentary is on. Hawks are 50 for 2."]);
    voice.stop();
    voice.ball(six(2));
    expect(said.at(-1)).toBe("(stopped)");
  });

  it("skips ordinary balls when it is behind, and reads only the newest", () => {
    const { voice, said, end } = started();
    for (const seq of [2, 3, 4, 5]) voice.ball(ball(seq));
    end();
    end();
    expect(said).toEqual(["Line 2.", "Line 5."]);
  });

  it("lets a wicket cut into an ordinary ball, and ignores the old line ending late", () => {
    const { voice, said, end } = started();
    voice.ball(ball(2));
    const oldEnd = end;
    voice.ball(wicket(3));
    expect(said).toEqual(["Line 2.", "Line 3. Hawks are 50 for 2."]);
    voice.ball(ball(4));
    oldEnd();
    expect(said.at(-1)).toBe("Line 4.");
  });

  it("never drops a wicket, and keeps big moments in order", () => {
    const { voice, said, end } = started();
    voice.ball(six(2));
    voice.ball(wicket(3));
    voice.ball(six(4));
    voice.ball(wicket(5));
    voice.ball(ball(6));
    end();
    end();
    end();
    expect(said.map((text) => text.slice(0, 7))).toEqual(["Line 2.", "Line 3.", "Line 5."]);
  });

  it("does not repeat a ball it already heard", () => {
    const { voice, said, end } = started();
    voice.ball(ball(2));
    end();
    voice.ball(ball(2));
    expect(said).toEqual(["Line 2."]);
  });

  it("says the score after an over, and the target and result at the right time", () => {
    expect(lineFor(ball(9, {}, { overs: "8.0" }), 20).text).toBe("Line 9. After 8 overs, 50 for 2.");
    expect(lineFor(ball(9, {}, { overs: "1.0" }), 20).text).toContain("After 1 over, ");
    expect(lineFor(ball(9, { legal: false }, { overs: "8.0" }), 20).text).toBe("Line 9.");
    expect(lineFor(ball(9, { innings: 2 }, { overs: "8.0", target: 100 }), 20).text).toContain("They need 50 more.");
    expect(lineFor(ball(9, {}, { overs: "20.0" }), 20).text).toBe("Line 9. That is the end of the innings. Hawks finish on 50 for 2. The target is 51.");
    expect(lineFor(ball(9, {}, { wickets: 10 }), 20).text).toContain("Hawks are all out for 50. The target is 51.");
    expect(lineFor(ball(9, { innings: 2 }, { result: "Hawks won by 3 wickets" }), 20).text).toBe("Line 9. And that is the end of the match. Hawks won by 3 wickets.");
  });

  it("prefers an Indian English voice", () => {
    const voices = ["de-DE", "en-US", "en-GB", "en_IN"].map((lang) => ({ lang }));
    expect(pickVoice(voices)?.lang).toBe("en_IN");
    expect(pickVoice(voices.slice(0, 2))?.lang).toBe("en-US");
    expect(pickVoice([{ lang: "de-DE" }])).toBeUndefined();
  });
});
