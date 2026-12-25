import type { Snapshot, Status } from "../live/liveMatch";

const TEXT: Record<Status, string> = {
  connecting: "Connecting…",
  "catching-up": "Catching up…",
  live: "Live",
  offline: "Offline. Trying to reconnect…",
};

interface Props {
  status: Status;
  recovered: Snapshot["recovered"];
  onDrop: () => void;
}

export function ConnectionBar({ status, recovered, onDrop }: Props) {
  const count = recovered ? recovered.to - recovered.from + 1 : 0;
  return (
    <section className="connection" aria-label="Connection">
      <p className={`status ${status}`} role="status">
        {TEXT[status]}
        {status === "live" && count > 0 && (
          <strong>
            {" "}
            Recovered {count} missed ball{count === 1 ? "" : "s"}, in order.
          </strong>
        )}
      </p>
      <button type="button" className="button" onClick={onDrop} disabled={status !== "live"}>
        Lose my network for 10 s
      </button>
    </section>
  );
}
