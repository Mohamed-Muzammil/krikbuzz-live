import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listen, type Recognition } from "./listen";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setup(change: Partial<Recognition> = {}) {
  const recognition: Recognition = { lang: "", interimResults: false, onresult: null, onerror: null, onend: null, start: vi.fn(), stop: vi.fn(), abort: vi.fn(), ...change };
  const on = { hearing: vi.fn(), heard: vi.fn(), failed: vi.fn() };
  const listening = listen(recognition, on);
  const hear = (...parts: string[]) => recognition.onresult?.({ results: parts.map((transcript) => [{ transcript }]) });
  return { recognition, on, listening, hear };
}

describe("asking by voice", () => {
  it("shows the words while the fan speaks, and asks once at the end", () => {
    const { recognition, on, hear } = setup();
    expect(recognition.lang).toBe("en-IN");
    hear("who is");
    hear("who is", " the top scorer");
    expect(on.hearing.mock.calls).toEqual([["who is"], ["who is the top scorer"]]);
    expect(on.heard).not.toHaveBeenCalled();
    recognition.onend?.();
    recognition.onend?.();
    expect(on.heard.mock.calls).toEqual([["who is the top scorer"]]);
    expect(on.failed).not.toHaveBeenCalled();
  });

  it("says so when nothing was heard, or the microphone is blocked", () => {
    const silent = setup();
    silent.recognition.onerror?.({ error: "no-speech" });
    silent.recognition.onend?.();
    expect(silent.on.failed.mock.calls).toEqual([["I didn't hear a question. Tap the button and try again."]]);

    const blocked = setup();
    blocked.recognition.onerror?.({ error: "not-allowed" });
    blocked.recognition.onend?.();
    expect(blocked.on.failed).toHaveBeenCalledTimes(1);
    expect(blocked.on.failed.mock.calls[0]![0]).toMatch(/microphone is blocked.*type your question/);

    const broken = setup({ start: () => { throw new Error("no"); } });
    expect(broken.on.failed).toHaveBeenCalledTimes(1);
  });

  it("stops by itself, also when the browser never says that it stopped", () => {
    const { recognition, on, hear } = setup();
    hear("what is the score");
    vi.advanceTimersByTime(12_000);
    expect(recognition.stop).toHaveBeenCalledTimes(1);
    expect(on.heard).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2_000);
    expect(on.heard).toHaveBeenCalledWith("what is the score");
  });

  it("forgets everything after cancel, and never sends more than the server takes", () => {
    const { listening, recognition, on, hear } = setup();
    listening.cancel();
    hear("late words");
    recognition.onend?.();
    vi.runAllTimers();
    expect(on.heard).not.toHaveBeenCalled();
    expect(on.failed).not.toHaveBeenCalled();

    const long = setup();
    long.hear("x".repeat(500));
    long.recognition.onend?.();
    expect(long.on.heard.mock.calls[0]![0]).toHaveLength(200);
  });
});
