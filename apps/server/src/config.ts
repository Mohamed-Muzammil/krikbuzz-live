// All settings come from environment variables, read once at startup.

export interface Config {
  port: number;
  databaseUrl: string;
  databaseCaCert: string | undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // Stop right away with a clear message instead of failing later in a confusing way.
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is missing. Copy .env.example to .env and fill it in.");

  return {
    port: Number(env.PORT ?? 3000),
    databaseUrl: env.DATABASE_URL,
    databaseCaCert: env.DATABASE_CA_CERT || undefined,
  };
}
