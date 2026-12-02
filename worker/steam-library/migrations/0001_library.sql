PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sync_runs (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('queued','running','partial','succeeded','failed')),
  current_stage TEXT NOT NULL,
  progress_current INTEGER NOT NULL DEFAULT 0,
  progress_total INTEGER NOT NULL DEFAULT 0,
  game_count INTEGER NOT NULL DEFAULT 0,
  enrichment_failures INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  error_code TEXT
);

CREATE TABLE IF NOT EXISTS library_state (
  singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
  last_successful_run_id TEXT REFERENCES sync_runs(id),
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO library_state (singleton_id, last_successful_run_id, updated_at)
VALUES (1, NULL, '1970-01-01T00:00:00.000Z');

CREATE TABLE IF NOT EXISTS sync_lock (
  singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
  run_id TEXT NOT NULL REFERENCES sync_runs(id),
  locked_at TEXT NOT NULL
);

-- Each run is staged as an immutable version. The public library pointer only
-- moves after the complete owned-games list has been staged and validated.
CREATE TABLE IF NOT EXISTS steam_games (
  sync_id TEXT NOT NULL REFERENCES sync_runs(id) ON DELETE CASCADE,
  steam_app_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  header_image TEXT,
  last_played_at TEXT,
  playtime_minutes INTEGER NOT NULL,
  playtime_recent_minutes INTEGER NOT NULL,
  achievement_unlocked INTEGER,
  achievement_total INTEGER,
  achievement_status TEXT NOT NULL DEFAULT 'pending',
  achievement_updated_at TEXT,
  price_status TEXT NOT NULL DEFAULT 'unknown',
  price_region TEXT,
  price_currency TEXT,
  price_initial INTEGER,
  price_final INTEGER,
  price_exchange_rate REAL,
  price_exchange_rate_at TEXT,
  price_checked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (sync_id, steam_app_id)
);
CREATE INDEX IF NOT EXISTS steam_games_by_app ON steam_games(steam_app_id, sync_id);

CREATE TABLE IF NOT EXISTS game_achievement_schema_cache (
  steam_app_id INTEGER PRIMARY KEY,
  achievement_total INTEGER,
  status TEXT NOT NULL CHECK (status IN ('ready','unsupported','failed')),
  last_checked_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS game_playtime_snapshots (
  sync_id TEXT NOT NULL REFERENCES sync_runs(id) ON DELETE CASCADE,
  steam_app_id INTEGER NOT NULL,
  captured_at TEXT NOT NULL,
  playtime_minutes INTEGER NOT NULL,
  PRIMARY KEY (sync_id, steam_app_id)
);
CREATE INDEX IF NOT EXISTS playtime_snapshots_by_app_time
  ON game_playtime_snapshots(steam_app_id, captured_at);

CREATE TABLE IF NOT EXISTS game_achievement_snapshots (
  sync_id TEXT NOT NULL REFERENCES sync_runs(id) ON DELETE CASCADE,
  steam_app_id INTEGER NOT NULL,
  captured_at TEXT NOT NULL,
  achievement_unlocked INTEGER NOT NULL,
  achievement_total INTEGER NOT NULL,
  PRIMARY KEY (sync_id, steam_app_id)
);
CREATE INDEX IF NOT EXISTS achievement_snapshots_by_app_time
  ON game_achievement_snapshots(steam_app_id, captured_at);

CREATE TABLE IF NOT EXISTS library_snapshots (
  sync_id TEXT PRIMARY KEY REFERENCES sync_runs(id) ON DELETE CASCADE,
  captured_at TEXT NOT NULL,
  game_count INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS library_snapshot_games (
  sync_id TEXT NOT NULL REFERENCES library_snapshots(sync_id) ON DELETE CASCADE,
  steam_app_id INTEGER NOT NULL,
  PRIMARY KEY (sync_id, steam_app_id)
);
CREATE INDEX IF NOT EXISTS library_snapshot_membership_by_app
  ON library_snapshot_games(steam_app_id, sync_id);

CREATE TABLE IF NOT EXISTS exchange_rates (
  base_currency TEXT NOT NULL,
  quote_currency TEXT NOT NULL,
  rate REAL NOT NULL,
  fetched_at TEXT NOT NULL,
  source TEXT NOT NULL,
  PRIMARY KEY (base_currency, quote_currency, fetched_at)
);
CREATE INDEX IF NOT EXISTS exchange_rates_latest
  ON exchange_rates(base_currency, quote_currency, fetched_at DESC);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  csrf_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS admin_sessions_expiry ON admin_sessions(expires_at);

CREATE TABLE IF NOT EXISTS login_attempts (
  ip_hash TEXT PRIMARY KEY,
  failure_count INTEGER NOT NULL,
  window_started_at TEXT NOT NULL,
  locked_until TEXT
);
