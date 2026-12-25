import { useEffect, useState, useSyncExternalStore } from "react";
import type { MatchSummary } from "../lib/api";
import { LiveMatch } from "./liveMatch";

const BALLS_AT_START = 60;

export function useLiveMatch(match: MatchSummary) {
  const [live] = useState(() => {
    const scheme = location.protocol === "https:" ? "wss" : "ws";
    return new LiveMatch({
      since: Math.max(0, match.lastSeq - BALLS_AT_START),
      url: (since) => `${scheme}://${location.host}/ws?matchId=${encodeURIComponent(match.id)}&since=${since}`,
    });
  });

  useEffect(() => {
    // Don't wait for the timer when the phone gets signal back or the tab is opened again.
    const wake = () => {
      if (document.visibilityState === "visible") live.connect();
    };
    live.connect();
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
      live.stop();
    };
  }, [live]);

  return { live, ...useSyncExternalStore(live.subscribe, live.getSnapshot) };
}
