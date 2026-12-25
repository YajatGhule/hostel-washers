CREATE TABLE IF NOT EXISTS machines (
  topic text PRIMARY KEY,
  label text NOT NULL,
  run_id text,
  ends_at timestamptz
);
