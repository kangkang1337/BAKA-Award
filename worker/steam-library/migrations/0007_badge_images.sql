PRAGMA foreign_keys = ON;

-- 特殊徽章（活动 / 年限）没有 appid，图标只能从 Steam 社区徽章页抓；
-- 抓到后缓存这一列，页面优先用它，抓不到再回落到封面或占位。
ALTER TABLE steam_badges ADD COLUMN image_url TEXT;
