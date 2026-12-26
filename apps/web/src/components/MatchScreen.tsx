import { useEffect, useState } from "react";
import { api, type MatchSummary } from "../lib/api";
import type { Auth } from "../lib/useAuth";
import { describe, toOvers } from "../live/describe";
import type { Ball } from "../live/liveMatch";
import type { LeaderboardRow } from "../live/usePredictions";
import { useChat } from "../live/useChat";
import { useLiveMatch } from "../live/useLiveMatch";
import { useVoice } from "../live/useVoice";
import { usePredictions } from "../live/usePredictions";
import { AskPanel } from "./AskPanel";
import { AwardPopup } from "./AwardPopup";
import { ChatPanel } from "./ChatPanel";
import { ConnectionBar } from "./ConnectionBar";
import { Feed } from "./Feed";
import { label, PredictPanel, whichInnings } from "./PredictPanel";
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

interface Props {
  match: MatchSummary;
  auth: Auth;
  onLogIn: () => void;
  onStanding: (row: LeaderboardRow | undefined) => void; // our own row on the leaderboard
}

export function MatchScreen({ match, auth, onLogIn, onStanding }: Props) {
  const [tab, setTab] = useState("balls");
  const { live, status, balls, recovered, leaderboard, chat: liveChat } = useLiveMatch(match);
  const latest = balls.at(-1);
  const predictions = usePredictions(match, auth.token, latest, leaderboard);
  const chat = useChat(match, auth.token, status, liveChat, tab === "chat");
  const voice = useVoice(latest, match.overs);
  const overs = toOvers(balls);
  const { next, guess } = predictions;

  const standing = predictions.board?.find((row) => row.userId === auth.user?.id);
  useEffect(() => onStanding(standing), [standing, onStanding]);

  function goToPredict() {
    setTab("predict");
    document.getElementById("tab-predict")?.focus();
  }

  return (
    <div className="match">
      <p className="sr-only" aria-live="polite">
        {announcement(latest)}
      </p>
      <div className="board-column">
        <Scoreboard match={match} ball={latest} over={overs[0]} />
        <ConnectionBar status={status} recovered={recovered} onDrop={() => live.goOffline(10_000)} voice={voice} />
        {auth.user?.role === "admin" && <AdminTools matchId={match.id} token={auth.token} />}
      </div>
      <Tabs
        label="Match"
        open={tab}
        onOpen={setTab}
        tabs={[
          {
            id: "balls",
            label: "Ball by ball",
            content: (
              <>
                {next && (
                  <div className="reminder">
                    {guess ? (
                      <p>
                        Over {next.over}: you guessed {label(guess.bucket)}
                      </p>
                    ) : (
                      <button type="button" onClick={goToPredict}>
                        <span>
                          Over {next.over}
                          {whichInnings(next, latest?.innings)} is open
                        </span>
                        <b>Guess the runs</b>
                      </button>
                    )}
                  </div>
                )}
                <Feed overs={overs} recovered={recovered} />
              </>
            ),
          },
          {
            id: "predict",
            label: "Predict",
            content: <PredictPanel user={auth.user} predictions={predictions} battingNow={latest?.innings} onLogIn={onLogIn} />,
          },
          {
            id: "chat",
            label: chat.unread > 0 ? `Chat (${chat.unread})` : "Chat",
            content: <ChatPanel user={auth.user} chat={chat} isOpen={tab === "chat"} onLogIn={onLogIn} />,
          },
          {
            id: "ask",
            label: "Ask AI",
            content: <AskPanel match={match} user={auth.user} token={auth.token} onLogIn={onLogIn} quiet={voice.pause} />,
          },
        ]}
      />
      <AwardPopup award={predictions.award} onDone={predictions.clearAward} />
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
