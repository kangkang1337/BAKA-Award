/**
 * 刷新队列策略：判断哪些记录需要重新向 Steam 请求。
 *
 * 单独抽出来有两个原因：
 * 1. 这些判断是之前两次线上事故的直接原因（失败记录每轮重新入队，占满按游玩时长排序的名额）；
 * 2. 它们不依赖 Cloudflare 运行时，可以直接在 node:test 里回归验证。
 */

export const PRICE_REFRESH_MS = 30 * 86_400_000
export const ACHIEVEMENT_REFRESH_MS = 7 * 86_400_000
/** 失败项的退避窗口：没有它，高时长的失败记录会每轮占满名额，低时长游戏永远排不上。 */
export const RETRY_BACKOFF_MS = 4 * 60 * 60_000

export interface RefreshableRow {
  price_status: string
  price_checked_at: string | null
  achievement_status: string
  achievement_updated_at: string | null
}

function age(value: string | null, now: number) {
  const at = Date.parse(value ?? '')
  return Number.isFinite(at) ? now - at : Number.POSITIVE_INFINITY
}

/** 价格：有值时 30 天复查；失败 4 小时重试；Steam 明确说没价（unknown）的 30 天再看一次。 */
export function priceNeedsRefresh(row: RefreshableRow | undefined, now = Date.now()) {
  if (!row) return true
  const waited = age(row.price_checked_at, now)
  switch (row.price_status) {
    case 'ready':
    case 'free':
    case 'stale':
      return waited >= PRICE_REFRESH_MS
    case 'unknown':
      // 下架、合集包、未发售这类游戏本来就没有标价，4 小时重试只是空转
      return waited >= PRICE_REFRESH_MS
    default:
      return waited >= RETRY_BACKOFF_MS
  }
}

/**
 * 成就：settled 状态 7 天复查；failed / pending 按退避窗口重试。
 *
 * - `playable` 为 false：这款游戏没有任何游玩记录，Steam 不会给出玩家成就数据，
 *   请求它只会白占名额（库里 488 款有 331 款属于这种情况）。
 * - `firstPlayed` 为 true：**首次**从「没有游玩记录」变成「有」，立刻抓一次，
 *   否则这款游戏会带着 unavailable 状态等满 7 天窗口。
 *   注意不能用「时长有变化」代替这个判断——玩家连续玩同一款游戏时，
 *   每次同步时长都在变，那样会退化成每 10 分钟请求一次。
 * - `active` 为 true：近两周有游玩，按 4 小时复查；其余按键 7 天。
 */
export function achievementNeedsRefresh(
  row: RefreshableRow | undefined,
  now = Date.now(),
  playable = true,
  firstPlayed = false,
  active = false,
) {
  if (!playable) return false
  if (firstPlayed) return true
  if (!row) return true
  const settled = ['ready', 'unsupported', 'unavailable'].includes(row.achievement_status)
  if (!settled) return age(row.achievement_updated_at, now) >= RETRY_BACKOFF_MS
  // 近两周在玩的游戏最可能解锁新成就，按 4 小时复查；其余保持 7 天
  return age(row.achievement_updated_at, now) >= (active ? RETRY_BACKOFF_MS : ACHIEVEMENT_REFRESH_MS)
}

/**
 * 库内容没变时，名称与游玩数据仍然要跟进；只在真正变化时写入，
 * 避免把每轮的写入量推回到「整库 488 行」。
 */
export function ownedFieldsChanged(
  previous: { name: string; last_played_at: string | null; playtime_minutes: number; playtime_recent_minutes: number },
  current: { name: string; lastPlayedAt: string | null; playtimeMinutes: number; recentMinutes: number },
) {
  return previous.name !== current.name
    || previous.last_played_at !== current.lastPlayedAt
    || previous.playtime_minutes !== current.playtimeMinutes
    || previous.playtime_recent_minutes !== current.recentMinutes
}
