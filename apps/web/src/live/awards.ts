// Works out what to tell a fan when their guesses get scored. Pure, so it's easy to test.
import type { OverId } from "../../../server/src/matches/over";
import type { Prediction } from "../../../server/src/predictions/types";

export interface Award {
  points: number;
  text: string;
}

/** One number per over, so overs can be compared: bigger means later. */
export const order = (o: OverId) => o.loop * 10_000 + o.innings * 100 + o.over;

/** Compare our guesses before and after asking the server. Null if nothing new was scored. */
export function newAward(before: Prediction[], after: Prediction[]): Award | null {
  const scored = after.filter((p) => p.points !== null && before.some((b) => order(b) === order(p) && b.points === null));
  if (scored.length === 0) return null;
  const points = scored.reduce((sum, p) => sum + p.points!, 0);
  if (scored.length > 1) return { points, text: `${scored.length} of your overs were scored.` };

  const { over, runs } = scored[0]!;
  const what = runs === null ? `Over ${over} is done.` : `Over ${over} went for ${runs}.`;
  if (points === 10) return { points, text: `Spot on! ${what}` };
  if (points > 0) return { points, text: `So close! ${what}` };
  return { points, text: `${what} No points this time.` };
}

/** 1st, 2nd, 3rd, 4th, 11th, 21st... */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
}
