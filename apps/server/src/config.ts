export interface Config {
  port: number;
  databaseUrl: string;
  databaseCaCert: string | undefined;
  jwtSecret: string;
  admin: { email: string; password: string } | undefined;
  cloudflare: { accountId: string; token: string } | undefined;
  geminiKey: string | undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is missing. Copy .env.example to .env and fill it in.");
  if ((env.JWT_SECRET ?? "").length < 32) throw new Error("JWT_SECRET is missing or shorter than 32 characters.");

  return {
    port: Number(env.PORT ?? 3000),
    databaseUrl: env.DATABASE_URL,
    databaseCaCert: env.DATABASE_CA_CERT || undefined,
    jwtSecret: env.JWT_SECRET!,
    admin:
      env.ADMIN_EMAIL && env.ADMIN_PASSWORD
        ? { email: env.ADMIN_EMAIL.trim().toLowerCase(), password: env.ADMIN_PASSWORD }
        : undefined,
    cloudflare:
      env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN
        ? { accountId: env.CLOUDFLARE_ACCOUNT_ID.trim(), token: env.CLOUDFLARE_API_TOKEN.trim() }
        : undefined,
    geminiKey: env.GEMINI_API_KEY?.trim() || undefined,
  };
}
