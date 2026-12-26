import { expect, it } from "vitest";
import { type ChatMessage, mergeMessages } from "./useChat";

const message = (id: number): ChatMessage => ({ id, userId: "u", name: "Asha", text: `message ${id}`, sentAt: "2026-12-26T10:00:00.000Z" });

it("chat: shows each message once, in order, and keeps the last 100", () => {
  expect(mergeMessages([message(1), message(3)], [message(3), message(2)]).map((m) => m.id)).toEqual([1, 2, 3]);
  const many = Array.from({ length: 150 }, (_, i) => message(i + 1));
  expect(mergeMessages(many)).toHaveLength(100);
  expect(mergeMessages(many).at(-1)!.id).toBe(150);
});
