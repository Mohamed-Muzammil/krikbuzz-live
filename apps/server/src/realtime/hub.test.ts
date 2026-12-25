import { describe, expect, it } from "vitest";
import type { BallEvent } from "../matches/types.js";
import { Hub, type FanSocket } from "./hub.js";

const ball = (seq: number) => ({ type: "ball", matchId: "demo", seq }) as BallEvent;

function fakeFan() {
  const messages: any[] = [];
  const fan = {
    bufferedAmount: 0,
    closed: false,
    send: (text: string) => void messages.push(JSON.parse(text)),
    terminate() {
      this.closed = true;
    },
  } satisfies FanSocket & { closed: boolean };
  const seqs = () => messages.filter((m) => m.type === "ball").map((m) => m.seq);
  return { fan, messages, seqs };
}

function hubWith(...seqs: number[]) {
  const hub = new Hub();
  hub.open("demo", seqs.map(ball));
  return hub;
}

describe("hub", () => {
  it("a returning fan gets every missed ball in order, then live ones", () => {
    const hub = hubWith(1, 2, 3, 4, 5);
    const { fan, seqs } = fakeFan();
    hub.join("demo", fan, 2);
    hub.publish(ball(6));
    expect(seqs()).toEqual([3, 4, 5, 6]);
  });

  it("a fan who missed nothing gets only live balls", () => {
    const hub = hubWith(1, 2);
    const { fan, seqs } = fakeFan();
    hub.join("demo", fan, 2);
    expect(seqs()).toEqual([]);
    hub.publish(ball(3));
    expect(seqs()).toEqual([3]);
  });

  it("a new fan gets the latest ball, then live ones", () => {
    const hub = hubWith(1, 2, 3);
    const { fan, seqs } = fakeFan();
    hub.join("demo", fan, null);
    hub.publish(ball(4));
    expect(seqs()).toEqual([3, 4]);
  });

  it("never sends the same ball twice", () => {
    const hub = hubWith(1);
    const { fan, seqs } = fakeFan();
    hub.join("demo", fan, 1);
    hub.publish(ball(2));
    hub.publish(ball(2));
    expect(seqs()).toEqual([2]);
  });

  it("refuses a ball when an earlier one is missing", () => {
    const hub = hubWith(1);
    const { fan, seqs } = fakeFan();
    hub.join("demo", fan, 1);
    expect(hub.publish(ball(3))).toBe(false);
    expect(seqs()).toEqual([]);
  });

  it("says reset when the fan was away too long, or knows a seq we don't", () => {
    const hub = hubWith(100, 101);
    const old = fakeFan();
    hub.join("demo", old.fan, 5);
    expect(old.messages[0].type).toBe("reset");
    expect(old.seqs()).toEqual([100, 101]);

    const ahead = fakeFan();
    hub.join("demo", ahead.fan, 500);
    expect(ahead.messages[0].type).toBe("reset");
    expect(ahead.seqs()).toEqual([100, 101]);
  });

  it("drops a fan who is far too slow, without hurting the others", () => {
    const hub = hubWith(1);
    const slow = fakeFan();
    const fine = fakeFan();
    hub.join("demo", slow.fan, 1);
    hub.join("demo", fine.fan, 1);
    slow.fan.bufferedAmount = 5_000_000;
    hub.publish(ball(2));
    expect(slow.fan.closed).toBe(true);
    expect(fine.seqs()).toEqual([2]);
    expect(hub.fanCount()).toBe(1);
  });
});
