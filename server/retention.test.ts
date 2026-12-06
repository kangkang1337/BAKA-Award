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
  db.exec(await migration('0003_retention_indexes.sql'))
  return db
}

const DAY = 86_400_000
const daysAgo = (days: number) => new Date(Date.now() - days * DAY).toISOString()

/**
 * 与 worker/steam-library/src/workflow.ts 的 pruneOldRuns 保持一致的清理语句。
 * 保留期 30 天，且 library_state 指向的批次永不删除。
 */
const PRUNE = [
  `DELETE FROM steam_games WHERE sync_id IN (SELECT id FROM sync_runs WHERE started_at < ? AND id != ?)`,
  `DELETE FROM library_snapshots WHERE sync_id IN (SELECT id FROM sync_runs WHERE started_at < ? AND id != ?)`,
  `DELETE FROM game_playtime_snapshots WHERE sync_id IN (SELECT id FROM sync_runs WHERE started_at < ? AND id != ?)`,
  `DELETE FROM game_achievement_snapshots WHERE sync_id IN (SELECT id FROM sync_runs WHERE started_at < ? AND id != ?)`,
  `DELETE FROM sync_runs WHERE started_at < ? AND id != ?`,
]

test('the started_at index exists so newest-run lookups do not scan the table', async () => {
  const db = await freshDatabase()
  const indexes = db.prepare(`SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='sync_runs'`)
    .all<{ name: string }>().map((row) => row.name)
  assert.ok(indexes.includes('sync_runs_by_started_at'))
  db.close()
})

test('pruning drops expired runs and their rows but keeps the published one', async () => {
  const db = await freshDatabase()
  const insertRun = db.prepare('INSERT INTO sync_runs (id, status, current_stage, started_at) VALUES (?, ?, ?, ?)')
  insertRun.run('published-old', 'succeeded', 'complete', daysAgo(40))
  insertRun.run('idle-old', 'succeeded', 'complete', daysAgo(40))
  insertRun.run('fresh', 'succeeded', 'complete', daysAgo(1))

  const insertGame = db.prepare(`INSERT INTO steam_games
    (sync_id, steam_app_id, name, playtime_minutes, playtime_recent_minutes, achievement_status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
  insertGame.run('published-old', 1, 'Published', 100, 0, 'ready', 'x', 'x')
  insertGame.run('idle-old', 2, 'Idle', 50, 0, 'ready', 'x', 'x')
  insertGame.run('fresh', 1, 'Published', 120, 0, 'ready', 'x', 'x')

  db.prepare(`INSERT INTO library_snapshots (sync_id, captured_at, game_count) VALUES (?, ?, ?)`)
    .run('idle-old', daysAgo(40), 1)

  // published 指针刻意指向一个很旧的批次：它必须活下来
  db.prepare('UPDATE library_state SET last_successful_run_id=?, updated_at=? WHERE singleton_id=1')
    .run('published-old', '2026-01-01T00:00:00.000Z')

  const cutoff = daysAgo(30)
  const keep = 'published-old'
  for (const sql of PRUNE) db.prepare(sql).run(cutoff, keep)

  const runs = db.prepare('SELECT id FROM sync_runs ORDER BY id').all<{ id: string }>().map((row) => row.id)
  assert.deepEqual(runs, ['fresh', 'published-old'], '过期的普通批次被删，正在发布的旧批次保留')

  const games = db.prepare('SELECT sync_id, steam_app_id FROM steam_games ORDER BY sync_id, steam_app_id')
    .all<{ sync_id: string; steam_app_id: number }>()
  assert.deepEqual(games.map((row) => `${row.sync_id}:${row.steam_app_id}`), ['fresh:1', 'published-old:1'])

  const snapshots = db.prepare('SELECT sync_id FROM library_snapshots').all<{ sync_id: string }>()
  assert.equal(snapshots.length, 0)
  db.close()
})

test('daily samples are never pruned by the retention job', async () => {
  const db = await freshDatabase()
  db.prepare(`INSERT INTO library_daily_snapshots (snapshot_date, captured_at, sync_id, game_count, total_playtime_minutes)
    VALUES (?, ?, ?, ?, ?)`).run('2026-01-01', '2026-01-01T02:00:00.000Z', 'long-gone', 10, 500)
  db.prepare(`INSERT INTO game_daily_snapshots
    (snapshot_date, steam_app_id, name, playtime_minutes, playtime_recent_minutes, achievement_status)
    VALUES (?, ?, ?, ?, ?, ?)`).run('2026-01-01', 1, 'Old', 10, 0, 'ready')

  const cutoff = daysAgo(30)
  for (const sql of PRUNE) db.prepare(sql).run(cutoff, 'keep')

  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM library_daily_snapshots').get<{ count: number }>()?.count, 1)
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM game_daily_snapshots').get<{ count: number }>()?.count, 1)
  db.close()
})
