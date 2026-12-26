// The two ways to be heard: a sound file we made earlier, or the device's own voice.
import type { Speaker } from "./voice";
import { soundName, type VoiceId } from "./voice-files";

/** An Indian English voice if there is one, then British, then any English. */
export function pickVoice<V extends { lang: string }>(voices: readonly V[]): V | undefined {
  const lang = (voice: V) => voice.lang.replace("_", "-").toLowerCase(); // Android writes en_IN
  return ["en-in", "en-gb", "en"].map((wanted) => voices.find((voice) => lang(voice).startsWith(wanted))).find(Boolean);
}

const SILENT_MS = 8_000; // some voices load over the internet, so the first line can take a few seconds
const STUCK_MS = 20_000; // some browsers forget to say that a line has ended

/** The device reads the text itself. */
export function deviceSpeaker(): Speaker & { allow: () => void } {
  const synth = window.speechSynthesis as SpeechSynthesis | undefined;
  synth?.getVoices(); // some browsers only start loading voices when asked
  let current: SpeechSynthesisUtterance | null = null; // kept, or Chrome may drop it halfway
  let timer: ReturnType<typeof setTimeout> | undefined;

  function stop() {
    current = null;
    clearTimeout(timer);
    synth?.cancel();
  }

  return {
    stop,
    /** Call from a tap. iPhones only speak later if a tap has started something first. */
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
        if (current !== line) return; // an old line, already replaced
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
const LATE_MS = 3_000; // on a slow connection, skip this line instead of falling behind

/** Plays the sound file for exactly this text. If there isn't one, or the fan chose the browser voice, the device reads it. */
export function recordedSpeaker(options: {
  audio: HTMLAudioElement; // always the same one: iPhones only allow the one that a tap has started
  voice: () => VoiceId;
  has: (name: string) => boolean;
  fallback: Speaker;
}): Speaker {
  const { audio, voice, has, fallback } = options;
  let turn = 0; // goes up with every line, so late news about an old one is ignored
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
        done(true); // a slow moment, not a broken voice
      });
      audio.onended = once(() => done(true));
      audio.onerror = readInstead;
      audio.onplaying = () => {
        if (turn !== mine) return;
        clearTimeout(timer);
        timer = setTimeout(skip, STUCK_MS);
      };
      timer = setTimeout(skip, LATE_MS);
      audio.defaultPlaybackRate = PLAY_SPEED; // a new src goes back to this speed
      audio.src = `/voice/${voice()}/${name}.mp3`;
      audio.play().catch(readInstead);
    },
  };
}
