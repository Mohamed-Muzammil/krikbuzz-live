import { Fragment } from "react";
import { ballRuns, describe, mark, type Over, tone } from "../live/describe";
import type { Snapshot } from "../live/liveMatch";

const OVERS_SHOWN = 8;

export function Feed({ overs, recovered }: { overs: Over[]; recovered: Snapshot["recovered"] }) {
  return (
    <section className="feed" aria-label="Ball by ball">
      {overs.length === 0 && <p className="empty">The first ball is on its way.</p>}
      {overs.slice(0, OVERS_SHOWN).map((over, i) => {
        const last = over.balls.at(-1)!;
        const newer = overs[i - 1];
        const inningsEnded = newer && newer.innings !== over.innings;
        const complete = over.balls[0]!.delivery === 1;
        const runs = over.balls.reduce((sum, ball) => sum + ballRuns(ball), 0);
        return (
          <Fragment key={over.key}>
            {inningsEnded && (
              <p className="innings-end">
                {last.scoreAfter.result ?? `Innings over: ${last.battingTeam} ${last.scoreAfter.runs} for ${last.scoreAfter.wickets}`}
              </p>
            )}
            <h3>
              Over {over.number}
              <span>
                {over.bowler}
                {complete && `, ${runs} run${runs === 1 ? "" : "s"}`}
              </span>
            </h3>
            <ol>
              {over.balls.toReversed().map((ball) => (
                <li key={ball.seq} className={recovered && ball.seq >= recovered.from && ball.seq <= recovered.to ? "recovered" : undefined}>
                  <span className={`mark ${tone(ball)}`} aria-hidden="true">
                    {mark(ball)}
                  </span>
                  <span className="what">
                    <b>{describe(ball)}</b>
                    <span>
                      {ball.bowler} to {ball.batter}
                    </span>
                    {ball.commentary && <span className="line">{ball.commentary}</span>}
                  </span>
                  <span className="after">
                    {ball.scoreAfter.runs}/{ball.scoreAfter.wickets}
                    <small>{ball.scoreAfter.overs}</small>
                  </span>
                </li>
              ))}
            </ol>
          </Fragment>
        );
      })}
    </section>
  );
}
