import { jwtVerify, SignJWT } from "jose";

export class Tokens {
  private readonly key: Uint8Array;

  constructor(secret: string) {
    this.key = new TextEncoder().encode(secret);
  }

  /** The role is left out on purpose. It is always read from the database. */
  create(userId: string, lifetime = "24h"): Promise<string> {
    return new SignJWT().setProtectedHeader({ alg: "HS256" }).setSubject(userId).setIssuedAt().setExpirationTime(lifetime).sign(this.key);
  }

  async read(token: string): Promise<string | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: ["HS256"], requiredClaims: ["sub", "exp"] });
      return payload.sub ?? null;
    } catch {
      return null;
    }
  }
}
