import { jwtVerify, SignJWT } from "jose";

/** Makes and checks login tokens. Signed with our secret, so nobody can fake or edit one. */
export class Tokens {
  private readonly key: Uint8Array;

  constructor(secret: string) {
    this.key = new TextEncoder().encode(secret);
  }

  /** The token only says who you are. The role is always read from the database. */
  create(userId: string, lifetime = "24h"): Promise<string> {
    return new SignJWT().setProtectedHeader({ alg: "HS256" }).setSubject(userId).setIssuedAt().setExpirationTime(lifetime).sign(this.key);
  }

  /** Returns the user id, or null if the token is fake, changed or expired. */
  async read(token: string): Promise<string | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: ["HS256"], requiredClaims: ["sub", "exp"] });
      return payload.sub ?? null;
    } catch {
      return null;
    }
  }
}
