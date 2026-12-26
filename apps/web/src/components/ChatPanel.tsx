import { useEffect, useRef } from "react";
import { MAX_MESSAGE_LENGTH } from "../../../server/src/chat/types";
import type { User } from "../lib/api";
import type { useChat } from "../live/useChat";

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

interface Props {
  user: User | null;
  chat: ReturnType<typeof useChat>;
  isOpen: boolean;
  onLogIn: () => void;
}

export function ChatPanel({ user, chat, isOpen, onLogIn }: Props) {
  const { messages, failed, draft, sending, error } = chat;
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const atBottom = useRef(true);

  // Follow new messages, unless the fan scrolled up to read older ones.
  useEffect(() => {
    if (isOpen && atBottom.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages, sending, isOpen]);

  useEffect(() => {
    if (error) input.current?.scrollIntoView({ block: "nearest" });
  }, [error]);

  function onScroll() {
    const box = list.current!;
    atBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    atBottom.current = true;
    void chat.send();
    input.current?.focus();
  }

  return (
    <section className="chat" aria-label="Fan chat">
      <div className="messages" ref={list} onScroll={onScroll} role="log" aria-label="Messages" tabIndex={0}>
        {messages === null ? (
          failed ? (
            <p className="hint">
              Couldn't load the chat.{" "}
              <button type="button" className="button" onClick={chat.reload}>
                Try again
              </button>
            </p>
          ) : (
            <p className="hint">Loading…</p>
          )
        ) : messages.length + sending.length === 0 ? (
          <p className="hint">No messages yet. Say hello to the other fans!</p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={m.userId === user?.id ? "message mine" : "message"}>
              <p className="who">
                <b>{m.userId === user?.id ? "You" : m.name}</b> <time dateTime={m.sentAt}>{time(m.sentAt)}</time>
              </p>
              <p>{m.text}</p>
            </div>
          ))
        )}
        {sending.map((m) => (
          <div key={`sending-${m.key}`} className="message mine sending">
            <p className="who">
              <b>You</b> Sending…
            </p>
            <p>{m.text}</p>
          </div>
        ))}
      </div>

      {/* Above the input, because the phone's keyboard covers what is below it. */}
      <p id="chat-error" className="chat-error" role="alert">
        {error}
      </p>
      {user ? (
        <form className="chat-form" onSubmit={onSubmit}>
          <label className="sr-only" htmlFor="chat-text">
            Your message
          </label>
          <input
            id="chat-text"
            ref={input}
            value={draft}
            onChange={(event) => chat.type(event.target.value)}
            maxLength={MAX_MESSAGE_LENGTH}
            placeholder="Say something about the match"
            autoComplete="off"
            enterKeyHint="send"
            aria-describedby="chat-error"
          />
          {/* Pressing the button must not take focus from the text, or the phone's keyboard closes and opens again. */}
          <button type="submit" className="button primary" onMouseDown={(event) => event.preventDefault()} aria-disabled={!draft.trim()}>
            Send
          </button>
        </form>
      ) : (
        <button type="button" className="button primary" onClick={onLogIn}>
          Log in to chat
        </button>
      )}
    </section>
  );
}
