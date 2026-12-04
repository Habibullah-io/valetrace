-- Meeting join tokens. Idempotent: safe to execute twice.
-- Column adds are comments. scripts/apply-guarded-migration.mjs applies each
-- ALTER only when pragma_table_info does not already list the column.
-- Do not run `wrangler d1 migrations apply`.

CREATE TABLE IF NOT EXISTS booking_join (
  booking_id INTEGER PRIMARY KEY,
  join_token_hash TEXT NOT NULL UNIQUE,
  duration INTEGER NOT NULL DEFAULT 30
);
CREATE UNIQUE INDEX IF NOT EXISTS booking_join_hash ON booking_join(join_token_hash);

-- ALTER TABLE bookings ADD COLUMN join_token_hash TEXT;
-- ALTER TABLE bookings ADD COLUMN duration INTEGER NOT NULL DEFAULT 30;
