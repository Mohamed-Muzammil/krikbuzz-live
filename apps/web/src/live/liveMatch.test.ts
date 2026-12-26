import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Ball, LiveMatch } from "./liveMatch";

class FakeSocket {
  static all: FakeSocket[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  close() {}
  send(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  balls(...seqs: number[]) {
    for (const seq of seqs) this.send({ type: "ball", seq } as Ball);
  }
}

const newest = () => FakeSocket.all.at(-1)!;
const setup = (since = 0) => {
  const live = new LiveMatch({ since, url: (s) => `since=${s}`, createSocket: (url) => new FakeSocket(url) as unknown as WebSocket });
  live.connect();
  return { live, seqs: () => live.getSnapshot().balls.map((b) => b.seq), status: () => live.getSnapshot().status };
};

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.all = [];
});
afterEach(() => void vi.useRealTimers());

describe("live match", () => {
  it("goes from connecting, to catching up, to live", () => {
    const { seqs, status } = setup(2);
    expect(status()).toBe("connecting");
    newest().send({ type: "state", firstSeq: 1, lastSeq: 4 });
    expect(status()).toBe("catching-up");
    newest().balls(3, 4);
    expect(status()).toBe("live");
    expect(seqs()).toEqual([3, 4]);
  });

  it("after a drop, asks from the last ball it saw and gets the missed ones", () => {
    const { live, seqs, status } = setup();
    newest().send({ type: "state", firstSeq: 1, lastSeq: 1 });
    newest().balls(1, 2);
    newest().onclose?.();
    expect(status()).toBe("offline");
    vi.advanceTimersByTime(600);
    expect(newest().url).toBe("since=2");
    newest().send({ type: "state", firstSeq: 1, lastSeq: 5 });
    newest().balls(3, 4, 5, 6);
    expect(seqs()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(live.getSnapshot().recovered).toEqual({ from: 3, to: 5 });
  });

  it("ignores repeated balls, and reconnects if one is missing", () => {
    const { seqs } = setup();
    newest().balls(1, 1, 2, 4);
    expect(seqs()).toEqual([1, 2]);
    expect(FakeSocket.all).toHaveLength(2);
    expect(newest().url).toBe("since=2");
  });

  it("starts fresh when the server says reset", () => {
    const { seqs, status } = setup(5);
    newest().send({ type: "reset", firstSeq: 100, lastSeq: 101 });
    newest().balls(100, 101);
    expect(seqs()).toEqual([100, 101]);
    expect(status()).toBe("live");
  });

  it("reconnects when the line goes silent", () => {
    const { status } = setup();
    newest().send({ type: "state", firstSeq: 1, lastSeq: 0 });
    expect(status()).toBe("live");
    vi.advanceTimersByTime(8_000);
    expect(status()).toBe("offline");
    vi.advanceTimersByTime(600);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it("stays offline for the whole demo, even if the phone says it is back online", () => {
    const { live } = setup();
    live.goOffline(10_000);
    vi.advanceTimersByTime(5_000);
    live.connect();
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(5_000);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it("comes back after the demo, even if the phone's clock was moved back meanwhile", () => {
    const { live } = setup();
    live.goOffline(10_000);
    vi.setSystemTime(Date.now() - 60_000);
    vi.advanceTimersByTime(10_000);
    expect(FakeSocket.all).toHaveLength(2);
  });
});
