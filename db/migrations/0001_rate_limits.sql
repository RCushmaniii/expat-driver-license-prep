-- Rate-limit counters for the paid API routes (src/lib/server/rate-limit.ts).
--
-- Additive and safe to run more than once. Apply it BEFORE deploying code that
-- reads the table. There is no migration runner in this repo: run each
-- statement by hand against the Neon project "expatdrive" (SQL editor, psql or
-- the Neon CLI). Applied to production 2026-12-18.
--
-- key        "<route>:<min|hr>:<keyed hash>". Never an IP address.
-- bucket     window number: floor(epoch milliseconds / window length)
-- count      requests counted in that window
-- expires_at two windows after the row was created; expired rows are deleted
--            by the next rate-limit check, whichever caller makes it

CREATE TABLE IF NOT EXISTS rate_limits (
  key text NOT NULL,
  bucket bigint NOT NULL,
  count integer NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (key, bucket)
);

CREATE INDEX IF NOT EXISTS rate_limits_expires_at_idx ON rate_limits (expires_at);
