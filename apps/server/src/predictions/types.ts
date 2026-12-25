import type { Bucket } from "./scoring.js";

/** open: can be predicted. locked: being bowled. settled: scored. void: never bowled. */
export type OverStatus = "open" | "locked" | "settled" | "void";

export interface Prediction {
  loop: number;
  innings: number;
  over: number;
  bucket: Bucket;
  points: number | null; // null until the over is scored
  status: OverStatus;
  runs: number | null; // what the over really went for
}

export interface LeaderboardRow {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exact: number; // how many times the bucket was exactly right
  overs: number; // how many overs they predicted that were bowled
}
