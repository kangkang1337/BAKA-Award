-- sync_runs 是最热的读取路径：/v1/library、/v1/sync/status、启动同步的冷却检查
-- 都要按 started_at 取最新一条。没有索引时行数一多就退化成全表扫描，
-- 既变慢又消耗 D1 的每日行读取配额。
CREATE INDEX IF NOT EXISTS sync_runs_by_started_at ON sync_runs(started_at DESC);

-- 清理任务按 started_at 范围筛，顺便给 completed_at 建一个，便于排查失败的批次。
CREATE INDEX IF NOT EXISTS sync_runs_by_completed_at ON sync_runs(completed_at);
