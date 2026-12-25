import { describe, expect, it } from "vitest";
import type { Prediction } from "../../../server/src/predictions/types";
import { newAward, ordinal } from "./awards";

const guess = (over: number, points: number | null, runs: number | null = null): Prediction => ({
  loop: 1, innings: 1, over, bucket: "6-10", points, runs, status: points === null ? "locked" : "settled",
});

describe("points pop-up", () => {
  it("celebrates a right guess, and says how close the others were", () => {
    expect(newAward([guess(8, null)], [guess(8, 10, 7)])).toEqual({ points: 10, text: "Spot on! Over 8 went for 7." });
    expect(newAward([guess(8, null)], [guess(8, 3, 11)])).toEqual({ points: 3, text: "So close! Over 8 went for 11." });
    expect(newAward([guess(8, null)], [guess(8, 0, 14)])!.text).toContain("No points this time");
  });

  it("stays quiet when nothing new was scored", () => {
    expect(newAward([guess(8, 10, 7)], [guess(8, 10, 7), guess(9, null)])).toBeNull();
    expect(newAward([], [guess(8, 10, 7)])).toBeNull(); // scored before we opened the page
  });

  it("adds up several overs into one pop-up", () => {
    expect(newAward([guess(8, null), guess(9, null)], [guess(8, 10, 7), guess(9, 3, 5)])).toEqual({ points: 13, text: "2 of your overs were scored." });
  });

  it("writes ranks properly", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 112].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "112th"]);
  });
});
