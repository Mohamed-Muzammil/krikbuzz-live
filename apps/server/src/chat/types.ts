// Shared with the web app.
export const MAX_MESSAGE_LENGTH = 200;

export interface ChatMessage {
  id: number;
  userId: string;
  name: string;
  text: string;
  sentAt: string;
}
