import { useEffect } from "react";
import type { Award } from "../live/awards";

const SHOWN_FOR_MS = 4_500;

export function AwardPopup({ award, onDone }: { award: Award | null; onDone: () => void }) {
  useEffect(() => {
    if (!award) return;
    const timer = setTimeout(onDone, SHOWN_FOR_MS);
    return () => clearTimeout(timer);
  }, [award, onDone]);

  const size = !award || award.points === 0 ? "none" : award.points >= 10 ? "full" : "some";
  return (
    <div className="award-area" role="status">
      {award && (
        <div className={`award ${size}`}>
          {award.points > 0 && (
            <span className="award-points">
              +{award.points}
              <span className="sr-only"> points.</span>
            </span>
          )}
          <span>{award.text}</span>
        </div>
      )}
    </div>
  );
}
