import { useEffect, useState } from "react";
import type { Ball } from "./liveMatch";
import { browserSpeaker, VoiceCommentary } from "./voice";

export type VoiceState = "unavailable" | "off" | "on" | "problem";

/** Voice commentary. Off until the fan taps the button, on every visit. */
export function useVoice(latest: Ball | undefined, oversPerSide: number) {
  const [state, setState] = useState<VoiceState>("speechSynthesis" in window ? "off" : "unavailable");
  const [voice] = useState(() => {
    if (!("speechSynthesis" in window)) return null;
    window.speechSynthesis.getVoices(); // some browsers only start loading voices when asked
    const commentary: VoiceCommentary = new VoiceCommentary(
      browserSpeaker(() => {
        commentary.stop();
        setState("problem");
      }),
      oversPerSide,
    );
    return commentary;
  });

  useEffect(() => {
    if (latest) voice?.ball(latest);
  }, [voice, latest]);

  useEffect(() => () => voice?.stop(), [voice]);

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
    if (!voice) return;
    if (state === "on") {
      voice.stop();
      setState("off");
    } else {
      setState("on");
      voice.start(latest);
    }
  }

  return { state, toggle };
}
