// Also used by the website.
export const MAX_MESSAGE_LENGTH = 200;

export interface ChatMessage {
  id: number; // counts up, so it also gives the order
  userId: string;
  name: string;
  text: string;
  sentAt: string;
}
