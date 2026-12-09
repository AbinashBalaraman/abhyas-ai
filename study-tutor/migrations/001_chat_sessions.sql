-- Run once against the optional PostgreSQL database. Existing unscoped rows
-- are deliberately left unclaimed and are never returned to the tutor.
BEGIN;
CREATE TABLE IF NOT EXISTS chat_history (
  id bigserial PRIMARY KEY,
  sender text NOT NULL,
  text text NOT NULL,
  sources text,
  timestamp timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  session_id text
);
ALTER TABLE chat_history ADD COLUMN IF NOT EXISTS session_id text;
CREATE INDEX IF NOT EXISTS chat_history_session_ts ON chat_history(session_id, timestamp DESC);
COMMIT;
