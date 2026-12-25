// The only file with SQL for users.
import type pg from "pg";

export type Role = "fan" | "admin";

/** What we may show to the outside. Never includes the password hash. */
export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
}

const PUBLIC = "id, email, name, role";

/** Creates a fan. Returns undefined if the email is already taken. */
export async function createFan(pool: pg.Pool, email: string, name: string, passwordHash: string): Promise<User | undefined> {
  const { rows } = await pool.query<User>(
    `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING ${PUBLIC}`,
    [email, name, passwordHash],
  );
  return rows[0];
}

export async function findUser(pool: pg.Pool, id: string): Promise<User | undefined> {
  return (await pool.query<User>(`SELECT ${PUBLIC} FROM users WHERE id = $1`, [id])).rows[0];
}

export async function findForLogin(pool: pg.Pool, email: string): Promise<{ user: User; passwordHash: string } | undefined> {
  const { rows } = await pool.query(`SELECT ${PUBLIC}, password_hash FROM users WHERE email = $1`, [email]);
  if (!rows[0]) return undefined;
  const { password_hash, ...user } = rows[0];
  return { user, passwordHash: password_hash };
}

/** Creates the admin, or gives an existing account this password and the admin role. */
export async function saveAdmin(pool: pg.Pool, email: string, passwordHash: string): Promise<void> {
  await pool.query(
    `INSERT INTO users (email, name, password_hash, role) VALUES ($1, 'Admin', $2, 'admin')
     ON CONFLICT (email) DO UPDATE SET password_hash = $2, role = 'admin'`,
    [email, passwordHash],
  );
}
