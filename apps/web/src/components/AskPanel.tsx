import { type FormEvent, useRef, useState } from "react";
import { api, type MatchSummary, type User } from "../lib/api";
import { useVoiceQuestion, type VoiceQuestionState } from "../live/useVoiceQuestion";

const EXAMPLES = ["What's the score?", "Who is the top scorer?", "Who has the most wickets?", "How many runs in the last over?", "Who got out last?"];

const VOICE_BUTTON: Record<VoiceQuestionState, string> = {
  ready: "Ask by voice",
  listening: "Listening… tap when done",
  thinking: "Finding the answer…",
  answering: "Stop reading",
};

interface Reply {
  key: number;
  question: string;
  answer: string | null; // null while we wait
  failed: boolean;
}

interface Props {
  match: MatchSummary;
  user: User | null;
  token: string | null;
  onLogIn: () => void;
  quiet: (on: boolean) => void; // pauses the commentary
}

export function AskPanel({ match, user, token, onLogIn, quiet }: Props) {
  const [question, setQuestion] = useState("");
  const [replies, setReplies] = useState<Reply[]>([]); // newest first
  const nextKey = useRef(1);
  const voice = useVoiceQuestion({ ask: send, onHearing: setQuestion, quiet });

  function ask(text: string) {
    if (!text.trim()) return;
    if (!user) return onLogIn();
    void send(text);
  }

  /** Shows the question and its answer. Also returns the answer, to read it aloud. */
  async function send(text: string): Promise<string> {
    const key = nextKey.current++;
    const finish = (answer: string, failed: boolean) => setReplies((old) => old.map((r) => (r.key === key ? { ...r, answer, failed } : r)));
    setReplies((old) => [{ key, question: text.trim(), answer: null, failed: false }, ...old].slice(0, 10));
    setQuestion("");
    try {
      const result = await api<{ answer: string }>(`/matches/${encodeURIComponent(match.id)}/ask`, { body: { question: text.trim() }, token });
      finish(result.answer, false);
      return result.answer;
    } catch (error) {
      finish((error as Error).message, true);
      return (error as Error).message;
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    ask(question);
  }

  return (
    <section className="ask" aria-labelledby="ask-title">
      <div>
        <h2 id="ask-title">Ask the match</h2>
        <p className="hint">Every number comes from the balls bowled in this match.</p>
      </div>
      <form className="chat-form" onSubmit={onSubmit}>
        <label className="sr-only" htmlFor="ask-text">
          Your question
        </label>
        <input
          id="ask-text"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          maxLength={200}
          placeholder="How is Kabir Sethi doing?"
          autoComplete="off"
          enterKeyHint="send"
        />
        <button type="submit" className="button primary" aria-disabled={!question.trim()}>
          Ask
        </button>
      </form>
      {voice && (
        <div className="ask-voice">
          <button type="button" className={`button ${voice.state === "listening" ? "primary" : ""}`} onClick={user ? voice.tap : onLogIn}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <rect x="9" y="2" width="6" height="12" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v4" />
            </svg>
            {VOICE_BUTTON[voice.state]}
          </button>
          {voice.problem && (
            <p className="form-error" role="alert">
              {voice.problem}
            </p>
          )}
        </div>
      )}
      <div className="replies" role="log" aria-label="Answers">
        {replies.map((r) => (
          <div key={r.key} className="reply">
            <p className="who">{r.question}</p>
            <p className={r.failed ? "form-error" : undefined}>{r.answer ?? "Looking at the match…"}</p>
          </div>
        ))}
      </div>
      <div className="examples" role="group" aria-label="Example questions">
        {EXAMPLES.map((example) => (
          <button key={example} type="button" className="button" onClick={() => ask(example)}>
            {example}
          </button>
        ))}
      </div>
    </section>
  );
}
