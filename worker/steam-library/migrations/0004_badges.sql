PRAGMA foreign_keys = ON;

-- Steam 徽章：IPlayerService/GetBadges 返回的原始条目。
-- 游戏徽章的 badgeid 通常等于 appid，特殊活动徽章是别的编号，页面上按这个区分。
CREATE TABLE IF NOT EXISTS steam_badges (
  badgeid INTEGER PRIMARY KEY,
  level INTEGER NOT NULL,
  xp INTEGER NOT NULL,
  scarcity INTEGER,
  completion_time TEXT,
  synced_at TEXT NOT NULL
);

-- 徽章整体状态：等级、经验、距离下一级还差多少
CREATE TABLE IF NOT EXISTS steam_badge_state (
  singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
  player_xp INTEGER NOT NULL DEFAULT 0,
  player_level INTEGER NOT NULL DEFAULT 0,
  xp_needed INTEGER NOT NULL DEFAULT 0,
  badge_count INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT NOT NULL
);
INSERT OR IGNORE INTO steam_badge_state (singleton_id, synced_at) VALUES (1, '1970-01-01T00:00:00.000Z');
