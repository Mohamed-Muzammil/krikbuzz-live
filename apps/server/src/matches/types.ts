import type { Delivery } from "../engine/types.js";

/** One ball exactly as fans receive it, over REST and over the WebSocket. */
export interface BallEvent extends Omit<Delivery, "scoreAfter"> {
  type: "ball";
  matchId: string;
  seq: number; // 1, 2, 3... for the whole match. Never resets, even when the match loops.
  loop: number;
  battingTeam: string;
  scoreAfter: {
    runs: number;
    wickets: number;
    overs: string;
    runRate: number;
    target: number | null;
    result: string | null;
  };
  commentary: string; // one line about this ball
  emittedAt: string;
}
