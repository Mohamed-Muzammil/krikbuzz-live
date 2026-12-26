import type pg from "pg";
import { inTransaction } from "./pool.js";

// Database changes, in order. Never edit an old one: add a new one at the end.
const MIGRATIONS = [
  {
    id: "001_matches_and_balls",
    sql: `
      CREATE TABLE matches (
        id              text PRIMARY KEY,
        overs           integer NOT NULL,
        seed            integer NOT NULL,
        loop            integer NOT NULL DEFAULT 1,
        script_position integer NOT NULL DEFAULT 0,
        last_seq        integer NOT NULL DEFAULT 0,
        state           jsonb   NOT NULL
      );

      CREATE TABLE balls (
        match_id     text    NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        seq          integer NOT NULL,
        loop         integer NOT NULL,
        innings      integer NOT NULL,
        over_no      integer NOT NULL,
        delivery     integer NOT NULL,
        legal        boolean NOT NULL,
        batting_team text    NOT NULL,
        batter       text    NOT NULL,
        bowler       text    NOT NULL,
        runs_batter  integer NOT NULL,
        extra_type   text,
        extra_runs   integer NOT NULL,
        wicket_kind  text,
        player_out   text,
        score_after  jsonb   NOT NULL,
        emitted_at   timestamptz NOT NULL,
        PRIMARY KEY (match_id, seq),
        UNIQUE (match_id, loop, innings, over_no, delivery)
      );

      -- Supabase can expose tables through its own web API. With row level security on
      -- and no policies, nobody gets in that way. Our server owns the tables, so it still can.
      ALTER TABLE matches ENABLE ROW LEVEL SECURITY;
      ALTER TABLE balls   ENABLE ROW LEVEL SECURITY;
    `,
  },
  {
    id: "002_users",
    sql: `
      CREATE TABLE users (
        id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email         text NOT NULL UNIQUE CHECK (email = lower(email)),
        name          text NOT NULL,
        password_hash text NOT NULL,
        role          text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
        created_at    timestamptz NOT NULL DEFAULT now()
      );
      ALTER TABLE users ENABLE ROW LEVEL SECURITY;
    `,
  },
  {
    id: "003_predictions",
    sql: `
      -- One row per over: is it still open for predictions?
      CREATE TABLE over_windows (
        match_id text    NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        loop     integer NOT NULL,
        innings  integer NOT NULL,
        over_no  integer NOT NULL,
        status   text    NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'locked', 'settled', 'void')),
        runs     integer,
        PRIMARY KEY (match_id, loop, innings, over_no)
      );

      CREATE TABLE predictions (
        user_id    uuid    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        match_id   text    NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        loop       integer NOT NULL,
        innings    integer NOT NULL,
        over_no    integer NOT NULL,
        bucket     text    NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
        points     integer,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, match_id, loop, innings, over_no) -- one guess per fan per over
      );
      CREATE INDEX predictions_by_over ON predictions (match_id, loop, innings, over_no);

      ALTER TABLE over_windows ENABLE ROW LEVEL SECURITY;
      ALTER TABLE predictions  ENABLE ROW LEVEL SECURITY;
    `,
  },
  {
    id: "004_chat",
    sql: `
      CREATE TABLE chat_messages (
        id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        match_id   text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        text       text NOT NULL,
        checked_by text NOT NULL, -- what approved it: an AI service, or only the word list
        sent_at    timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX chat_by_match ON chat_messages (match_id, id);
      ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
    `,
  },
  {
    id: "005_commentary",
    sql: `
      -- Written once per scripted ball, then reused every time that match is played.
      CREATE TABLE commentary (
        seed       integer NOT NULL,
        position   integer NOT NULL, -- place of the ball in the script
        line       text    NOT NULL,
        written_by text    NOT NULL,
        PRIMARY KEY (seed, position)
      );
      ALTER TABLE commentary ENABLE ROW LEVEL SECURITY;
      ALTER TABLE balls ADD COLUMN commentary text NOT NULL DEFAULT '';
    `,
  },
  {
    id: "006_livelier_commentary",
    sql: `
      -- The first lines were correct but flat. Clear them so the AI writes them again.
      DELETE FROM commentary;
    `,
  },
  {
    id: "007_wrong_commentary",
    sql: `
      -- The check now refuses these claims, so lines that already have them are written again.
      DELETE FROM commentary WHERE line ~* '(off the mark|strikes|breakthrough|account|first (run|ball|boundary|wicket))';
    `,
  },
];

/** Bring the database up to date. Safe to run on every start. */
export async function migrate(pool: pg.Pool): Promise<void> {
  await inTransaction(pool, async (db) => {
    // If two servers start together, the second waits here for the first.
    await db.query("SELECT pg_advisory_xact_lock(hashtext('krikbuzz:migrate'))");
    await db.query("CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
    await db.query("ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY");

    const { rows } = await db.query<{ id: string }>("SELECT id FROM schema_migrations");
    const done = new Set(rows.map((row) => row.id));
    for (const migration of MIGRATIONS) {
      if (done.has(migration.id)) continue;
      await db.query(migration.sql);
      await db.query("INSERT INTO schema_migrations (id) VALUES ($1)", [migration.id]);
      console.log(`Applied migration ${migration.id}`);
    }
  });
}
