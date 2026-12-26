import { hash, verify } from "@node-rs/argon2";

const SETTINGS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 }; // OWASP's minimum for Argon2id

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
