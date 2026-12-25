const MAX_SEQ = 2_147_483_647; // the biggest number our database column can hold

/** Reads a seq from a URL. Returns undefined if it isn't a whole number, 0 or more. */
export function parseSeq(text: string): number | undefined {
  if (!/^\d+$/.test(text)) return undefined;
  const seq = Number(text);
  return seq <= MAX_SEQ ? seq : undefined;
}
