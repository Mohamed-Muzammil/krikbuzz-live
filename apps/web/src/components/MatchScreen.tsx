import { useState } from "react";
import { api, type MatchSummary } from "../lib/api";
import type { Auth } from "../lib/useAuth";
import { describe, toOvers } from "../live/describe";
import type { Ball } from "../live/liveMatch";
import { useLiveMatch } from "../live/useLiveMatch";
import { usePredictions } from "../live/usePredictions";
import { ConnectionBar } from "./ConnectionBar";
import { Feed } from "./Feed";
import { PredictPanel } from "./PredictPanel";
import { Scoreboard } from "./Scoreboard";
import { Tabs } from "./Tabs";

/** Screen readers hear only the big moments, not every ball. */
function announcement(ball: Ball | undefined): string {
  if (!ball) return "";
  const { runs, wickets, overs, result } = ball.scoreAfter;
  if (result) return `${result}.`;
  const score = `${ball.battingTeam} ${runs} for ${wickets} after ${overs} overs.`;
  if (ball.wicket) return `${describe(ball)}. ${score}`;
  return ball.legal && overs.endsWith(".0") ? `End of over ${ball.over}. ${score}` : "";
}

export function MatchScreen({ match, auth, onLogIn }: { match: MatchSummary; auth: Auth; onLogIn: () => void }) {
  const { live, status, balls, recovered, leaderboard } = useLiveMatch(match);
  const latest = balls.at(-1);
  const predictions = usePredictions(match, auth.token, latest, leaderboard);
  const overs = toOvers(balls);

  return (
    <div className="match">
      <p className="sr-only" aria-live="polite">
        {announcement(latest)}
      </p>
      <div className="board-column">
        <Scoreboard match={match} ball={latest} over={overs[0]} />
        <ConnectionBar status={status} recovered={recovered} onDrop={() => live.goOffline(10_000)} />
        {auth.user?.role === "admin" && <AdminTools matchId={match.id} token={auth.token} />}
      </div>
      <Tabs
        label="Match"
        tabs={[
          { id: "balls", label: "Ball by ball", content: <Feed overs={overs} recovered={recovered} /> },
          {
            id: "predict",
            label: "Predict",
            content: <PredictPanel user={auth.user} predictions={predictions} battingNow={latest?.innings} onLogIn={onLogIn} />,
          },
        ]}
      />
    </div>
  );
}

function AdminTools({ matchId, token }: { matchId: string; token: string | null }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function bowl() {
    setBusy(true);
    try {
      await api(`/matches/${matchId}/simulate`, { body: { balls: 1 }, token });
      setMessage("Bowled one extra ball.");
    } catch (error) {
      setMessage((error as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="admin">
      <button type="button" className="button" onClick={bowl} disabled={busy}>
        Bowl a ball now
      </button>
      <span role="status">{message}</span>
    </div>
  );
}
