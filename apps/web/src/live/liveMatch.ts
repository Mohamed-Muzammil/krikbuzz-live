// Keeps one live connection to the match and never loses a ball.
// It remembers the last seq it has seen. After a drop it reconnects with that
// number, and the server sends everything that was missed, in order.
import type { ChatMessage } from "../../../server/src/chat/types";
import type { BallEvent } from "../../../server/src/matches/types";
import type { LeaderboardRow } from "../../../server/src/predictions/types";

export type Ball = BallEvent;
export type Status = "connecting" | "catching-up" | "live" | "offline";

export interface Snapshot {
  status: Status;
  balls: Ball[]; // oldest first
  recovered: { from: number; to: number } | null; // the balls we got back after the last drop
  leaderboard: LeaderboardRow[] | null; // null until the server sends one
  chat: ChatMessage[]; // messages that arrived live, oldest first
}

interface Options {
  url: (since: number) => string;
  since: number;
  createSocket?: (url: string) => WebSocket;
}

const BALLS_KEPT = 120;
const MESSAGES_KEPT = 100;
const QUIET_LIMIT_MS = 8_000; // a ball comes every 2.8 s, so this much silence means the line is dead

export class LiveMatch {
  private snapshot: Snapshot = { status: "connecting", balls: [], recovered: null, leaderboard: null, chat: [] };
  private readonly listeners = new Set<() => void>();
  private readonly createSocket: (url: string) => WebSocket;
  private socket: WebSocket | null = null;
  private lastSeq: number;
  private catchUpTo = 0;
  private recovering: { from: number; to: number } | null = null;
  private wasConnected = false;
  private failedTries = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private quietTimer: ReturnType<typeof setTimeout> | undefined;
  private pausedUntil = 0;

  constructor(private readonly options: Options) {
    this.lastSeq = options.since;
    this.createSocket = options.createSocket ?? ((url) => new WebSocket(url));
  }

  // React reads the state through these two.
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;

  connect = () => {
    if (this.socket || Date.now() < this.pausedUntil) return;
    clearTimeout(this.retryTimer);
    const socket = this.createSocket(this.options.url(this.lastSeq));
    this.socket = socket;
    this.watchForSilence();
    socket.onmessage = (event) => {
      if (this.socket !== socket) return; // a late message from an old connection
      this.watchForSilence();
      this.receive(JSON.parse(event.data as string));
    };
    socket.onclose = () => {
      if (this.socket === socket) this.lost();
    };
  };

  /** Drop the connection on purpose, to show that no ball gets lost. */
  goOffline(ms: number) {
    this.pausedUntil = Date.now() + ms;
    this.update({ recovered: null });
    this.lost();
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      this.pausedUntil = 0; // don't trust the phone's clock, it may have been changed
      this.connect();
    }, ms);
  }

  stop() {
    clearTimeout(this.retryTimer);
    this.closeSocket();
  }

  private receive(message: any) {
    if (message.type === "reset") {
      // We were away longer than the server remembers. Start again from what it still has.
      this.lastSeq = message.firstSeq - 1;
      this.catchUpTo = message.lastSeq;
      this.recovering = null;
      this.snapshot = { ...this.snapshot, balls: [], recovered: null };
      this.connected();
    } else if (message.type === "state") {
      this.catchUpTo = message.lastSeq;
      const missed = message.lastSeq > this.lastSeq;
      this.recovering = missed && this.wasConnected ? { from: this.lastSeq + 1, to: message.lastSeq } : null;
      this.connected();
    } else if (message.type === "ball") {
      this.addBall(message);
    } else if (message.type === "leaderboard") {
      this.update({ leaderboard: message.leaderboard });
    } else if (message.type === "chat") {
      this.update({ chat: [...this.snapshot.chat, message.message].slice(-MESSAGES_KEPT) });
    }
  }

  private connected() {
    this.wasConnected = true;
    this.failedTries = 0;
    this.update({ status: this.lastSeq < this.catchUpTo ? "catching-up" : "live" });
  }

  private addBall(ball: Ball) {
    if (ball.seq <= this.lastSeq) return; // already have it
    if (ball.seq > this.lastSeq + 1) {
      this.closeSocket(); // one is missing: ask again from the last good ball
      this.connect();
      return;
    }
    this.lastSeq = ball.seq;
    this.snapshot = { ...this.snapshot, balls: [...this.snapshot.balls, ball].slice(-BALLS_KEPT) };
    if (ball.seq < this.catchUpTo) return; // draw once at the end, not for every missed ball
    if (this.recovering) {
      this.snapshot = { ...this.snapshot, recovered: this.recovering };
      this.recovering = null;
    }
    this.update({ status: "live" });
  }

  private lost() {
    this.closeSocket();
    this.update({ status: "offline" });
    // Wait 0.5 s, then 1, 2, 4... up to 10. The random part stops all fans from
    // coming back at the same moment after a server restart.
    const wait = Math.min(10_000, 500 * 2 ** this.failedTries) * (0.5 + Math.random() / 2);
    this.failedTries += 1;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(this.connect, wait);
  }

  private closeSocket() {
    const socket = this.socket;
    this.socket = null;
    clearTimeout(this.quietTimer);
    socket?.close();
  }

  private watchForSilence() {
    clearTimeout(this.quietTimer);
    this.quietTimer = setTimeout(() => this.lost(), QUIET_LIMIT_MS);
  }

  private update(change: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...change };
    for (const listener of this.listeners) listener();
  }
}
