import { WorkflowEntrypoint } from 'cloudflare:workers'
import type { AchievementResult, D1PreparedStatement, Env, OwnedGame, PriceResult, StagedGame, WorkflowEvent, WorkflowStep } from './types'
import { achievementNeedsRefresh, ownedFieldsChanged, priceNeedsRefresh } from './queue-policy'
import { getAchievementProgress, getBadges, getExchangeRate, getOwnedGames, getStoreEstimate, resetSteamRequestState, steamRequestsBlocked, SteamFailure } from './steam'

interface PreviousGameRow {
  steam_app_id: number
  name: string
  last_played_at: string | null
  playtime_minutes: number
  playtime_recent_minutes: number
  header_image: string | null
  achievement_unlocked: number | null
  achievement_total: number | null
  achievement_status: 'ready' | 'unsupported' | 'unavailable' | 'failed' | 'pending'
  achievement_updated_at: string | null
  achievement_completed_at: string | null
  price_status: PriceResult['status']
  price_region: PriceResult['region']
  price_currency: PriceResult['currency']
  price_initial: number | null
  price_final: number | null
  price_exchange_rate: number | null
  price_exchange_rate_at: string | null
  price_checked_at: string | null
}

interface SchemaCacheRow {
  steam_app_id: number
  achievement_total: number | null
  status: 'ready' | 'unsupported' | 'failed'
  last_checked_at: string
}

function prepared(env: Env, sql: string, values: unknown[]) {
  return env.DB.prepare(sql).bind(...values)
}

async function updateProgress(env: Env, runId: string, stage: string, current: number, total: number) {
  const now = new Date().toISOString()
  const results = await env.DB.batch([
    env.DB.prepare(`UPDATE sync_runs SET status='running', current_stage=?, progress_current=?, progress_total=? WHERE id=?
      AND EXISTS (SELECT 1 FROM sync_lock WHERE singleton_id=1 AND run_id=?)`)
      .bind(stage, current, total, runId, runId),
    env.DB.prepare(`UPDATE sync_lock SET locked_at=? WHERE singleton_id=1 AND run_id=?`).bind(now, runId),
  ])
  if (!results[1]?.meta?.changes) throw new SteamFailure('sync-lock-lost')
}

function normalizeOwned(games: OwnedGame[]): StagedGame[] {
  return games.map(game => ({
    appId: game.appid,
    name: game.name,
    // 旧路径在 cdn.* 上对绝大多数游戏有效；新应用（如 PEAK）只有 store_item_assets 的哈希地址，
    // 而那条地址必须由商店接口回写，所以这里先给命中率最高的地址，避免整库 404。
    headerImage: `https://cdn.cloudflare.steamstatic.com/steam/apps/${game.appid}/header.jpg`,
    lastPlayedAt: game.rtime_last_played > 0 ? new Date(game.rtime_last_played * 1000).toISOString() : null,
    playtimeMinutes: game.playtime_forever,
    recentMinutes: game.playtime_2weeks,
  }))
}

function chunk<T>(items: T[], size: number) {
  const result: T[][] = []
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size))
  return result
}

async function mapLimit<T, R>(items: T[], limit: number, callback: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      results[index] = await callback(items[index], index)
    }
  })
  await Promise.all(workers)
  return results
}

function cacheFor(cache: SchemaCacheRow[], appId: number) {
  const item = cache.find(row => Number(row.steam_app_id) === appId)
  return item ? { total: item.achievement_total, status: item.status, checkedAt: item.last_checked_at } : null
}

async function loadSchemaCache(env: Env, appIds: number[]) {
  if (!appIds.length) return [] as SchemaCacheRow[]
  const marks = appIds.map(() => '?').join(',')
  const result = await env.DB.prepare(`SELECT steam_app_id, achievement_total, status, last_checked_at FROM game_achievement_schema_cache WHERE steam_app_id IN (${marks})`)
    .bind(...appIds).all<SchemaCacheRow>()
  return result.results ?? []
}

async function loadPreviousGames(env: Env, appIds: number[]) {
  if (!appIds.length) return [] as PreviousGameRow[]
  const pointer = await env.DB.prepare('SELECT last_successful_run_id FROM library_state WHERE singleton_id=1')
    .first<{ last_successful_run_id: string | null }>()
  if (!pointer?.last_successful_run_id) return [] as PreviousGameRow[]
  const marks = appIds.map(() => '?').join(',')
  const result = await env.DB.prepare(`SELECT steam_app_id, header_image, achievement_unlocked, achievement_total, achievement_status, achievement_updated_at,
      achievement_completed_at,
      price_status, price_region, price_currency, price_initial, price_final, price_exchange_rate,
      price_exchange_rate_at, price_checked_at
    FROM steam_games WHERE sync_id=? AND steam_app_id IN (${marks})`)
    .bind(pointer.last_successful_run_id, ...appIds).all<PreviousGameRow>()
  return result.results ?? []
}

function previousFor(rows: PreviousGameRow[], appId: number) {
  return rows.find(row => Number(row.steam_app_id) === appId)
}

function priceFromPrevious(row: PreviousGameRow, status: PriceResult['status'] = row.price_status, headerImage = row.header_image): PriceResult {
  return {
    status,
    region: row.price_region,
    currency: row.price_currency,
    initial: row.price_initial,
    final: row.price_final,
    headerImage: headerImage ?? row.header_image,
    exchangeRate: row.price_exchange_rate,
    exchangeRateAt: row.price_exchange_rate_at,
    checkedAt: row.price_checked_at,
  }
}

function hasOldPrice(row: PreviousGameRow | undefined): row is PreviousGameRow {
  return Boolean(row && ['ready', 'free', 'stale'].includes(row.price_status) && row.price_initial !== null)
}

function dateIsFresh(value: string | null, days: number) {
  if (!value) return false
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) && Date.now() - timestamp < days * 86_400_000
}

function hasStableStoreHeader(value: string | null, appId: number) {
  if (!value) return false
  try {
    const url = new URL(value)
    const hostAllowed = ['shared.steamstatic.com', 'shared.fastly.steamstatic.com', 'shared.cloudflare.steamstatic.com', 'shared.akamai.steamstatic.com', 'cdn.cloudflare.steamstatic.com', 'cdn.akamai.steamstatic.com'].includes(url.hostname)
    const itemPath = new RegExp(`^/store_item_assets/steam/apps/${appId}/[a-f0-9]{40}/header(?:_[^/]+)?\\.jpg$`, 'i').test(url.pathname)
    const legacyPath = url.pathname === `/steam/apps/${appId}/header.jpg`
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && hostAllowed && (itemPath || legacyPath)
  } catch {
    return false
  }
}

async function readLatestExchangeRate(env: Env) {
  return env.DB.prepare(`SELECT rate, fetched_at FROM exchange_rates WHERE base_currency='USD' AND quote_currency='CNY' ORDER BY fetched_at DESC LIMIT 1`)
    .first<{ rate: number; fetched_at: string }>()
}

async function resolveExchangeRate(env: Env) {
  const current = await getExchangeRate()
  if (current) {
    await env.DB.prepare(`INSERT INTO exchange_rates (base_currency, quote_currency, rate, fetched_at, source) VALUES ('USD','CNY',?,?,?)`)
      .bind(current.rate, current.fetchedAt, current.source).run()
    return { rate: current.rate, fetchedAt: current.fetchedAt }
  }
  const previous = await readLatestExchangeRate(env)
  return previous ? { rate: Number(previous.rate), fetchedAt: previous.fetched_at } : null
}

async function writeOwnedGroup(env: Env, runId: string, group: StagedGame[], capturedAt: string, completed: number, total: number) {
  const statements: D1PreparedStatement[] = []
  for (const game of group) {
    statements.push(prepared(env, `INSERT OR IGNORE INTO steam_games
      (sync_id, steam_app_id, name, header_image, last_played_at, playtime_minutes, playtime_recent_minutes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    , [runId, game.appId, game.name, game.headerImage, game.lastPlayedAt, game.playtimeMinutes, game.recentMinutes, capturedAt, capturedAt]))
    statements.push(prepared(env, `INSERT OR IGNORE INTO game_playtime_snapshots (sync_id, steam_app_id, captured_at, playtime_minutes) VALUES (?, ?, ?, ?)`
    , [runId, game.appId, capturedAt, game.playtimeMinutes]))
    statements.push(prepared(env, 'INSERT OR IGNORE INTO library_snapshot_games (sync_id, steam_app_id) VALUES (?, ?)', [runId, game.appId]))
  }
  if (statements.length) await env.DB.batch(statements)
  await updateProgress(env, runId, 'playtime', completed, total)
}

function achievementStatements(env: Env, runId: string, syncId: string, game: StagedGame, result: AchievementResult, previous: PreviousGameRow | undefined, capturedAt: string, writeSnapshot: boolean) {
  const unlocked = result.status === 'ready' ? result.unlocked : ['failed', 'unavailable'].includes(result.status) ? previous?.achievement_unlocked ?? null : null
  const total = ['failed', 'unavailable'].includes(result.status) ? result.total ?? previous?.achievement_total ?? null : result.total
  // 失败也记下「本次尝试时间」，否则退避窗口算不出来，失败记录会一直插队；
  // 成功时用这次请求的时间，unsupported 没有进度但也要标记已处理。
  const updatedAt = ['failed', 'unavailable'].includes(result.status) ? capturedAt : result.updatedAt
  // 达成时间只在本次拿到 ready 且确实全成就时写，否则保留上一次已知的值
  const completedAt = result.status === 'ready' ? result.completedAt ?? null : previous?.achievement_completed_at ?? null
  const statements: D1PreparedStatement[] = [prepared(env, `UPDATE steam_games SET
    achievement_unlocked=?, achievement_total=?, achievement_status=?, achievement_updated_at=?,
    achievement_completed_at=?, updated_at=?
    WHERE sync_id=? AND steam_app_id=? AND EXISTS (SELECT 1 FROM sync_lock WHERE singleton_id=1 AND run_id=?)`,
  [unlocked, total, result.status, updatedAt, completedAt, capturedAt, syncId, game.appId, runId])]
  if (result.schemaStatus && result.schemaCheckedAt) {
    const cacheStatus = result.schemaStatus === 'unsupported' ? 'unsupported' : result.schemaStatus
    statements.push(prepared(env, `INSERT INTO game_achievement_schema_cache (steam_app_id, achievement_total, status, last_checked_at)
      VALUES (?, ?, ?, ?) ON CONFLICT(steam_app_id) DO UPDATE SET
      achievement_total=excluded.achievement_total, status=excluded.status, last_checked_at=excluded.last_checked_at`,
    [game.appId, result.total, cacheStatus, result.schemaCheckedAt]))
  }
  if (writeSnapshot && result.status === 'ready' && result.unlocked !== null && result.total !== null) {
    statements.push(prepared(env, `INSERT OR REPLACE INTO game_achievement_snapshots
      (sync_id, steam_app_id, captured_at, achievement_unlocked, achievement_total) VALUES (?, ?, ?, ?, ?)`,
    [syncId, game.appId, capturedAt, result.unlocked, result.total]))
  }
  return statements
}

/**
 * 每轮同步的请求预算。Steam 对同一出口 IP 的突发限额实测在 40–50 次请求左右
 * （一次跑完 488 款会在第 44 款之后整段被拒），所以只能拆成多轮：
 * 每轮价格约 30 款、成就约 10 款，配合定时任务自动推进。已完成的项目不会再次入选。
 */
const PRICE_BATCH_SIZE = 30
const ACHIEVEMENT_BATCH_SIZE = 10

/**
 * 库内容没变时，名称与游玩数据仍然必须跟着更新：
 * 不复制快照只是省掉“整库重写”，并不代表这些字段可以停在旧值上，
 * 否则页面上的累计时长、近两周时长、最近游玩时间和排序会一直冻在上一次增删游戏的时候。
 * 只写真正发生变化的行，避免又把每轮的写入量推回 488 行。
 */
function ownedFieldStatements(env: Env, runId: string, syncId: string, games: StagedGame[], previous: Map<number, PreviousGameRow>, capturedAt: string) {
  const statements: D1PreparedStatement[] = []
  for (const game of games) {
    const row = previous.get(game.appId)
    if (!row) continue
    if (!ownedFieldsChanged(row, game)) continue
    statements.push(prepared(env, `UPDATE steam_games SET name=?, last_played_at=?, playtime_minutes=?,
      playtime_recent_minutes=?, updated_at=? WHERE sync_id=? AND steam_app_id=?
      AND EXISTS (SELECT 1 FROM sync_lock WHERE singleton_id=1 AND run_id=?)`,
    [game.name, game.lastPlayedAt, game.playtimeMinutes, game.recentMinutes, capturedAt, syncId, game.appId, runId]))
  }
  return statements
}

/** 一次读出上一版全部记录，用来决定本轮处理哪些、以及库内容是否发生变化。 */
async function loadAllPreviousGames(env: Env) {
  const pointer = await env.DB.prepare('SELECT last_successful_run_id FROM library_state WHERE singleton_id=1')
    .first<{ last_successful_run_id: string | null }>()
  const previousRun = pointer?.last_successful_run_id ?? null
  const map = new Map<number, PreviousGameRow>()
  if (!previousRun) return map
  const result = await env.DB.prepare(`SELECT steam_app_id, name, last_played_at, playtime_minutes,
      playtime_recent_minutes, header_image, achievement_unlocked, achievement_total,
      achievement_status, achievement_updated_at, achievement_completed_at, price_status, price_region, price_currency, price_initial,
      price_final, price_exchange_rate, price_exchange_rate_at, price_checked_at
    FROM steam_games WHERE sync_id=?`).bind(previousRun).all<PreviousGameRow>()
  for (const row of result.results ?? []) map.set(Number(row.steam_app_id), row)
  return map
}

/**
 * 本轮没入选的游戏必须把上一版的值原样抄到新版本行里。
 * 不抄的话它们会停在默认的 pending / unknown，等于把已经拿到的数据抹掉。
 */
function carryOverStatements(env: Env, runId: string, games: StagedGame[], previous: Map<number, PreviousGameRow>, priceHandled: Set<number>, achievementHandled: Set<number>, capturedAt: string) {
  const statements: D1PreparedStatement[] = []
  for (const game of games) {
    const row = previous.get(game.appId)
    if (!row) continue
    if (!achievementHandled.has(game.appId)) {
      statements.push(prepared(env, `UPDATE steam_games SET
        achievement_unlocked=?, achievement_total=?, achievement_status=?, achievement_updated_at=?, achievement_completed_at=?, updated_at=?
        WHERE sync_id=? AND steam_app_id=?`,
      [row.achievement_unlocked, row.achievement_total, row.achievement_status, row.achievement_updated_at, row.achievement_completed_at, capturedAt, runId, game.appId]))
    }
    if (!priceHandled.has(game.appId)) {
      statements.push(prepared(env, `UPDATE steam_games SET
        header_image=COALESCE(?, header_image), price_status=?, price_region=?, price_currency=?, price_initial=?,
        price_final=?, price_exchange_rate=?, price_exchange_rate_at=?, price_checked_at=?, updated_at=?
        WHERE sync_id=? AND steam_app_id=?`,
      [row.header_image, row.price_status, row.price_region, row.price_currency, row.price_initial,
        row.price_final, row.price_exchange_rate, row.price_exchange_rate_at, row.price_checked_at, capturedAt, runId, game.appId]))
    }
  }
  return statements
}

function copyAchievementStatement(env: Env, runId: string, syncId: string, game: StagedGame, row: PreviousGameRow, capturedAt: string) {
  return prepared(env, `UPDATE steam_games SET
    achievement_unlocked=?, achievement_total=?, achievement_status=?, achievement_updated_at=?, achievement_completed_at=?, updated_at=?
    WHERE sync_id=? AND steam_app_id=? AND EXISTS (SELECT 1 FROM sync_lock WHERE singleton_id=1 AND run_id=?)`,
  [row.achievement_unlocked, row.achievement_total, row.achievement_status, row.achievement_updated_at, row.achievement_completed_at, capturedAt, syncId, game.appId, runId])
}

async function updateAchievementGroup(env: Env, runId: string, syncId: string, group: StagedGame[], capturedAt: string, completed: number, total: number, writeSnapshot: boolean) {
  const [cache, previous] = await Promise.all([
    loadSchemaCache(env, group.map(game => game.appId)),
    loadPreviousGames(env, group.map(game => game.appId)),
  ])
  const outcomes = await mapLimit(group, 1, async game => {
    const old = previousFor(previous, game.appId)
    // 是否刷新已经由队列策略（4 小时 / 7 天 / 时长变化）决定，这里只拦熔断。
    // 再按固定 7 天窗口过滤一次，会让刚入队、正该刷新的记录被原样跳过。
    if (steamRequestsBlocked()) return { skipped: true as const, row: old }
    return { skipped: false as const, result: await getAchievementProgress(env, game.appId, cacheFor(cache, game.appId)) }
  })
  const statements = group.flatMap((game, index) => {
    const outcome = outcomes[index]
    if (outcome.skipped) return outcome.row ? [copyAchievementStatement(env, runId, syncId, game, outcome.row, capturedAt)] : []
    return achievementStatements(env, runId, syncId, game, outcome.result, previousFor(previous, game.appId), capturedAt, writeSnapshot)
  })
  for (const statementGroup of chunk(statements, 90)) await env.DB.batch(statementGroup)
  await updateProgress(env, runId, 'achievements', completed, total)
  return outcomes.filter(outcome => !outcome.skipped && outcome.result.status === 'failed').length
}

function priceStatements(env: Env, runId: string, syncId: string, game: StagedGame, price: PriceResult, capturedAt: string) {
  return prepared(env, `UPDATE steam_games SET header_image=COALESCE(?, header_image), price_status=?, price_region=?, price_currency=?, price_initial=?, price_final=?,
    price_exchange_rate=?, price_exchange_rate_at=?, price_checked_at=?, updated_at=? WHERE sync_id=? AND steam_app_id=?
    AND EXISTS (SELECT 1 FROM sync_lock WHERE singleton_id=1 AND run_id=?)`,
  [price.headerImage, price.status, price.region, price.currency, price.initial, price.final, price.exchangeRate, price.exchangeRateAt, price.checkedAt, capturedAt, syncId, game.appId, runId])
}

function failedPrice(): PriceResult {
  return { status: 'failed', region: null, currency: null, initial: null, final: null, headerImage: null, exchangeRate: null, exchangeRateAt: null, checkedAt: null }
}

async function updatePriceGroup(env: Env, runId: string, syncId: string, group: StagedGame[], capturedAt: string, exchange: { rate: number; fetchedAt: string } | null, completed: number, total: number) {
  const previous = await loadPreviousGames(env, group.map(game => game.appId))
  // 已经熔断：整组直接沿用旧数据，不要发请求，也不要标成 failed——那会把「没试过」说成「试过但失败」
  if (steamRequestsBlocked()) {
    const kept = group.map(game => {
      const old = previousFor(previous, game.appId)
      return hasOldPrice(old) ? priceFromPrevious(old) : { ...failedPrice(), status: 'unknown' as const, checkedAt: null }
    })
    await env.DB.batch(group.map((game, index) => priceStatements(env, runId, syncId, game, kept[index], capturedAt)))
    await updateProgress(env, runId, 'prices', completed, total)
    return 0
  }
  const prices = await mapLimit(group, 1, async game => {
    const old = previousFor(previous, game.appId)
    // 30 天内成功取过价且封面已经是稳定地址：直接沿用，不再请求
    if (old && ['ready', 'free'].includes(old.price_status) && dateIsFresh(old.price_checked_at, 30)
      && hasStableStoreHeader(old.header_image, game.appId)) return priceFromPrevious(old)
    try {
      const fresh = await getStoreEstimate(game.appId, exchange)
      // unknown（没有标价）和 failed（请求抖动/限流）都不能把已有的价格清空
      if ((fresh.status === 'unknown' || fresh.status === 'failed') && hasOldPrice(old)) return priceFromPrevious(old, 'stale', fresh.headerImage)
      return fresh
    } catch {
      return hasOldPrice(old) ? priceFromPrevious(old, 'stale') : failedPrice()
    }
  })
  for (const price of prices) {
    // 失败或沿用旧价：把 checkedAt 记成本次尝试时间，退避窗口才算得出来
    if (!['ready', 'free'].includes(price.status)) price.checkedAt = capturedAt
  }
  await env.DB.batch(group.map((game, index) => priceStatements(env, runId, syncId, game, prices[index], capturedAt)))
  await updateProgress(env, runId, 'prices', completed, total)
  return prices.filter(price => ['failed', 'stale', 'unknown'].includes(price.status)).length
}

/** Asia/Shanghai 的日历日期，作为每日采样的唯一键（UTC+8，与时间轴口径一致）。 */
function shanghaiDate(iso: string) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(iso))
}

/**
 * 每个自然日保存一份完整库采样，月报的时长增量只认这两张表。
 *
 * - 汇总与明细放在同一个 D1 batch（单事务）里写，不会留下「汇总成功、明细缺失」的半边数据
 * - 明细用 INSERT ... SELECT 从已经落库的版本行复制，避免把 488 行读进 Worker 内存
 * - 如果汇总已存在但明细行数不足（历史上写坏过），会补写明细而不是直接跳过
 * - 采样时间用实际完成时间，不伪装成午夜
 */
async function recordDailySnapshot(env: Env, runId: string, syncId: string, capturedAt: string) {
  const snapshotDate = shanghaiDate(capturedAt)

  const summary = await env.DB.prepare(`SELECT COUNT(*) AS games, COALESCE(SUM(playtime_minutes), 0) AS minutes
    FROM steam_games WHERE sync_id=?`).bind(syncId).first<{ games: number; minutes: number }>()
  const gameCount = Number(summary?.games ?? 0)
  if (!gameCount) return { recorded: false, snapshotDate, reason: 'no-games' }

  const existing = await env.DB.prepare('SELECT game_count FROM library_daily_snapshots WHERE snapshot_date=?')
    .bind(snapshotDate).first<{ game_count: number }>()
  if (existing) {
    const details = await env.DB.prepare('SELECT COUNT(*) AS count FROM game_daily_snapshots WHERE snapshot_date=?')
      .bind(snapshotDate).first<{ count: number }>()
    if (Number(details?.count ?? 0) >= Number(existing.game_count)) {
      return { recorded: false, snapshotDate, reason: 'already-recorded' }
    }
    // 汇总在、明细不全：继续往下补明细
  }

  await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO library_daily_snapshots
      (snapshot_date, captured_at, sync_id, game_count, total_playtime_minutes) VALUES (?, ?, ?, ?, ?)`)
      .bind(snapshotDate, capturedAt, runId, gameCount, Number(summary?.minutes ?? 0)),
    env.DB.prepare(`INSERT OR REPLACE INTO game_daily_snapshots
      (snapshot_date, steam_app_id, name, playtime_minutes, playtime_recent_minutes,
       last_played_at, achievement_unlocked, achievement_total, achievement_status)
      SELECT ?, steam_app_id, name, playtime_minutes, playtime_recent_minutes,
             last_played_at, achievement_unlocked, achievement_total, achievement_status
      FROM steam_games WHERE sync_id=?`).bind(snapshotDate, syncId),
  ])

  return { recorded: true, snapshotDate, reason: existing ? 'repaired' : 'created' }
}

/**
 * 清理过期批次。每 10 分钟一轮意味着 sync_runs、exchange_rates 每天各涨 144 行，
 * 不清会一直长；而每日采样（game_daily_snapshots）是月报的历史依据，必须保留。
 *
 * 安全边界：正在发布的那一版（library_state 指向的 run）永不删除，哪怕它超过保留期；
 * 关联的游戏行、快照行随批次一起清掉。
 */
const RETENTION_DAYS = 30

async function pruneOldRuns(env: Env, now: string) {
  const cutoff = new Date(Date.parse(now) - RETENTION_DAYS * 86_400_000).toISOString()
  const pointer = await env.DB.prepare('SELECT last_successful_run_id FROM library_state WHERE singleton_id=1')
    .first<{ last_successful_run_id: string | null }>()
  const keep = pointer?.last_successful_run_id ?? ''

  // 先清子表再清父表，不依赖外键级联是否启用
  const results = await env.DB.batch([
    env.DB.prepare(`DELETE FROM steam_games WHERE sync_id IN (
      SELECT id FROM sync_runs WHERE started_at < ? AND id != ?)`).bind(cutoff, keep),
    env.DB.prepare(`DELETE FROM library_snapshots WHERE sync_id IN (
      SELECT id FROM sync_runs WHERE started_at < ? AND id != ?)`).bind(cutoff, keep),
    env.DB.prepare(`DELETE FROM game_playtime_snapshots WHERE sync_id IN (
      SELECT id FROM sync_runs WHERE started_at < ? AND id != ?)`).bind(cutoff, keep),
    env.DB.prepare(`DELETE FROM game_achievement_snapshots WHERE sync_id IN (
      SELECT id FROM sync_runs WHERE started_at < ? AND id != ?)`).bind(cutoff, keep),
    env.DB.prepare('DELETE FROM sync_runs WHERE started_at < ? AND id != ?').bind(cutoff, keep),
    env.DB.prepare('DELETE FROM exchange_rates WHERE fetched_at < ?').bind(cutoff),
    env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').bind(now),
  ])
  return results.map(result => result.meta?.changes ?? 0)
}

/**
 * Steam 徽章：等级、经验，以及每个徽章的等级/稀有度。
 * 变化很慢，24 小时拉一次就够，避免占用 Steam 的请求预算。
 *
 * 整个流程包在一个 try 里，并把「走到了哪一步」写进 last_error：
 * 之前几次失败就是因为写入阶段的异常没人记，页面上只能看到全 0。
 */
/**
 * 逐步回填全成就达成时间。
 * 历史数据没有 achievement_completed_at，一次性补完会瞬间打满 Steam 请求预算，
 * 所以每轮只补几款，剩下的留给后续 cron。
 */
async function backfillCompletionDates(env: Env, limit = 8) {
  const rows = await env.DB.prepare(`SELECT g.steam_app_id
    FROM steam_games g
    JOIN library_state s ON s.singleton_id = 1 AND g.sync_id = s.last_successful_run_id
    WHERE g.achievement_completed_at IS NULL
      AND g.achievement_status = 'ready'
      AND g.achievement_total > 0
      AND g.achievement_unlocked = g.achievement_total
    LIMIT ?`).bind(limit).all<{ steam_app_id: number }>()

  let filled = 0
  for (const row of rows.results ?? []) {
    if (steamRequestsBlocked()) break
    const appId = Number(row.steam_app_id)
    try {
      const result = await getAchievementProgress(env, appId, null, true)
      if (result.status !== 'ready' || !result.completedAt) continue
      await env.DB.prepare(`UPDATE steam_games SET achievement_completed_at=?
        WHERE steam_app_id=? AND sync_id=(SELECT last_successful_run_id FROM library_state WHERE singleton_id=1)`)
        .bind(result.completedAt, appId).run()
      filled += 1
    } catch (error) {
      console.error('backfill-completed-failed', appId, error instanceof Error ? error.message : 'unknown')
    }
  }
  return { examined: (rows.results ?? []).length, filled }
}

async function syncBadges(env: Env, capturedAt: string) {
  const trace = (stage: string) =>
    env.DB.prepare('UPDATE steam_badge_state SET last_error=? WHERE singleton_id=1')
      .bind(stage.slice(0, 300)).run().catch(() => undefined)

  try {
    await trace(`enter:${capturedAt}`)

    const state = await env.DB.prepare('SELECT synced_at FROM steam_badge_state WHERE singleton_id=1')
      .first<{ synced_at: string }>()
    const last = Date.parse(state?.synced_at ?? '')
    // 旧版本写进来的行没有 appId；把它当成数据不完整，忽略 24 小时窗口强制重拉一次
    // 只统计当前版本；旧版本行如果没清理掉，不能算「数据完整」
    const appidCount = await env.DB.prepare(`SELECT COUNT(*) AS c FROM steam_badges
      WHERE appid IS NOT NULL AND version = (SELECT current_version FROM steam_badge_state WHERE singleton_id=1)`)
      .first<{ c: number }>()
    const complete = Number(appidCount?.c ?? 0) > 0
    if (complete && Number.isFinite(last) && Date.now() - last < 24 * 3_600_000) {
      await trace(`skip:fresh:${state?.synced_at}`)
      return { skipped: true }
    }
    if (!complete) await trace('refresh:incomplete')

    const summary = await getBadges(env)
    await trace(`fetched:${summary.badges.length}`)

    // 图标由本地脚本生成静态 JSON（Steam 社区页对 Worker IP 有保护），
    // 这里只同步等级、经验和徽章列表，image_url 不再写

    // 版本化发布：先把新版本整批写入，全部成功后才切换 current_version。
    // 中途失败时旧的 current_version 仍然指向完整数据，访客不会看到残缺列表。
    // Date.now() 在同一毫秒重试时会撞版本号；乘 1000 后加随机尾数避免重试写到同一版本
    const version = Date.now() * 1000 + Math.floor(Math.random() * 1000)
    const statements: D1PreparedStatement[] = []
    for (const badge of summary.badges) {
      statements.push(env.DB.prepare(`INSERT INTO steam_badges
        (version, badgeid, appid, level, xp, scarcity, completion_time, synced_at, image_url)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
        version, badge.badgeId, badge.appId, badge.level, badge.xp, badge.scarcity, badge.completionTime, capturedAt,
        null))
    }
    for (const group of chunk(statements, 90)) await env.DB.batch(group)
    await trace(`details:${summary.badges.length}`)

    // 指针切换：状态行和 current_version 在同一条语句里落定
    await env.DB.prepare(`INSERT OR REPLACE INTO steam_badge_state
      (singleton_id, player_xp, player_level, xp_needed, badge_count, synced_at, last_error, current_version)
      VALUES (1, ?, ?, ?, ?, ?, NULL, ?)`)
      .bind(summary.playerXp, summary.playerLevel, summary.xpNeeded, summary.badges.length, capturedAt, version).run()

    // 旧版本清理放在切换之后：即使这一步失败，当前版本也已经可用
    await env.DB.prepare('DELETE FROM steam_badges WHERE version <> ?').bind(version).run()
      .catch(() => undefined)
    return { count: summary.badges.length }
  } catch (error) {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    await trace(`fail:${message}`)
    throw error
  }
}
async function failRun(env: Env, runId: string, error: unknown) {
  // SteamFailure 保留原有分类；其余错误把 message 也带上，否则只看到 sync-internal-error 没法查
  const code = error instanceof SteamFailure
    ? error.category
    : `sync-internal-error: ${error instanceof Error ? error.message : String(error)}`.slice(0, 300)
  // 只允许把还没结束的 run 标记为失败：发布成功后重放/收尾出错，不能把 succeeded 覆盖成 failed
  await env.DB.prepare(`UPDATE sync_runs SET status='failed', error_code=?, completed_at=?, current_stage='failed'
    WHERE id=? AND status IN ('queued','running')`)
    .bind(code, new Date().toISOString(), runId).run()
  await env.DB.prepare('DELETE FROM sync_lock WHERE singleton_id=1 AND run_id=?').bind(runId).run()
}

export class SteamLibrarySyncWorkflow extends WorkflowEntrypoint<Env, { runId: string }> {
  async run(event: WorkflowEvent<{ runId: string }>, step: WorkflowStep) {
    const runId = event.payload.runId
    resetSteamRequestState()
    let published!: {
      status: string
      gameCount: number
      enrichmentFailures: number
      syncId: string
      completedAt: string
      libraryUnchanged: boolean
    }
    try {
      const lock = await this.env.DB.prepare('SELECT run_id FROM sync_lock WHERE singleton_id=1').first<{ run_id: string }>()
      // 发布成功后 sync_lock 会被删除；Workflow 重放从头执行时没有锁是正常的，不能误判为丢锁
      if (lock && lock.run_id !== runId) throw new SteamFailure('sync-lock-lost')
      await this.env.DB.prepare(`UPDATE sync_runs SET status='running', current_stage='library' WHERE id=?`).bind(runId).run()
      const owned = await step.do('fetch-owned-games', () => getOwnedGames(this.env))
      const games = normalizeOwned(owned)
        // 按累计时长降序：万一中途被限流熔断，先保住的也是玩得最多、最想看的那些
        .sort((left, right) => right.playtimeMinutes - left.playtimeMinutes)
      const capturedAt = await step.do('capture-snapshot-time', async () => new Date().toISOString())
      const publishedState = await this.env.DB.prepare('SELECT last_successful_run_id FROM library_state WHERE singleton_id=1')
        .first<{ last_successful_run_id: string | null }>()
      const publishedSyncId = publishedState?.last_successful_run_id ?? null
      const previousAll = await loadAllPreviousGames(this.env)
      // 库里游戏没变时不复制新的全库快照：免费版 D1 每天只有 10 万行写入，
      // 每轮复制 488×3 行在一天内就会耗尽额度。这一轮只做原地更新。
      const libraryUnchanged = Boolean(publishedSyncId) && previousAll.size === games.length
        && games.every(game => previousAll.has(game.appId))
      const syncId = libraryUnchanged ? publishedSyncId! : runId
      const writeSnapshot = !libraryUnchanged

      if (writeSnapshot) {
        await updateProgress(this.env, runId, 'playtime', 0, games.length)
        await step.do('create-library-snapshot', async () => {
          await this.env.DB.prepare('INSERT OR IGNORE INTO library_snapshots (sync_id, captured_at, game_count) VALUES (?, ?, ?)')
            .bind(runId, capturedAt, games.length).run()
        })
        let written = 0
        for (const [index, group] of chunk(games, 25).entries()) {
          written += group.length
          await step.do(`stage-library-${index + 1}`, () => writeOwnedGroup(this.env, runId, group, capturedAt, written, games.length))
        }
      } else {
        // 库没变不等于数据没变：名称、累计时长、近两周、最近游玩必须原地刷新，
        // 否则页面会一直停在上一次增删游戏时的数字（只写真正变化的那几行）。
        await step.do('sync-owned-fields', async () => {
          const statements = ownedFieldStatements(this.env, runId, syncId, games, previousAll, capturedAt)
          for (const group of chunk(statements, 90)) await this.env.DB.batch(group)
        })
      }

      // 价格先跑：估值是页面上最显眼的数字，不能因为后面成就阶段被限流而整段作废
      const pricePending = games.filter(game => priceNeedsRefresh(previousAll.get(game.appId)))
      // 没有任何游玩记录的条目在 Steam 上本来就没有玩家成就数据，不去占名额
      const playable = (game: StagedGame) => game.playtimeMinutes > 0 || game.recentMinutes > 0
      const achievementPending = games.filter(game => {
        const row = previousAll.get(game.appId)
        // 只有「首次从没有游玩记录变成有」才立刻抓一次；
        // 连续游玩时时长每轮都在变，不能拿它当触发条件
        const firstPlayed = row !== undefined && row.playtime_minutes === 0 && game.playtimeMinutes > 0
        return achievementNeedsRefresh(row, undefined, playable(game), firstPlayed, game.recentMinutes > 0)
      })
      const priceQueue = pricePending.slice(0, PRICE_BATCH_SIZE)
      const achievementQueue = achievementPending.slice(0, ACHIEVEMENT_BATCH_SIZE)

      // 只有新建版本时才需要把未入选的行抄过去；原地更新时旧值本来就在那一行里
      if (writeSnapshot) {
        await step.do('carry-over-untouched', async () => {
          const statements = carryOverStatements(this.env, runId, games, previousAll,
            new Set(priceQueue.map(game => game.appId)), new Set(achievementQueue.map(game => game.appId)), capturedAt)
          for (const group of chunk(statements, 90)) await this.env.DB.batch(group)
        })
      }

      await updateProgress(this.env, runId, 'prices', 0, priceQueue.length)
      const exchange = await step.do('resolve-usd-cny-rate', () => resolveExchangeRate(this.env))
      let priceFailures = 0
      let throttled = false
      let completed = 0
      for (const [index, group] of chunk(priceQueue, 10).entries()) {
        completed += group.length
        priceFailures += await step.do(`refresh-prices-${index + 1}`,
          () => updatePriceGroup(this.env, runId, syncId, group, capturedAt, exchange, completed, priceQueue.length))
        if (steamRequestsBlocked()) throttled = true
      }

      // 没玩过的游戏一次性标成「玩家数据不可用」，不再让它们停在 failed 上误导页面
      await step.do('mark-unplayed-achievements', async () => {
        await this.env.DB.prepare(`UPDATE steam_games SET achievement_status='unavailable',
            achievement_updated_at=?, updated_at=?
          WHERE sync_id=? AND playtime_minutes=0 AND playtime_recent_minutes=0
            AND achievement_status NOT IN ('ready','unavailable','unsupported')
            AND EXISTS (SELECT 1 FROM sync_lock WHERE singleton_id=1 AND run_id=?)`)
          .bind(capturedAt, capturedAt, syncId, runId).run()
      })

      await updateProgress(this.env, runId, 'achievements', 0, achievementQueue.length)
      let achievementFailures = 0
      completed = 0
      for (const [index, group] of chunk(achievementQueue, 5).entries()) {
        completed += group.length
        achievementFailures += await step.do(`refresh-achievements-${index + 1}`,
          () => updateAchievementGroup(this.env, runId, syncId, group, capturedAt, completed, achievementQueue.length, writeSnapshot))
        if (steamRequestsBlocked()) throttled = true
      }

      const failures = achievementFailures + priceFailures
      const backlog = (pricePending.length - priceQueue.length) + (achievementPending.length - achievementQueue.length)
      const status = failures > 0 || backlog > 0 ? 'partial' : 'succeeded'
      const errorCode = throttled
        ? 'enrichment_throttled'
        : (failures > 0 ? 'enrichment_partial' : (backlog > 0 ? 'batch_pending' : null))
      // completedAt 放进 step 里生成：step 的输出会被缓存，重放时不会变
      const completedAt = await step.do('publish-complete-snapshot', async () => {
        const completedAt = new Date().toISOString()
        const statements: D1PreparedStatement[] = [
          this.env.DB.prepare(`UPDATE sync_runs SET status=?, current_stage='complete', progress_current=?, progress_total=?,
            game_count=?, enrichment_failures=?, error_code=?, completed_at=? WHERE id=?
            AND EXISTS (SELECT 1 FROM sync_lock WHERE singleton_id=1 AND run_id=?)`)
            .bind(status, games.length, games.length, games.length, failures, errorCode, completedAt, runId, runId),
        ]
        // 原地更新的那一轮没有自己的快照行，不能把 public 指针指过去
        if (writeSnapshot) {
          statements.push(this.env.DB.prepare(`UPDATE library_state SET last_successful_run_id=?, updated_at=? WHERE singleton_id=1
            AND EXISTS (SELECT 1 FROM sync_lock WHERE singleton_id=1 AND run_id=?)`).bind(runId, completedAt, runId))
        }
        statements.push(this.env.DB.prepare('DELETE FROM sync_lock WHERE singleton_id=1 AND run_id=?').bind(runId))
        await this.env.DB.batch(statements)
        const publishedRow = await this.env.DB.prepare('SELECT status FROM sync_runs WHERE id=?').bind(runId).first<{ status: string }>()
        if (!publishedRow || !['partial', 'succeeded'].includes(publishedRow.status)) throw new SteamFailure('sync-lock-lost')
        return completedAt
      })
      // 走到这里数据已经发布（或确认无需切换指针），后面只做维护
      published = { status, gameCount: games.length, enrichmentFailures: failures, syncId, completedAt, libraryUnchanged }
    } catch (error) {
      await failRun(this.env, runId, error)
      throw error
    }

    // 发布后的维护与已发布状态解耦：采样、徽章或清理失败只记录，不把 succeeded 的 run 改成 failed
    try {
      await step.do('record-daily-snapshot', () => recordDailySnapshot(this.env, runId, published.syncId, published.completedAt))
    } catch (error) {
      console.error('daily-snapshot-failed', error instanceof Error ? error.message : 'unknown')
    }
    try {
      await step.do('sync-badges', () => syncBadges(this.env, published.completedAt))
    } catch (error) {
      console.error('badges-failed', error instanceof Error ? error.message : 'unknown')
    }
    try {
      await step.do('backfill-completion-dates', () => backfillCompletionDates(this.env))
    } catch (error) {
      console.error('backfill-failed', error instanceof Error ? error.message : 'unknown')
    }
    try {
      await step.do('prune-old-runs', () => pruneOldRuns(this.env, published.completedAt))
    } catch (error) {
      console.error('retention-failed', error instanceof Error ? error.message : 'unknown')
    }

    return {
      status: published.status,
      gameCount: published.gameCount,
      enrichmentFailures: published.enrichmentFailures,
      libraryUnchanged: published.libraryUnchanged,
    }
  }
}











