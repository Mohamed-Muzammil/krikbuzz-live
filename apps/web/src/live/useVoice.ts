import { useEffect, useRef, useState } from "react";
import { readSaved, save } from "../lib/storage";
import type { Ball } from "./liveMatch";
import { deviceSpeaker, recordedSpeaker } from "./speakers";
import { VoiceCommentary } from "./voice";
import { VOICES, type VoiceId } from "./voice-files";

export type VoiceState = "off" | "on" | "problem";

const CHOICE = "krikbuzz-voice";

function savedChoice(): VoiceId {
  const saved = readSaved(CHOICE);
  return VOICES.find((voice) => voice.id === saved)?.id ?? VOICES[0].id;
}

export function useVoice(latest: Ball | undefined, oversPerSide: number) {
  const [state, setState] = useState<VoiceState>("off");
  const [choice, setChoice] = useState(savedChoice);
  const current = useRef(choice);
  const sounds = useRef<ReadonlySet<string>>(new Set());
  const [voice] = useState(
    () =>
      new VoiceCommentary(
        recordedSpeaker({ audio: new Audio(), voice: () => current.current, has: (name) => sounds.current.has(name), fallback: deviceSpeaker() }),
        oversPerSide,
        () => setState("problem"),
      ),
  );

  useEffect(() => {
    fetch("/voice/list.json")
      .then((response) => (response.ok ? response.json() : []))
      .then((names: string[]) => void (sounds.current = new Set(names)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (latest) voice.ball(latest);
  }, [voice, latest]);

  useEffect(() => () => voice.stop(), [voice]);

  // A locked phone stops the voice, so keep the screen awake.
  useEffect(() => {
    if (state !== "on" || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let ended = false;
    const keepAwake = async () => {
      if (document.visibilityState !== "visible") return;
      const newLock = await navigator.wakeLock.request("screen").catch(() => undefined);
      if (ended) void newLock?.release();
      else lock = newLock;
    };
    void keepAwake();
    document.addEventListener("visibilitychange", keepAwake); // the lock is dropped when the page is hidden
    return () => {
      ended = true;
      document.removeEventListener("visibilitychange", keepAwake);
      void lock?.release();
    };
  }, [state]);

  function toggle() {
    if (state === "on") {
      voice.stop();
      setState("off");
    } else {
      setState("on");
      voice.start(latest);
    }
  }

  function choose(id: VoiceId) {
    current.current = id;
    setChoice(id);
    save(CHOICE, id);
    // Restart from this tap, because phones want one before a new voice may play.
    voice.stop();
    voice.start(latest);
    setState("on");
  }

  const [pause] = useState(() => (on: boolean) => voice.pause(on));

  return { state, toggle, choice, choose, pause };
}
