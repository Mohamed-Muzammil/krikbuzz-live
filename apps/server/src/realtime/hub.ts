// Sends every ball to every fan, and replays missed balls to fans who reconnect.
import type { BallEvent } from "../matches/types.js";

/** The little we need from a WebSocket. Tests can pass a fake one. */
export interface FanSocket {
  readonly bufferedAmount: number;
  send(text: string): void;
  terminate(): void;
}

interface SavedBall {
  seq: number;
  text: string;
}

interface Room {
  balls: SavedBall[]; // recent balls, oldest first
  fans: Set<FanSocket>;
}

const MAX_BALLS = 1_000;
const MAX_WAITING_BYTES = 1_000_000;

export class Hub {
  private readonly rooms = new Map<string, Room>();

  /** Open a match, with the balls already in the database. */
  open(matchId: string, balls: BallEvent[]): void {
    this.rooms.set(matchId, { balls: balls.map(toSaved), fans: new Set() });
  }

  has(matchId: string): boolean {
    return this.rooms.has(matchId);
  }

  lastSeq(matchId: string): number {
    return this.rooms.get(matchId)?.balls.at(-1)?.seq ?? 0;
  }

  fanCount(): number {
    let total = 0;
    for (const room of this.rooms.values()) total += room.fans.size;
    return total;
  }

  /**
   * Remember a ball and send it to everyone. Returns false if an earlier ball is
   * missing, so the caller can load the gap from the database first.
   */
  publish(ball: BallEvent): boolean {
    const room = this.rooms.get(ball.matchId);
    if (!room) return true;
    const last = room.balls.at(-1)?.seq;
    if (last !== undefined && ball.seq <= last) return true; // already sent
    if (last !== undefined && ball.seq > last + 1) return false;

    const saved = toSaved(ball); // turn into text once, not once per fan
    room.balls.push(saved);
    if (room.balls.length > MAX_BALLS) room.balls.shift();
    for (const fan of room.fans) this.send(room, fan, saved.text);
    return true;
  }

  /**
   * Add a fan. The missed balls and joining the live list happen in one go, with no
   * "await" between them. Node does one thing at a time, so no ball can slip in between.
   */
  join(matchId: string, fan: FanSocket, since: number | null): void {
    const room = this.rooms.get(matchId);
    if (!room) return;
    const first = room.balls[0]?.seq ?? 1;
    const last = this.lastSeq(matchId);

    // Asked for balls we no longer keep, or a seq that doesn't exist: tell them to start fresh.
    const outOfRange = since !== null && (since < first - 1 || since > last);
    fan.send(JSON.stringify({ type: outOfRange ? "reset" : "state", matchId, firstSeq: first, lastSeq: last, serverTime: new Date().toISOString() }));

    if (since === null) {
      const latest = room.balls.at(-1); // new fan: just show the current score
      if (latest) fan.send(latest.text);
    } else {
      const from = since > last ? 0 : since;
      for (const ball of room.balls) if (ball.seq > from) fan.send(ball.text);
    }
    room.fans.add(fan);
  }

  /** Send something that isn't a ball, such as the leaderboard. Not kept for replay. */
  broadcast(matchId: string, message: object): void {
    const room = this.rooms.get(matchId);
    if (!room) return;
    const text = JSON.stringify(message);
    for (const fan of room.fans) this.send(room, fan, text);
  }

  leave(matchId: string, fan: FanSocket): void {
    this.rooms.get(matchId)?.fans.delete(fan);
  }

  private send(room: Room, fan: FanSocket, text: string): void {
    // One very slow phone must not use up our memory. It can reconnect and catch up.
    if (fan.bufferedAmount > MAX_WAITING_BYTES) {
      room.fans.delete(fan);
      fan.terminate();
      return;
    }
    fan.send(text);
  }
}

function toSaved(ball: BallEvent): SavedBall {
  return { seq: ball.seq, text: JSON.stringify(ball) };
}
