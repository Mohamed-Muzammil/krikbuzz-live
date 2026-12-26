import type { Bucket } from "./scoring.js";

/** open: can be predicted. locked: being bowled. settled: scored. void: never bowled. */
export type OverStatus = "open" | "locked" | "settled" | "void";

export interface Prediction {
  loop: number;
  innings: number;
  over: number;
  bucket: Bucket;
  points: number | null;
  status: OverStatus;
  runs: number | null;
}

export interface LeaderboardRow {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exact: number; // guesses in the right bucket
  overs: number;
}
