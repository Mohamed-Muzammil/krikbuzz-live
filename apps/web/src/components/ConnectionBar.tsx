import type { Snapshot, Status } from "../live/liveMatch";
import type { useVoice } from "../live/useVoice";
import { VOICES, type VoiceId } from "../live/voice-files";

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
  voice: ReturnType<typeof useVoice>;
}

export function ConnectionBar({ status, recovered, onDrop, voice }: Props) {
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
      <button type="button" className={`button ${voice.state === "on" ? "primary" : ""}`} onClick={voice.toggle}>
        {voice.state === "on" ? "Stop voice" : "Hear commentary"}
      </button>
      {voice.state !== "off" && (
        <select className="voice-choice" aria-label="Commentary voice" value={voice.choice} onChange={(event) => voice.choose(event.target.value as VoiceId)}>
          {VOICES.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      )}
      <button type="button" className="button" onClick={onDrop} disabled={status !== "live"}>
        Lose network for 10 s
      </button>
      {voice.state === "problem" && (
        <p className="voice-problem" role="alert">
          The voice can't play right now. Check your sound and connection, or pick another voice.
        </p>
      )}
    </section>
  );
}
