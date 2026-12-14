PRAGMA foreign_keys = ON;

-- 全成就达成时间：最后一个解锁成就的 unlocktime。
-- 走廊按它排序，比按游玩时长更能反映「什么时候打完的」。
ALTER TABLE steam_games ADD COLUMN achievement_completed_at TEXT;
