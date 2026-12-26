const MAX_SEQ = 2_147_483_647; // largest Postgres integer

export function parseSeq(text: string): number | undefined {
  if (!/^\d+$/.test(text)) return undefined;
  const seq = Number(text);
  return seq <= MAX_SEQ ? seq : undefined;
}
