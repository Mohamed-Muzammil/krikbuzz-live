import { useCallback, useEffect, useRef, useState } from "react";
import { endsOver, nextOver, type OverId } from "../../../server/src/matches/over";
import type { Bucket } from "../../../server/src/predictions/scoring";
import type { LeaderboardRow, Prediction } from "../../../server/src/predictions/types";
import { api, type MatchSummary } from "../lib/api";
import { type Award, newAward, order } from "./awards";
import type { Ball } from "./liveMatch";

export type { Bucket, LeaderboardRow, Prediction };

/** Has this over finished, as far as we know? Then the server has the points ready. */
function isOver(guess: OverId, latest: Ball, overs: number): boolean {
  const difference = order(guess) - order(latest);
  return difference < 0 || (difference === 0 && endsOver(latest, overs));
}

export function usePredictions(match: MatchSummary, token: string | null, latest: Ball | undefined, liveBoard: LeaderboardRow[] | null) {
  const [mine, setMine] = useState<Prediction[]>([]);
  const [firstBoard, setFirstBoard] = useState<LeaderboardRow[] | null>(null);
  const [problem, setProblem] = useState<{ over: number; text: string } | null>(null);
  const [saving, setSaving] = useState<Bucket | null>(null);
  const [award, setAward] = useState<Award | null>(null);
  const clearAward = useCallback(() => setAward(null), []);
  const known = useRef<Prediction[] | null>(null); // our guesses as we last saw them
  const currentToken = useRef(token);
  currentToken.current = token;
  const path = `/matches/${encodeURIComponent(match.id)}`;

  const refresh = useCallback(async () => {
    if (!token) {
      known.current = null;
      setAward(null);
      return setMine([]);
    }
    const { predictions } = await api<{ predictions: Prediction[] }>(`${path}/predictions`, { token });
    if (currentToken.current !== token) return; // logged out while we were waiting
    const news = known.current && newAward(known.current, predictions);
    if (news) setAward(news);
    known.current = predictions;
    setMine(predictions);
  }, [path, token]);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  useEffect(() => {
    api<{ leaderboard: LeaderboardRow[] }>(`${path}/leaderboard`)
      .then((result) => setFirstBoard(result.leaderboard))
      .catch(() => {});
  }, [path]);

  // One of our overs just finished: get the points. The random wait spreads out the fans.
  const waiting = latest !== undefined && mine.some((p) => (p.status === "open" || p.status === "locked") && isOver(p, latest, match.overs));
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => refresh().catch(() => {}), Math.random() * 1_000);
    return () => clearTimeout(timer);
  }, [waiting, refresh]);

  const next = latest && nextOver(latest, match.overs);
  const guess = next && mine.find((p) => order(p) === order(next));

  const error = next && problem?.over === order(next) ? problem.text : ""; // only about the over on screen

  async function predict(bucket: Bucket) {
    if (!next) return;
    setSaving(bucket);
    setProblem(null);
    try {
      await api(`${path}/predictions`, { body: { innings: next.innings, over: next.over, bucket }, token });
    } catch (error) {
      setProblem({ over: order(next), text: (error as Error).message });
    }
    await refresh().catch(() => {});
    setSaving(null);
  }

  return { next, guess, mine, board: liveBoard ?? firstBoard, error, saving, predict, award, clearAward };
}
