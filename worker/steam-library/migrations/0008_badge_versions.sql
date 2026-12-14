PRAGMA foreign_keys = ON;

-- 徽章改为版本化发布：先写完整的新版本，成功后再切换 current_version，
-- 中途失败时访客仍然读到上一版完整数据。
-- 主键因此从 (badgeid, appid) 扩成 (version, badgeid, appid)。
CREATE TABLE IF NOT EXISTS steam_badges_v3 (
  version INTEGER NOT NULL,
  badgeid INTEGER NOT NULL,
  appid INTEGER,
  level INTEGER NOT NULL,
  xp INTEGER NOT NULL,
  scarcity INTEGER,
  completion_time TEXT,
  synced_at TEXT NOT NULL,
  image_url TEXT,
  PRIMARY KEY (version, badgeid, appid)
);

INSERT INTO steam_badges_v3 (version, badgeid, appid, level, xp, scarcity, completion_time, synced_at, image_url)
  SELECT 0, badgeid, appid, level, xp, scarcity, completion_time, synced_at, image_url FROM steam_badges;

DROP TABLE steam_badges;
ALTER TABLE steam_badges_v3 RENAME TO steam_badges;

CREATE INDEX IF NOT EXISTS steam_badges_by_version ON steam_badges(version);
CREATE INDEX IF NOT EXISTS steam_badges_by_appid ON steam_badges(appid);

ALTER TABLE steam_badge_state ADD COLUMN current_version INTEGER NOT NULL DEFAULT 0;
