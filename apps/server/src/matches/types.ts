import type { Delivery } from "../engine/types.js";

export interface BallEvent extends Omit<Delivery, "scoreAfter"> {
  type: "ball";
  matchId: string;
  seq: number; // never resets, even when the match loops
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
  commentary: string;
  emittedAt: string;
}
