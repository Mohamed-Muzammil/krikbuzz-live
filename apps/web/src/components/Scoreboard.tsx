import type { MatchSummary } from "../lib/api";
import { mark, type Over, type Tone, tone } from "../live/describe";
import type { Ball } from "../live/liveMatch";

/** One number, shown on hanging tiles like an old scoreboard. A tile drops in when its digit changes. */
function Tiles({ value }: { value: string }) {
  return (
    <span className="tiles" aria-hidden="true">
      {[...value].map((digit, i) => (
        <span className="tile" key={value.length - i}>
          <span key={digit}>{digit}</span>
        </span>
      ))}
    </span>
  );
}

const MOMENTS: Partial<Record<Tone, string>> = { wicket: "Out!", four: "Four", six: "Six" };

function ballsBowled(overs: string): number {
  const [full, extra] = overs.split(".").map(Number);
  return full! * 6 + extra!;
}

function chase(ball: Ball, overs: number): string | null {
  const { target, runs, result } = ball.scoreAfter;
  if (result) return result;
  if (target === null) return null;
  const runsLeft = target - runs;
  const ballsLeft = overs * 6 - ballsBowled(ball.scoreAfter.overs);
  return `Need ${runsLeft} run${runsLeft === 1 ? "" : "s"} from ${ballsLeft} ball${ballsLeft === 1 ? "" : "s"}`;
}

export function Scoreboard({ match, ball, over }: { match: MatchSummary; ball: Ball | undefined; over: Over | undefined }) {
  if (!ball) {
    return (
      <section className="board" aria-label="Score">
        <p className="fixture">{match.teams.join(" v ")}</p>
        <p className="waiting">Getting the score…</p>
      </section>
    );
  }

  const score = ball.scoreAfter;
  const note = chase(ball, match.overs);
  const kind = tone(ball);
  return (
    <section className="board" aria-label="Score">
      <p className="fixture">{match.teams.join(" v ")}</p>
      <h2>{ball.battingTeam}</h2>
      {/* Covers only the team names for a second, never the score. */}
      {MOMENTS[kind] && (
        <p key={ball.seq} className={`moment ${kind}`} aria-hidden="true">
          {MOMENTS[kind]}
        </p>
      )}
      <p className="total">
        <span className="sr-only">
          {score.runs} for {score.wickets}
        </span>
        <Tiles value={String(score.runs)} />
        <span className="for" aria-hidden="true">
          for
        </span>
        <Tiles value={String(score.wickets)} />
      </p>
      <dl className="figures">
        <div>
          <dt>Overs</dt>
          <dd>
            {score.overs}
            <small> of {match.overs}</small>
          </dd>
        </div>
        <div>
          <dt>Run rate</dt>
          <dd>{score.runRate.toFixed(2)}</dd>
        </div>
        <div>
          <dt>Target</dt>
          <dd>{score.target ?? "–"}</dd>
        </div>
      </dl>
      {note && <p className="chase">{note}</p>}

      <div className="this-over">
        <p>
          <span>{ball.bowler}</span> bowling to <span>{ball.batter}</span>
        </p>
        <ol aria-label="Balls in this over">
          {over?.balls.map((b) => (
            <li key={b.seq} className={`mark ${tone(b)}`}>
              {mark(b)}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
