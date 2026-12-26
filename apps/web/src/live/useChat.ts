import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChatMessage } from "../../../server/src/chat/types";
import { api, type MatchSummary } from "../lib/api";
import type { Status } from "./liveMatch";

export type { ChatMessage };

/** Put lists together without repeats, oldest first. A message can arrive twice: live and in the history. */
export function mergeMessages(...lists: ChatMessage[][]): ChatMessage[] {
  const byId = new Map(lists.flat().map((message) => [message.id, message]));
  return [...byId.values()].sort((a, b) => a.id - b.id).slice(-100);
}

export function useChat(match: MatchSummary, token: string | null, status: Status, live: ChatMessage[], isOpen: boolean) {
  const [loaded, setLoaded] = useState<ChatMessage[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState<{ key: number; text: string }[]>([]); // shown right away, while the server checks them
  const nextKey = useRef(1);
  const latestDraft = useRef(draft);
  latestDraft.current = draft;
  const [error, setError] = useState("");
  const [readUpTo, setReadUpTo] = useState<number | null>(null);
  const path = `/matches/${encodeURIComponent(match.id)}/chat`;

  const load = useCallback(async () => {
    try {
      const { messages } = await api<{ messages: ChatMessage[] }>(path);
      setLoaded((old) => mergeMessages(old ?? [], messages));
      setReadUpTo((old) => old ?? messages.at(-1)?.id ?? 0); // what was there before we came isn't "new"
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [path]);

  // On every (re)connect, also get what was said while we were away.
  const connected = status === "live";
  useEffect(() => {
    if (connected) void load();
  }, [connected, load]);

  const messages = useMemo(() => (loaded || live.length > 0 ? mergeMessages(loaded ?? [], live) : null), [loaded, live]);
  const newest = messages?.at(-1)?.id;
  useEffect(() => {
    if (isOpen && newest !== undefined) setReadUpTo(newest);
  }, [isOpen, newest]);
  const unread = isOpen || readUpTo === null ? 0 : (messages ?? []).filter((m) => m.id > readUpTo).length;

  function type(text: string) {
    setDraft(text);
    setError("");
  }

  async function send() {
    const text = draft.trim();
    if (!text) return;
    const key = nextKey.current++;
    setSending((old) => [...old, { key, text }]);
    setDraft("");
    setError("");
    try {
      const { message } = await api<{ message: ChatMessage }>(path, { body: { text }, token });
      setLoaded((old) => mergeMessages(old ?? [], [message]));
    } catch (problem) {
      const reason = (problem as Error).message;
      // Give the text back so the fan can change it, unless they are already typing the next one.
      if (latestDraft.current) setError(`Not sent: "${text}". ${reason}`);
      else {
        setDraft(text);
        setError(reason);
      }
    }
    setSending((old) => old.filter((message) => message.key !== key));
  }

  return { messages, failed, reload: load, unread, draft, type, send, sending, error };
}
