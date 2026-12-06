import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ACHIEVEMENT_REFRESH_MS,
  achievementNeedsRefresh,
  ownedFieldsChanged,
  PRICE_REFRESH_MS,
  priceNeedsRefresh,
  RETRY_BACKOFF_MS,
} from '../worker/steam-library/src/queue-policy.ts'

const now = Date.parse('2026-12-04T12:00:00.000Z')
const ago = (ms: number) => new Date(now - ms).toISOString()

const row = (over: Record<string, unknown> = {}) => ({
  price_status: 'ready',
  price_checked_at: ago(86_400_000),
  achievement_status: 'ready',
  achievement_updated_at: ago(86_400_000),
  ...over,
})

test('a record that was never fetched is queued', () => {
  assert.equal(priceNeedsRefresh(undefined, now), true)
  assert.equal(achievementNeedsRefresh(undefined, now), true)
})

test('fresh prices and achievements stay out of the queue', () => {
  assert.equal(priceNeedsRefresh(row(), now), false)
  assert.equal(achievementNeedsRefresh(row(), now), false)
})

test('prices are revisited after the 30 day window', () => {
  assert.equal(priceNeedsRefresh(row({ price_checked_at: ago(PRICE_REFRESH_MS - 1000) }), now), false)
  assert.equal(priceNeedsRefresh(row({ price_checked_at: ago(PRICE_REFRESH_MS + 1000) }), now), true)
})

test('achievements are revisited after the 7 day window', () => {
  assert.equal(achievementNeedsRefresh(row({ achievement_updated_at: ago(ACHIEVEMENT_REFRESH_MS - 1000) }), now), false)
  assert.equal(achievementNeedsRefresh(row({ achievement_updated_at: ago(ACHIEVEMENT_REFRESH_MS + 1000) }), now), true)
})

test('a failed price backs off instead of reclaiming its slot every run', () => {
  const failed = row({ price_status: 'failed', price_checked_at: ago(60_000) })
  assert.equal(priceNeedsRefresh(failed, now), false, '刚失败的一轮不应再次入选')
  assert.equal(priceNeedsRefresh({ ...failed, price_checked_at: ago(RETRY_BACKOFF_MS + 1000) }, now), true)
})

test('a game Steam has no price for is not retried every few hours', () => {
  const unknown = row({ price_status: 'unknown', price_checked_at: ago(60_000) })
  assert.equal(priceNeedsRefresh(unknown, now), false)
  assert.equal(priceNeedsRefresh({ ...unknown, price_checked_at: ago(RETRY_BACKOFF_MS + 1000) }, now), false, 'unknown 是「没有标价」，不是「请求失败」，不该按 4 小时退避')
  assert.equal(priceNeedsRefresh({ ...unknown, price_checked_at: ago(PRICE_REFRESH_MS + 1000) }, now), true)
})

test('first time a game gets a playtime, its achievements are queued immediately', () => {
  const marked = row({ achievement_status: 'unavailable', achievement_updated_at: ago(60_000) })
  assert.equal(achievementNeedsRefresh(marked, now, true, false), false, '刚标记过的仍按窗口')
  assert.equal(achievementNeedsRefresh(marked, now, true, true), true, '首次开始玩应立即补一次成就')
})

test('continuing to play a game does not bypass the 4 hour window', () => {
  // 玩家连续游玩时每轮同步时长都在变，但 firstPlayed 只在 0 → >0 时为真
  const playing = row({ achievement_status: 'ready', achievement_updated_at: ago(30 * 60_000) })
  assert.equal(achievementNeedsRefresh(playing, now, true, false, true), false, '已有记录不该每 10 分钟请求一次')
  assert.equal(achievementNeedsRefresh({ ...playing, achievement_updated_at: ago(RETRY_BACKOFF_MS + 1000) }, now, true, false, true), true)
})

test('a game played in the last two weeks is revisited sooner than every 7 days', () => {
  const marked = row({ achievement_status: 'unavailable', achievement_updated_at: ago(RETRY_BACKOFF_MS + 1000) })
  assert.equal(achievementNeedsRefresh(marked, now, true, false, false), false, '不活跃的游戏仍按 7 天窗口')
  assert.equal(achievementNeedsRefresh(marked, now, true, false, true), true, '近两周在玩的 4 小时后复查')
})

test('a game with no playtime is never queued for achievements', () => {
  const unplayed = row({ achievement_status: 'failed', achievement_updated_at: null })
  assert.equal(achievementNeedsRefresh(unplayed, now, false), false, '没玩过的游戏没有玩家成就数据，请求它只会白占名额')
  assert.equal(achievementNeedsRefresh(unplayed, now, true), true)
  assert.equal(achievementNeedsRefresh(row(), now, false), false, '已完成的记录同样不需要重复请求')
})

test('a failed achievement backs off instead of reclaiming its slot every run', () => {
  const failed = row({ achievement_status: 'failed', achievement_updated_at: ago(60_000) })
  assert.equal(achievementNeedsRefresh(failed, now), false)
  assert.equal(achievementNeedsRefresh({ ...failed, achievement_updated_at: ago(RETRY_BACKOFF_MS + 1000) }, now), true)
})

test('a failed achievement without any attempt time is retried immediately', () => {
  const never = row({ achievement_status: 'failed', achievement_updated_at: null })
  assert.equal(achievementNeedsRefresh(never, now), true)
})

test('settled states keep the normal window, not the retry window', () => {
  const unsupported = row({ achievement_status: 'unsupported', achievement_updated_at: ago(RETRY_BACKOFF_MS + 1000) })
  assert.equal(achievementNeedsRefresh(unsupported, now), false, '无成就的游戏不该 4 小时就重试一次')
})

test('in-place updates detect every field that must follow Steam', () => {
  const previous = { name: 'Portal 2', last_played_at: '2026-11-20T10:00:00.000Z', playtime_minutes: 100, playtime_recent_minutes: 0 }
  const current = { name: 'Portal 2', lastPlayedAt: '2026-11-20T10:00:00.000Z', playtimeMinutes: 100, recentMinutes: 0 }
  assert.equal(ownedFieldsChanged(previous, current), false)

  assert.equal(ownedFieldsChanged(previous, { ...current, playtimeMinutes: 130 }), true)
  assert.equal(ownedFieldsChanged(previous, { ...current, recentMinutes: 30 }), true)
  assert.equal(ownedFieldsChanged(previous, { ...current, lastPlayedAt: '2026-12-01T00:00:00.000Z' }), true)
  assert.equal(ownedFieldsChanged(previous, { ...current, name: 'Portal 2 (Renamed)' }), true)
})
