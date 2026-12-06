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

test('daily snapshot tables are created alongside the existing schema', async () => {
  const db = await freshDatabase()
  const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type='table'`)
    .all<{ name: string }>().map((row) => row.name)
  assert.ok(tables.includes('library_daily_snapshots'))
  assert.ok(tables.includes('game_daily_snapshots'))
  db.close()
})

test('one snapshot per day: repeating the same date is ignored', async () => {
  const db = await freshDatabase()
  const insert = db.prepare(`INSERT OR IGNORE INTO library_daily_snapshots
    (snapshot_date, captured_at, sync_id, game_count, total_playtime_minutes) VALUES (?, ?, ?, ?, ?)`)
  insert.run('2026-12-06', '2026-12-06T02:00:00.000Z', 'run-a', 488, 123456)
  // 同一天第二次同步不应该覆盖第一次的采样
  insert.run('2026-12-06', '2026-12-06T09:30:00.000Z', 'run-b', 490, 124000)

  const rows = db.prepare('SELECT * FROM library_daily_snapshots').all<Record<string, unknown>>()
  assert.equal(rows.length, 1)
  assert.equal(rows[0]!.sync_id, 'run-a')
  assert.equal(rows[0]!.game_count, 488)
  db.close()
})

test('the daily copy pulls published rows verbatim', async () => {
  const db = await freshDatabase()
  db.prepare('INSERT INTO sync_runs (id, status, current_stage, started_at) VALUES (?, ?, ?, ?)')
    .run('r1', 'succeeded', 'complete', '2026-12-06T00:00:00.000Z')
  const insertGame = db.prepare(`INSERT INTO steam_games
    (sync_id, steam_app_id, name, playtime_minutes, playtime_recent_minutes, achievement_status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
  insertGame.run('r1', 730, 'Counter-Strike 2', 10861, 0, 'ready', 'x', 'x')
  insertGame.run('r1', 620, 'Portal 2', 1200, 30, 'unavailable', 'x', 'x')

  db.prepare(`INSERT OR REPLACE INTO game_daily_snapshots
    (snapshot_date, steam_app_id, name, playtime_minutes, playtime_recent_minutes,
     last_played_at, achievement_unlocked, achievement_total, achievement_status)
    SELECT ?, steam_app_id, name, playtime_minutes, playtime_recent_minutes,
           last_played_at, achievement_unlocked, achievement_total, achievement_status
    FROM steam_games WHERE sync_id=?`).run('2026-12-06', 'r1')

  const rows = db.prepare('SELECT steam_app_id, name, playtime_minutes, achievement_status FROM game_daily_snapshots ORDER BY steam_app_id')
    .all<{ steam_app_id: number; name: string; playtime_minutes: number; achievement_status: string }>()
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.map((row) => row.playtime_minutes), [1200, 10861])
  assert.equal(rows[1]!.achievement_status, 'ready')
  db.close()
})

test('game samples are keyed by date and app id', async () => {
  const db = await freshDatabase()
  const insert = db.prepare(`INSERT OR REPLACE INTO game_daily_snapshots
    (snapshot_date, steam_app_id, name, playtime_minutes, playtime_recent_minutes,
     last_played_at, achievement_unlocked, achievement_total, achievement_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  insert.run('2026-12-06', 730, 'Counter-Strike 2', 10861, 0, null, 1, 1, 'ready')
  insert.run('2026-12-07', 730, 'Counter-Strike 2', 10920, 30, '2026-12-07T01:00:00.000Z', 2, 2, 'ready')
  insert.run('2026-12-07', 620, 'Portal 2', 1200, 0, null, null, 51, 'unavailable')

  const delta = db.prepare(`SELECT snapshot_date, playtime_minutes FROM game_daily_snapshots
    WHERE steam_app_id = ? ORDER BY snapshot_date`).all<{ snapshot_date: string; playtime_minutes: number }>(730)
  assert.deepEqual(delta.map((row) => row.playtime_minutes), [10861, 10920])

  const unavailable = db.prepare(`SELECT achievement_status FROM game_daily_snapshots
    WHERE steam_app_id = ? AND snapshot_date = ?`).get<{ achievement_status: string }>(620, '2026-12-07')
  assert.equal(unavailable?.achievement_status, 'unavailable')
  db.close()
})
