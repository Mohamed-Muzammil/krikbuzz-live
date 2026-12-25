import { hash, verify } from "@node-rs/argon2";

// Argon2id is slow and needs memory on purpose: that makes guessing millions of
// passwords very expensive. A random salt is added, so equal passwords look different.
const SETTINGS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 }; // 19 MB, OWASP's advice

export function hashPassword(password: string): Promise<string> {
  return hash(password, SETTINGS);
}

const unusedHash = hashPassword("nobody has this account");

/**
 * Check a password. When the account doesn't exist we still do the slow work,
 * so nobody can find out which emails are registered by timing the reply.
 */
export async function checkPassword(password: string, savedHash: string | undefined): Promise<boolean> {
  const matches = await verify(savedHash ?? (await unusedHash), password);
  return matches && savedHash !== undefined;
}
