import { type FormEvent, useRef, useState } from "react";
import { api, type MatchSummary, type User } from "../lib/api";

const EXAMPLES = ["What's the score?", "Who is the top scorer?", "Who has the most wickets?", "How many runs in the last over?", "Who got out last?"];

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
}

export function AskPanel({ match, user, token, onLogIn }: Props) {
  const [question, setQuestion] = useState("");
  const [replies, setReplies] = useState<Reply[]>([]); // newest first
  const nextKey = useRef(1);

  async function ask(text: string) {
    if (!text.trim()) return;
    if (!user) return onLogIn();
    const key = nextKey.current++;
    const finish = (answer: string, failed: boolean) => setReplies((old) => old.map((r) => (r.key === key ? { ...r, answer, failed } : r)));
    setReplies((old) => [{ key, question: text.trim(), answer: null, failed: false }, ...old].slice(0, 10));
    setQuestion("");
    try {
      const result = await api<{ answer: string }>(`/matches/${encodeURIComponent(match.id)}/ask`, { body: { question: text.trim() }, token });
      finish(result.answer, false);
    } catch (error) {
      finish((error as Error).message, true);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void ask(question);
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
