PRAGMA foreign_keys = ON;

-- 记录最近一次徽章同步的错误，用来在线上排查 GetBadges 失败的原因。
ALTER TABLE steam_badge_state ADD COLUMN last_error TEXT;
