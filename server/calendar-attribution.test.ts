import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

const migration = async (name: string) =>
  readFile(new URL(`../worker/steam-library/migrations/${name}`, import.meta.url), 'utf8')

async function freshDatabase() {
  const db = new DatabaseSync(':memory:')
  db.exec(await migration('0001_library.sql'))
  db.exec(await migration('0002_daily_snapshots.sql'))
  return db
}

const sample = (db: DatabaseSync, date: string, appId: number, name: string, minutes: number) =>
  db.prepare(`INSERT INTO game_daily_snapshots
    (snapshot_date, steam_app_id, name, playtime_minutes, playtime_recent_minutes, achievement_status)
    VALUES (?, ?, ?, ?, ?, 'ready')`).run(date, appId, name, minutes, 0)

/**
 * 与 worker/steam-library/src/index.ts 的 loadCalendar 保持一致：
 * 增量按「区间开始日」（prev_date）归属，而不是结束日。
 */
const CALENDAR_SQL = `SELECT prev_date AS snapshot_date, steam_app_id, name, delta FROM (
    SELECT steam_app_id, name,
      playtime_minutes - LAG(playtime_minutes) OVER (PARTITION BY steam_app_id ORDER BY snapshot_date) AS delta,
      LAG(snapshot_date) OVER (PARTITION BY steam_app_id ORDER BY snapshot_date) AS prev_date
    FROM game_daily_snapshots
    WHERE snapshot_date LIKE ? OR snapshot_date = ?
  ) WHERE delta > 0 AND prev_date LIKE ? ORDER BY prev_date, delta DESC`

test('playtime gained between two samples is credited to the earlier day', async () => {
  const db = await freshDatabase()
  sample(db, '2026-12-06', 1295510, 'Dragon Quest XI', 2400)
  sample(db, '2026-12-07', 1295510, 'Dragon Quest XI', 3130)

  const rows = db.prepare(CALENDAR_SQL).all<{ snapshot_date: string; delta: number }>('2026-12-%', '2026-11-30', '2026-12-%')
  assert.equal(rows.length, 1)
  assert.equal(rows[0]!.snapshot_date, '2026-12-06', '730 分钟是 6 号之后涨的，应该记在 6 号')
  assert.equal(rows[0]!.delta, 730)
  db.close()
})

test('the newest sample day has no figure until the next sync', async () => {
  const db = await freshDatabase()
  sample(db, '2026-12-06', 1, 'A', 100)
  sample(db, '2026-12-07', 1, 'A', 200)
  sample(db, '2026-12-08', 1, 'A', 260)

  const days = db.prepare(CALENDAR_SQL).all<{ snapshot_date: string; delta: number }>('2026-12-%', '2026-11-30', '2026-12-%')
    .map((row) => `${row.snapshot_date}:${row.delta}`)
  assert.deepEqual(days, ['2026-12-06:100', '2026-12-07:60'], '8 号只有一次记录，没有下一次可以相比')
  db.close()
})

test('a delta spanning the month boundary stays in the previous month', async () => {
  const db = await freshDatabase()
  sample(db, '2026-11-30', 5, 'Old', 900)
  sample(db, '2026-12-01', 5, 'Old', 1200)

  const rows = db.prepare(CALENDAR_SQL).all<{ snapshot_date: string }>('2026-12-%', '2026-11-30', '2026-12-%')
  assert.equal(rows.length, 0, '这段增量属于 11 月 30 日，不该出现在 12 月日历里')
  db.close()
})
