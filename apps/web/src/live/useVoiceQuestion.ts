import { useEffect, useRef, useState } from "react";
import { findRecognition, type Listening, listen } from "./listen";
import { deviceSpeaker } from "./speakers";

export type VoiceQuestionState = "ready" | "listening" | "thinking" | "answering";

interface Options {
  ask: (question: string) => Promise<string>;
  onHearing: (text: string) => void;
  quiet: (on: boolean) => void;
}

export function useVoiceQuestion({ ask, onHearing, quiet }: Options) {
  const [Recognition] = useState(() => findRecognition());
  const [speaker] = useState(deviceSpeaker);
  const [state, setState] = useState<VoiceQuestionState>("ready");
  const [problem, setProblem] = useState("");
  const listening = useRef<Listening | null>(null);
  const turn = useRef(0); // goes up when a question ends, so a late answer is ignored

  function finish(message = "") {
    turn.current += 1;
    listening.current = null;
    speaker.stop();
    quiet(false);
    setState("ready");
    setProblem(message);
  }

  const latestQuiet = useRef(quiet);
  latestQuiet.current = quiet;
  useEffect(
    () => () => {
      turn.current += 1;
      listening.current?.cancel();
      speaker.stop();
      latestQuiet.current(false);
    },
    [speaker],
  );

  async function answer(question: string) {
    const mine = turn.current;
    listening.current = null;
    setState("thinking");
    const text = await ask(question);
    if (turn.current !== mine) return;
    setState("answering");
    speaker.speak(text, () => {
      if (turn.current === mine) finish();
    });
  }

  /** The one button: start, then "I'm done talking", then "stop reading". */
  function tap() {
    if (state === "listening") return listening.current?.finish();
    if (state !== "ready" || !Recognition) return finish();
    setProblem("");
    quiet(true);
    speaker.allow();
    setState("listening");
    listening.current = listen(new Recognition(), { hearing: onHearing, heard: (text) => void answer(text), failed: finish });
  }

  return Recognition ? { state, problem, tap } : null;
}
