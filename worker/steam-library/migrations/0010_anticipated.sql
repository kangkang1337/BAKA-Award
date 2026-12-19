-- 2027 MOST ANTICIPATED：每年年末列出的下一年期待清单，手动维护、按年份永久保存。
CREATE TABLE IF NOT EXISTS anticipated_games (
  id TEXT PRIMARY KEY,
  year INTEGER NOT NULL,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  image TEXT,
  note TEXT NOT NULL DEFAULT '',
  category TEXT,
  status TEXT NOT NULL DEFAULT 'planned',
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_anticipated_games_year ON anticipated_games(year, position);

-- 2027 初始名单：伊苏 IX / X / 树海合并成「伊苏系列」一条，EXODUS 先算「观察中」。
INSERT OR IGNORE INTO anticipated_games (id, year, position, name, image, note, category, status, updated_at) VALUES
  ('mass-effect-le', 2027, 0, 'Mass Effect Legendary Edition', NULL, '开启一段完整的科幻 RPG 旅程。', '系列体验 / RPG', 'planned', '2026-12-19T00:00:00.000Z'),
  ('trails', 2027, 1, '轨迹系列', NULL, '继续探索法尔科姆的世界。', 'JRPG / 系列体验', 'planned', '2026-12-19T00:00:00.000Z'),
  ('ys', 2027, 2, '伊苏系列', NULL, '接着亚特鲁的冒险：伊苏 IX、伊苏 X、伊苏：树海，一段一段补上。', '动作 RPG / 系列体验', 'planned', '2026-12-19T00:00:00.000Z'),
  ('cyberpunk-2077', 2027, 3, 'Cyberpunk 2077', NULL, '终于进入夜之城。', '开放世界 / RPG', 'planned', '2026-12-19T00:00:00.000Z'),
  ('the-expanse-osiris-reborn', 2027, 4, 'The Expanse: Osiris Reborn', NULL, '期待这段新的太空冒险。', '太空 RPG', 'planned', '2026-12-19T00:00:00.000Z'),
  ('exodus', 2027, 5, 'EXODUS', NULL, '如果最终评价不错，就准备体验。', '太空 RPG', 'watching', '2026-12-19T00:00:00.000Z');
