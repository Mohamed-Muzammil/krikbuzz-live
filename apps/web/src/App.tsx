import { useCallback, useEffect, useState } from "react";
import { AuthDialog } from "./components/AuthDialog";
import { MatchScreen } from "./components/MatchScreen";
import { api, type MatchSummary } from "./lib/api";
import { useAuth } from "./lib/useAuth";
import { ordinal } from "./live/awards";
import type { LeaderboardRow } from "./live/usePredictions";

export function App() {
  const auth = useAuth();
  const [match, setMatch] = useState<MatchSummary | null | undefined>(undefined); // undefined: still loading
  const [error, setError] = useState("");
  const [showAuth, setShowAuth] = useState(false);
  const [standing, setStanding] = useState<LeaderboardRow | undefined>(undefined);

  const load = useCallback(() => {
    setError("");
    setMatch(undefined);
    api<MatchSummary[]>("/matches")
      .then((matches) => setMatch(matches[0] ?? null))
      .catch((problem: Error) => setError(problem.message));
  }, []);
  useEffect(load, [load]);

  // After logging in, the button that opened the dialog is gone. Move keyboard users to the open tab.
  // Not to "Log out": a second press of Enter would log them out again.
  useEffect(() => {
    if (!showAuth) return;
    return () => {
      if (document.activeElement === document.body) document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
    };
  }, [showAuth]);

  return (
    <>
      <header className="topbar">
        <h1>
          Krikbuzz <span>Live</span>
        </h1>
        {auth.user ? (
          <div className="account">
            <span className="account-name">
              {auth.user.name}
              {auth.user.role === "admin" && <em> (admin)</em>}
              {standing && (
                <small>
                  {standing.points} points, {ordinal(standing.rank)}
                </small>
              )}
            </span>
            <button type="button" className="button quiet" onClick={auth.logOut}>
              Log out
            </button>
          </div>
        ) : (
          <button type="button" className="button quiet" onClick={() => setShowAuth(true)}>
            Log in
          </button>
        )}
      </header>

      <main>
        {error ? (
          <div className="notice" role="alert">
            <p>{error}</p>
            <button type="button" className="button" onClick={load}>
              Try again
            </button>
          </div>
        ) : match === undefined ? (
          <div className="notice" role="status">
            <p>Loading the match…</p>
          </div>
        ) : match === null ? (
          <div className="notice">
            <p>No match is on yet. The next one starts in a moment.</p>
            <button type="button" className="button" onClick={load}>
              Check again
            </button>
          </div>
        ) : (
          <MatchScreen match={match} auth={auth} onLogIn={() => setShowAuth(true)} onStanding={setStanding} />
        )}
      </main>

      {showAuth && <AuthDialog auth={auth} onClose={() => setShowAuth(false)} />}
    </>
  );
}
