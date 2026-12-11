PRAGMA foreign_keys = ON;

-- 游戏徽章的 badgeid 固定是 1，真正区分游戏的是响应里的 appid。
-- 原来的主键只有 badgeid，97 个游戏徽章会互相覆盖，所以重建表改成复合主键。
CREATE TABLE IF NOT EXISTS steam_badges_v2 (
  badgeid INTEGER NOT NULL,
  appid INTEGER,
  level INTEGER NOT NULL,
  xp INTEGER NOT NULL,
  scarcity INTEGER,
  completion_time TEXT,
  synced_at TEXT NOT NULL,
  PRIMARY KEY (badgeid, appid)
);

INSERT INTO steam_badges_v2 (badgeid, appid, level, xp, scarcity, completion_time, synced_at)
  SELECT badgeid, NULL, level, xp, scarcity, completion_time, synced_at FROM steam_badges;

DROP TABLE steam_badges;
ALTER TABLE steam_badges_v2 RENAME TO steam_badges;

CREATE INDEX IF NOT EXISTS steam_badges_by_appid ON steam_badges(appid);
