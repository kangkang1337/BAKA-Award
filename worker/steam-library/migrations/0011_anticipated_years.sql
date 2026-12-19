-- 年份独立成表：让还没有填写游戏的年份也能保存，不会因为 anticipated_games 为空而消失。
CREATE TABLE IF NOT EXISTS anticipated_years (
  year INTEGER PRIMARY KEY,
  updated_at TEXT NOT NULL
);

-- 回填已有年份（0010 里那批 2027 的游戏）
INSERT OR IGNORE INTO anticipated_years (year, updated_at)
  SELECT DISTINCT year, '2026-12-19T00:00:00.000Z' FROM anticipated_games;
