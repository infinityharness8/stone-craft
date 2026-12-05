-- StoneCraft persistence schema.
--
-- The world itself is not stored: terrain is a pure function of the seed, so
-- only the player's *deviations* from it are persisted. That keeps the table
-- proportional to how much has actually been built rather than to how far
-- anyone has walked.

CREATE TABLE IF NOT EXISTS worlds (
  id         SERIAL PRIMARY KEY,
  seed       BIGINT      NOT NULL UNIQUE,
  name       TEXT        NOT NULL DEFAULT 'StoneCraft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS block_edits (
  world_id   INTEGER  NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  -- Chunk coordinates are stored alongside block coordinates so the common
  -- query ("every edit in these chunks") is a plain index range scan rather
  -- than arithmetic over x and z.
  cx         INTEGER  NOT NULL,
  cz         INTEGER  NOT NULL,
  x          INTEGER  NOT NULL,
  y          SMALLINT NOT NULL,
  z          INTEGER  NOT NULL,
  block_id   SMALLINT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, x, y, z)
);

-- Per-block state, e.g. a crop's growth stage.
ALTER TABLE block_edits ADD COLUMN IF NOT EXISTS meta SMALLINT NOT NULL DEFAULT 0;

-- Who wrote this block.
--
-- Set from the authenticated session, never from the request body: a client
-- may say that something was built, never who built it. Only a few block kinds
-- act on it — a plasma door will not open for anyone but its owner — but it is
-- recorded uniformly so the API needs no opinion about which blocks are which.
ALTER TABLE block_edits ADD COLUMN IF NOT EXISTS owner TEXT;

CREATE INDEX IF NOT EXISTS block_edits_chunk_idx
  ON block_edits (world_id, cx, cz);

CREATE TABLE IF NOT EXISTS players (
  id         SERIAL PRIMARY KEY,
  world_id   INTEGER NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  name       TEXT    NOT NULL,
  x          DOUBLE PRECISION,
  y          DOUBLE PRECISION,
  z          DOUBLE PRECISION,
  yaw        DOUBLE PRECISION NOT NULL DEFAULT 0,
  pitch      DOUBLE PRECISION NOT NULL DEFAULT 0,
  flying     BOOLEAN NOT NULL DEFAULT FALSE,
  time_of_day DOUBLE PRECISION NOT NULL DEFAULT 0.28,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (world_id, name)
);

-- Machine configuration that is not implied by the blocks themselves: drive
-- frequencies and switch positions. Keyed by world rather than by player,
-- since a machine belongs to the world it is built in.
CREATE TABLE IF NOT EXISTS machine_settings (
  world_id INTEGER PRIMARY KEY REFERENCES worlds(id) ON DELETE CASCADE,
  data     JSONB   NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per Body, and `*` for the Realm, as the Realm itself keeps them.
-- Before this the table had one row per world and the server ignored which
-- Body a save was for, so the moons, the gates and Cairn all shared one
-- document. Idempotent: the existing row becomes Cairn's, and the key is
-- widened only if it is still the old one-column key.
ALTER TABLE machine_settings ADD COLUMN IF NOT EXISTS body TEXT NOT NULL DEFAULT 'cairn';
DO $$
BEGIN
  IF (SELECT array_length(i.indkey::int2[], 1)
        FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid
       WHERE c.relname = 'machine_settings' AND i.indisprimary) = 1 THEN
    ALTER TABLE machine_settings DROP CONSTRAINT machine_settings_pkey;
    ALTER TABLE machine_settings ADD PRIMARY KEY (world_id, body);
    -- The gates were saved into that one row too; the game reads them from
    -- the Realm's row, so they are copied there once, as the key widens.
    INSERT INTO machine_settings (world_id, body, data)
      SELECT world_id, '*', jsonb_build_object('gates', data->'gates')
        FROM machine_settings
       WHERE body = 'cairn' AND data ? 'gates'
    ON CONFLICT (world_id, body) DO NOTHING;
  END IF;
END $$;

-- Per-player preferences that are not inventory or position: blade emitter
-- colour today, whatever else later. A JSONB blob rather than a column per
-- setting, so adding one never needs a migration.
ALTER TABLE players ADD COLUMN IF NOT EXISTS settings JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS inventory (
  player_id INTEGER  NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  item_id   SMALLINT NOT NULL,
  count     INTEGER  NOT NULL CHECK (count >= 0),
  PRIMARY KEY (player_id, item_id)
);
