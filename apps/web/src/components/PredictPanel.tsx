import type { User } from "../lib/api";
import { order } from "../live/awards";
import type { Bucket, Prediction, usePredictions } from "../live/usePredictions";

const CHOICES: { bucket: Bucket; label: string }[] = [
  { bucket: "0-5", label: "0 to 5" },
  { bucket: "6-10", label: "6 to 10" },
  { bucket: "11+", label: "11 or more" },
];
export const label = (bucket: Bucket) => CHOICES.find((c) => c.bucket === bucket)!.label;

function outcome(p: Prediction, next: Props["predictions"]["next"]): string {
  if (p.status === "void") return "Not bowled";
  if (p.points === null) return next && order(p) < order(next) ? "Being bowled" : "Waiting to start";
  return `${p.runs === null ? "" : `Went for ${p.runs}, `}${p.points} points`;
}

/** "", or which innings the over belongs to when it isn't the current one. */
export function whichInnings(next: Props["predictions"]["next"], battingNow: number | undefined): string {
  if (!next || next.innings === battingNow) return "";
  return next.innings === 1 ? " of the next match" : " of the second innings";
}

interface Props {
  user: User | null;
  predictions: ReturnType<typeof usePredictions>;
  battingNow: number | undefined;
  onLogIn: () => void;
}

export function PredictPanel({ user, predictions, battingNow, onLogIn }: Props) {
  const { next, guess, mine, board, error, saving, predict } = predictions;
  const place = whichInnings(next, battingNow);

  return (
    <div className="predict">
      <section aria-labelledby="predict-title">
        <h2 id="predict-title">{next ? `Runs in over ${next.over}${place}?` : "Waiting for the match…"}</h2>
        <p className="hint">Closes when the over's first ball is bowled. One guess per over, and you can't change it.</p>
        <div className="choices">
          {CHOICES.map(({ bucket, label }) => (
            <button
              key={bucket}
              type="button"
              className={guess?.bucket === bucket || saving === bucket ? "choice picked" : "choice"}
              aria-pressed={guess?.bucket === bucket}
              disabled={!next || (user !== null && (guess !== undefined || saving !== null))}
              onClick={() => (user ? predict(bucket) : onLogIn())}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="predict-status" role="status">
          {error || (guess ? `Saved: ${label(guess.bucket)} runs. Good luck!` : user ? "Right group: 10 points. The group next to it: 3." : "Log in to play. Right group: 10 points.")}
        </p>
      </section>

      {mine.length > 0 && (
        <section aria-labelledby="mine-title">
          <h3 id="mine-title">Your guesses</h3>
          <ul className="rows">
            {mine.slice(0, 5).map((p) => (
              <li key={`${p.loop}-${p.innings}-${p.over}`}>
                <span>
                  <b>Over {p.over}</b> {label(p.bucket)}
                </span>
                <span className={p.points === 10 ? "won" : undefined}>{outcome(p, next)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="board-title">
        <h3 id="board-title">Leaderboard</h3>
        {board === null ? (
          <p className="hint">Loading…</p>
        ) : board.length === 0 ? (
          <p className="hint">No points yet. The first right guess goes to the top.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Fan</th>
                <th scope="col">Exact</th>
                <th scope="col">Points</th>
              </tr>
            </thead>
            <tbody>
              {board.map((row) => (
                <tr key={row.userId} className={row.userId === user?.id ? "me" : undefined}>
                  <td>{row.rank}</td>
                  <td>
                    {row.name}
                    {row.userId === user?.id && " (you)"}
                  </td>
                  <td>{row.exact}</td>
                  <td>{row.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
