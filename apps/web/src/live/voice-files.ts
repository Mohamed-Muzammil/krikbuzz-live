// Which sound file belongs to which words. The name comes from the exact text, so if a line
// ever changes, its old sound can't be played by mistake.

export const VOICES = [
  { id: "man", name: "Man" },
  { id: "woman", name: "Woman" },
  { id: "browser", name: "Browser voice" }, // no files: the device reads every line itself
] as const;
export type VoiceId = (typeof VOICES)[number]["id"];

/** A short, stable name for a text (the cyrb53 hash). Not for security. */
export function soundName(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
