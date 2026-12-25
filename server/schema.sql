CREATE TABLE IF NOT EXISTS machines (
  topic text PRIMARY KEY,
  label text NOT NULL,
  run_id text,
  ends_at timestamptz
);

-- One number per device and one device per number. Only a hash of the device's random id is kept.
CREATE TABLE IF NOT EXISTS people (
  device text PRIMARY KEY,
  phone text NOT NULL UNIQUE
);
ALTER TABLE machines ADD COLUMN IF NOT EXISTS device text REFERENCES people (device) ON DELETE SET NULL;
