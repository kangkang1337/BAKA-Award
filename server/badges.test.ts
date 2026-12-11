import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

const migration = async (name: string) =>
  readFile(new URL(`../worker/steam-library/migrations/${name}`, import.meta.url), 'utf8')

async function freshDatabase() {
  const db = new DatabaseSync(':memory:')
  for (const name of ['0001_library.sql', '0002_daily_snapshots.sql', '0003_retention_indexes.sql', '0004_badges.sql', '0005_badge_error.sql']) {
    db.exec(await migration(name))
  }
  return db
}

/** 与 worker/steam-library/src/workflow.ts 的 syncBadges 保持一致的写入语句 */
const STATE_UPSERT = `INSERT OR REPLACE INTO steam_badge_state
  (singleton_id, player_xp, player_level, xp_needed, badge_count, synced_at, last_error)
  VALUES (1, ?, ?, ?, ?, ?, NULL)`
const BADGE_INSERT = `INSERT INTO steam_badges (badgeid, level, xp, scarcity, completion_time, synced_at)
  VALUES (?, ?, ?, ?, ?, ?)`

test('the badge schema applies cleanly on top of the existing tables', async () => {
  const db = await freshDatabase()
  const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type='table'`)
    .all<{ name: string }>().map((row) => row.name)
  assert.ok(tables.includes('steam_badges'))
  assert.ok(tables.includes('steam_badge_state'))

  const state = db.prepare('SELECT * FROM steam_badge_state WHERE singleton_id=1').get<Record<string, unknown>>()
  assert.equal(state?.synced_at, '1970-01-01T00:00:00.000Z')
  assert.ok('last_error' in (state ?? {}), '0005 应该加上了 last_error 列')
  db.close()
})

test('the badge write path updates the state row', async () => {
  const db = await freshDatabase()

  // 模拟一次同步：清空明细、写入两条、覆盖状态行
  db.prepare('DELETE FROM steam_badges').run()
  db.prepare(BADGE_INSERT).run(413150, 5, 500, null, null, '2026-12-11T12:00:00.000Z')
  db.prepare(BADGE_INSERT).run(1, 2, 100, 12000, '2012-11-08T00:00:00.000Z', '2026-12-11T12:00:00.000Z')
  db.prepare(STATE_UPSERT).run(2400, 42, 600, 2, '2026-12-11T12:00:00.000Z')

  const state = db.prepare('SELECT * FROM steam_badge_state WHERE singleton_id=1').get<Record<string, unknown>>()
  assert.equal(state?.synced_at, '2026-12-11T12:00:00.000Z', '状态行必须被更新')
  assert.equal(state?.player_level, 42)
  assert.equal(state?.badge_count, 2)
  assert.equal(state?.last_error, null, '成功后要清空错误')

  const count = db.prepare('SELECT COUNT(*) AS count FROM steam_badges').get<{ count: number }>()?.count
  assert.equal(count, 2)
  db.close()
})

test('the state upsert can be repeated without breaking the singleton constraint', async () => {
  const db = await freshDatabase()
  db.prepare(STATE_UPSERT).run(100, 1, 10, 0, '2026-12-11T00:00:00.000Z')
  db.prepare(STATE_UPSERT).run(200, 2, 20, 1, '2026-12-12T00:00:00.000Z')
  const rows = db.prepare('SELECT player_level, synced_at FROM steam_badge_state').all<{ player_level: number; synced_at: string }>()
  assert.equal(rows.length, 1, 'singleton 只能有一行')
  assert.equal(rows[0]?.player_level, 2)
  db.close()
})
