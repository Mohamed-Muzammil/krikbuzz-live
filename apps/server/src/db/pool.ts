import pg from "pg";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/** A small set of database connections, shared by everything that gets this pool. */
export function createPool(databaseUrl: string, caCert?: string, max = 4): pg.Pool {
  const isLocal = LOCAL_HOSTS.includes(new URL(databaseUrl).hostname);

  // Remote databases are always encrypted. With the CA certificate we also
  // check that we are really talking to our own database server.
  const ssl = isLocal ? false : caCert ? { ca: caCert } : { rejectUnauthorized: false };

  const pool = new pg.Pool({
    connectionString: databaseUrl,
    ssl,
    max,
    connectionTimeoutMillis: 5_000,
    query_timeout: 10_000,
  });

  // Without this, an idle connection dropping would crash the whole server.
  pool.on("error", (error) => console.error("Idle database connection failed:", error.message));
  return pool;
}

/** Run several queries as one unit: either all of them are saved, or none. */
export async function inTransaction<T>(pool: pg.Pool, work: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  let broken = false;
  try {
    await db.query("BEGIN");
    const result = await work(db);
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {
      broken = true;
    });
    throw error;
  } finally {
    db.release(broken); // a broken connection is thrown away, not reused
  }
}
