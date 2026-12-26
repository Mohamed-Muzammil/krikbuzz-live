import type { Speaker } from "./voice";
import { soundName, type VoiceId } from "./voice-files";

export function pickVoice<V extends { lang: string }>(voices: readonly V[]): V | undefined {
  const lang = (voice: V) => voice.lang.replace("_", "-").toLowerCase(); // Android writes en_IN
  return ["en-in", "en-gb", "en"].map((wanted) => voices.find((voice) => lang(voice).startsWith(wanted))).find(Boolean);
}

const SILENT_MS = 8_000; // some voices load over the network
const STUCK_MS = 20_000; // some browsers never report the end of a line

export function deviceSpeaker(): Speaker & { allow: () => void } {
  const synth = window.speechSynthesis as SpeechSynthesis | undefined;
  synth?.getVoices(); // some browsers only load voices when asked
  let current: SpeechSynthesisUtterance | null = null; // keep a reference, or Chrome may drop it halfway
  let timer: ReturnType<typeof setTimeout> | undefined;

  function stop() {
    current = null;
    clearTimeout(timer);
    synth?.cancel();
  }

  return {
    stop,
    /** Must be called from a tap, or iPhones won't speak later. */
    allow: () => synth?.speak(new SpeechSynthesisUtterance("")),
    speak(text, done) {
      if (!synth) return void setTimeout(() => done(false));
      if (current || synth.speaking) stop();
      const line = new SpeechSynthesisUtterance(text);
      const voice = pickVoice(synth.getVoices());
      if (voice) line.voice = voice;
      line.lang = voice?.lang ?? "en-IN";
      line.rate = 1.15;
      current = line;
      const finish = (heard: boolean) => {
        if (current !== line) return;
        stop();
        done(heard);
      };
      line.onstart = () => {
        if (current !== line) return;
        clearTimeout(timer);
        timer = setTimeout(() => finish(true), STUCK_MS);
      };
      line.onend = () => finish(true);
      line.onerror = () => finish(false);
      timer = setTimeout(() => finish(false), SILENT_MS);
      synth.speak(line);
    },
  };
}

export const PLAY_SPEED = 1.2; // most lines take 3 s to say, and a ball comes every 2.8 s
const LATE_MS = 3_000;

export function recordedSpeaker(options: {
  audio: HTMLAudioElement; // reused, because iPhones only allow the element a tap has started
  voice: () => VoiceId;
  has: (name: string) => boolean;
  fallback: Speaker;
}): Speaker {
  const { audio, voice, has, fallback } = options;
  let turn = 0; // ignores late events from an older line
  let timer: ReturnType<typeof setTimeout> | undefined;

  function stop() {
    turn += 1;
    clearTimeout(timer);
    audio.pause();
    fallback.stop();
  }

  return {
    stop,
    speak(text, done) {
      stop();
      const mine = turn;
      const once = (next: () => void) => () => {
        if (turn !== mine) return;
        turn += 1;
        clearTimeout(timer);
        next();
      };
      const name = soundName(text);
      const readInstead = once(() => fallback.speak(text, done));
      if (voice() === "browser" || !has(name)) return readInstead();

      const skip = once(() => {
        audio.pause();
        done(true);
      });
      audio.onended = once(() => done(true));
      audio.onerror = readInstead;
      audio.onplaying = () => {
        if (turn !== mine) return;
        clearTimeout(timer);
        timer = setTimeout(skip, STUCK_MS);
      };
      timer = setTimeout(skip, LATE_MS);
      audio.defaultPlaybackRate = PLAY_SPEED; // setting src resets the speed to this
      audio.src = `/voice/${voice()}/${name}.mp3`;
      audio.play().catch(readInstead);
    },
  };
}
