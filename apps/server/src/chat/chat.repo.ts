// The only file with SQL for chat.
import type pg from "pg";
import type { ChatMessage } from "./types.js";

export async function saveMessage(pool: pg.Pool, matchId: string, user: { id: string; name: string }, text: string, checkedBy: string): Promise<ChatMessage> {
  const { rows } = await pool.query("INSERT INTO chat_messages (match_id, user_id, text, checked_by) VALUES ($1, $2, $3, $4) RETURNING id, sent_at", [
    matchId,
    user.id,
    text,
    checkedBy,
  ]);
  return { id: rows[0].id, userId: user.id, name: user.name, text, sentAt: rows[0].sent_at.toISOString() };
}

/** The last 50 messages, oldest first. */
export async function recentMessages(pool: pg.Pool, matchId: string): Promise<ChatMessage[]> {
  const { rows } = await pool.query(
    `SELECT c.id, c.user_id, u.name, c.text, c.sent_at
     FROM chat_messages c JOIN users u ON u.id = c.user_id
     WHERE c.match_id = $1 ORDER BY c.id DESC LIMIT 50`,
    [matchId],
  );
  return rows.reverse().map((row) => ({ id: row.id, userId: row.user_id, name: row.name, text: row.text, sentAt: row.sent_at.toISOString() }));
}
