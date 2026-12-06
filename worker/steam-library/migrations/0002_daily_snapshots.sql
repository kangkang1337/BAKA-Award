PRAGMA foreign_keys = ON;

-- 每日采样：每天最多一条。snapshot_date 用 Asia/Shanghai 的日历日期（UTC+8），
-- 与时间轴口径一致；做主键是为了让当天重复同步自然幂等（INSERT OR IGNORE）。
-- 不建到 sync_runs 的外键：采样是长期保留的历史数据，不该随批次清理悬空。
CREATE TABLE IF NOT EXISTS library_daily_snapshots (
  snapshot_date TEXT PRIMARY KEY,
  captured_at TEXT NOT NULL,
  sync_id TEXT NOT NULL,
  game_count INTEGER NOT NULL,
  total_playtime_minutes INTEGER NOT NULL
);

-- 每款游戏的当日采样。cumulative playtime 是月报唯一可信的增量来源，
-- 成就字段只是快照，状态必须一起存，避免把「数据不可用」当成 0。
CREATE TABLE IF NOT EXISTS game_daily_snapshots (
  snapshot_date TEXT NOT NULL,
  steam_app_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  playtime_minutes INTEGER NOT NULL,
  playtime_recent_minutes INTEGER NOT NULL,
  last_played_at TEXT,
  achievement_unlocked INTEGER,
  achievement_total INTEGER,
  achievement_status TEXT NOT NULL,
  PRIMARY KEY (snapshot_date, steam_app_id)
);

CREATE INDEX IF NOT EXISTS game_daily_snapshots_by_app
  ON game_daily_snapshots(steam_app_id, snapshot_date);
