import { useEffect, useRef, useState } from "react";
import type { Ball } from "./liveMatch";
import { deviceSpeaker, recordedSpeaker } from "./speakers";
import { VoiceCommentary } from "./voice";
import { VOICES, type VoiceId } from "./voice-files";

export type VoiceState = "off" | "on" | "problem";

const CHOICE = "krikbuzz-voice";

function savedChoice(): VoiceId {
  try {
    const saved = localStorage.getItem(CHOICE);
    return VOICES.find((voice) => voice.id === saved)?.id ?? VOICES[0].id;
  } catch {
    return VOICES[0].id; // storage is blocked
  }
}

/** Voice commentary. Off until the fan taps the button, on every visit. */
export function useVoice(latest: Ball | undefined, oversPerSide: number) {
  const [state, setState] = useState<VoiceState>("off");
  const [choice, setChoice] = useState(savedChoice);
  const current = useRef(choice); // read when a line starts
  const sounds = useRef<ReadonlySet<string>>(new Set());
  const [voice] = useState(
    () =>
      new VoiceCommentary(
        recordedSpeaker({ audio: new Audio(), voice: () => current.current, has: (name) => sounds.current.has(name), fallback: deviceSpeaker() }),
        oversPerSide,
        () => setState("problem"),
      ),
  );

  // The list of sounds we have. Without it the device's own voice is used.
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

  // A phone that locks itself stops the voice, so keep the screen awake while it is on.
  useEffect(() => {
    if (state !== "on" || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let ended = false;
    const keepAwake = async () => {
      if (document.visibilityState !== "visible") return;
      const newLock = await navigator.wakeLock.request("screen").catch(() => undefined); // for example on low battery
      if (ended) void newLock?.release();
      else lock = newLock;
    };
    void keepAwake();
    document.addEventListener("visibilitychange", keepAwake); // the browser drops it when we are hidden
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
    try {
      localStorage.setItem(CHOICE, id);
    } catch {
      // storage is blocked: the choice still counts until the page is closed
    }
    // Start again, so the fan hears the new voice at once. Phones also want a tap before a new voice may play.
    voice.stop();
    voice.start(latest);
    setState("on");
  }

  return { state, toggle, choice, choose };
}
