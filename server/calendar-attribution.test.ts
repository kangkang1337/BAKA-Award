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

/**
 * 与 loadCalendar 的新游戏首行查询保持一致：
 * 时长取第一次出现的行；成就取第一条 ready 的记录。
 */
const FIRST_APPEARANCE_SQL = `SELECT snapshot_date, steam_app_id, name, playtime_minutes FROM (
    SELECT steam_app_id, name, snapshot_date, playtime_minutes,
      ROW_NUMBER() OVER (PARTITION BY steam_app_id ORDER BY snapshot_date) AS position
    FROM game_daily_snapshots
    WHERE snapshot_date LIKE ? OR snapshot_date = ?
  ) WHERE position = 1 AND snapshot_date LIKE ?`

const FIRST_READY_ACHIEVEMENT_SQL = `SELECT snapshot_date, steam_app_id, achievement_unlocked FROM (
    SELECT steam_app_id, snapshot_date, achievement_unlocked,
      ROW_NUMBER() OVER (PARTITION BY steam_app_id ORDER BY snapshot_date) AS position
    FROM game_daily_snapshots
    WHERE (snapshot_date LIKE ? OR snapshot_date = ?) AND achievement_status='ready' AND achievement_unlocked IS NOT NULL
  ) WHERE position = 1 AND snapshot_date LIKE ?`

test('a game first seen mid-month starts from zero and credits the previous sample day', async () => {
  const db = await freshDatabase()
  sample(db, '2026-12-18', 1, 'Old', 100)
  sample(db, '2026-12-19', 1, 'Old', 100)
  sample(db, '2026-12-20', 1, 'Old', 100)
  // 新游戏 12-19 第一次出现：当时成就还没抓到（pending），12-20 才是 ready
  db.prepare(`INSERT INTO game_daily_snapshots
    (snapshot_date, steam_app_id, name, playtime_minutes, playtime_recent_minutes, achievement_status)
    VALUES (?, ?, ?, ?, ?, 'pending')`).run('2026-12-19', 9, '这是谐音梗', 30, 0)
  db.prepare(`INSERT INTO game_daily_snapshots
    (snapshot_date, steam_app_id, name, playtime_minutes, playtime_recent_minutes, achievement_status, achievement_unlocked)
    VALUES (?, ?, ?, ?, ?, 'ready', ?)`).run('2026-12-20', 9, '这是谐音梗', 96, 0, 45)

  const firstDate = '2026-12-18'
  const firstGameIds = new Set(db.prepare('SELECT steam_app_id FROM game_daily_snapshots WHERE snapshot_date = ?')
    .all<{ steam_app_id: number }>(firstDate).map(row => Number(row.steam_app_id)))
  const sampleDates = ['2026-12-18', '2026-12-19', '2026-12-20']
  const previous = new Map(sampleDates.map((date, index) => [date, index > 0 ? sampleDates[index - 1] : null]))

  const playRows = db.prepare(FIRST_APPEARANCE_SQL).all<{ snapshot_date: string; steam_app_id: number; playtime_minutes: number }>(
    '2026-12-%', '2026-11-30', '2026-12-%',
  ).filter(row => !firstGameIds.has(Number(row.steam_app_id)))
  assert.deepEqual(
    playRows.map(row => `${row.steam_app_id}@${row.snapshot_date}:${row.playtime_minutes}`),
    ['9@2026-12-19:30'],
    '月初已有的不算新游戏；首次出现的时长从 0 起算',
  )
  assert.equal(previous.get('2026-12-19'), '2026-12-18', '首次出现的时长归到上一个采样日')

  const achRows = db.prepare(FIRST_READY_ACHIEVEMENT_SQL).all<{ snapshot_date: string; steam_app_id: number; achievement_unlocked: number }>(
    '2026-12-%', '2026-11-30', '2026-12-%',
  ).filter(row => !firstGameIds.has(Number(row.steam_app_id)))
  assert.deepEqual(
    achRows.map(row => `${row.steam_app_id}@${row.snapshot_date}:${row.achievement_unlocked}`),
    ['9@2026-12-20:45'],
    '第一次出现那行不是 ready 时，取第一条 ready 的成就记录从 0 起算',
  )
  assert.equal(previous.get('2026-12-20'), '2026-12-19')
  db.close()
})
