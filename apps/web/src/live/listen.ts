// Turns one spoken question into text, with the speech recognition that the browser already has.

/** The parts of the browser's speech recognition we use. TypeScript doesn't know it yet. */
export interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void; // use what was heard so far
  abort: () => void; // forget it
}

/** Undefined in browsers that can't do this, such as Firefox. */
export function findRecognition(): (new () => Recognition) | undefined {
  const browser = globalThis as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

const TYPE_INSTEAD = "You can type your question instead.";
const PROBLEMS: Record<string, string> = {
  "not-allowed": `The microphone is blocked. Allow it in your browser's settings and try again. ${TYPE_INSTEAD}`,
  "service-not-allowed": `This browser doesn't allow voice questions here. ${TYPE_INSTEAD}`,
  "audio-capture": `No microphone was found. ${TYPE_INSTEAD}`,
  network: `The browser's voice service can't be reached. ${TYPE_INSTEAD}`,
};
const NOTHING_HEARD = "I didn't hear a question. Tap the button and try again.";
const OTHER = `Voice questions don't work right now. ${TYPE_INSTEAD}`;

const LONGEST_MS = 12_000;
const LONGEST_QUESTION = 200; // the server's limit

export interface Listening {
  finish: () => void; // stop now, and use what was heard
  cancel: () => void; // stop now, and forget it
}

/** Listens once. Calls exactly one of `heard` and `failed`, or neither after cancel(). */
export function listen(recognition: Recognition, on: { hearing: (text: string) => void; heard: (text: string) => void; failed: (message: string) => void }): Listening {
  let text = "";
  let done = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function end(report?: () => void) {
    if (done) return;
    done = true;
    clearTimeout(timer);
    report?.();
  }
  const useText = () => end(() => (text ? on.heard(text) : on.failed(NOTHING_HEARD)));

  function finish() {
    if (done) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      useText(); // some browsers forget to say that they stopped
      recognition.abort();
    }, 2_000);
    recognition.stop();
  }
  function cancel() {
    end();
    recognition.abort();
  }

  recognition.lang = "en-IN";
  recognition.interimResults = true; // so the fan sees the words while speaking
  recognition.onresult = (event) => {
    if (done) return;
    text = Array.from(event.results, (result) => result[0]!.transcript.trim()).join(" ").trim().slice(0, LONGEST_QUESTION);
    on.hearing(text);
  };
  recognition.onerror = ({ error }) => {
    if (error === "no-speech" || error === "aborted") return useText();
    end(() => on.failed(PROBLEMS[error] ?? OTHER));
  };
  recognition.onend = useText;
  timer = setTimeout(finish, LONGEST_MS);
  try {
    recognition.start();
  } catch {
    end(() => on.failed(OTHER));
  }
  return { finish, cancel };
}
