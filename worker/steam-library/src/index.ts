import type { D1Database, Env } from './types'
import { getAchievementProgress, getExchangeRate, getStoreEstimate, probeAchievements, probeStoreBrowse, resetSteamRequestState, steamRequestsBlocked, STEAM_CDN_HOSTS, SteamFailure, validateSteamSecrets } from './steam'
import { STEAM_COVER_OVERRIDES } from './steam-cover-overrides'
import { HttpError, login, logout, requireAdmin, requireAllowedOrigin } from './security'
import { buildMonthlyReport, type DailyTotal, type GameSample } from './monthly'
import { anticipatedResponse, saveAnticipated } from './anticipated'
export { SteamLibrarySyncWorkflow } from './workflow'

interface SyncRunRow {
  id: string
  status: string
  current_stage: string
  progress_current: number
  progress_total: number
  game_count: number
  enrichment_failures: number
  started_at: string
  completed_at: string | null
  error_code: string | null
}

function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  const responseHeaders = new Headers(headers)
  responseHeaders.set('Content-Type', 'application/json; charset=utf-8')
  responseHeaders.set('X-Content-Type-Options', 'nosniff')
  responseHeaders.set('Referrer-Policy', 'no-referrer')
  responseHeaders.set('Cache-Control', 'no-store')
  return new Response(JSON.stringify(data), { status, headers: responseHeaders })
}

function errorCode(error: unknown) {
  if (error instanceof HttpError) return { status: error.status, code: error.code }
  if (error instanceof SteamFailure) return { status: 503, code: error.category }
  return { status: 500, code: 'internal_error' }
}

async function getLatestRun(db: D1Database) {
  return db.prepare(`SELECT id, status, current_stage, progress_current, progress_total, game_count,
    enrichment_failures, started_at, completed_at, error_code FROM sync_runs ORDER BY started_at DESC LIMIT 1`)
    .first<SyncRunRow>()
}

/** 公开接口只返回错误分类，不把写进数据库的内部错误消息（sync-internal-error: ...）带出去 */
function publicErrorCode(code: string | null) {
  if (!code) return code
  if (code.startsWith('sync-internal-error') || code.length > 120) return 'internal_error'
  return code
}

function presentRun(row: SyncRunRow | null) {
  if (!row) return null
  return {
    id: row.id,
    status: row.status,
    stage: row.current_stage,
    progressCurrent: Number(row.progress_current),
    progressTotal: Number(row.progress_total),
    gameCount: Number(row.game_count),
    partialCount: Number(row.enrichment_failures),
    startedAt: row.started_at,
    completedAt: row.completed_at,
    errorCode: publicErrorCode(row.error_code),
  }
}

async function libraryResponse(db: D1Database) {
  const [state, latestSync] = await Promise.all([
    db.prepare(`SELECT last_successful_run_id FROM library_state WHERE singleton_id=1`).first<{ last_successful_run_id: string | null }>(),
    getLatestRun(db),
  ])
  const runId = state?.last_successful_run_id ?? null
  if (!runId) {
    return {
      format: 'baka-steam-library', schemaVersion: 1, generatedAt: null,
      lastSuccessfulSyncAt: null, gameCount: 0, dataStatus: 'empty', latestSync: presentRun(latestSync), games: [],
    }
  }
  const sync = await db.prepare(`SELECT completed_at, game_count FROM sync_runs WHERE id=?`).bind(runId)
    .first<{ completed_at: string | null; game_count: number }>()
  const result = await db.prepare(`SELECT steam_app_id, name, header_image, last_played_at,
      playtime_minutes, playtime_recent_minutes, achievement_unlocked, achievement_total,
      achievement_status, achievement_updated_at, achievement_completed_at,
      price_status, price_region, price_currency,
      price_initial, price_final, price_exchange_rate, price_exchange_rate_at, price_checked_at
    FROM steam_games WHERE sync_id=?`).bind(runId).all<Record<string, unknown>>()
  const games = (result.results ?? []).map(game => ({
    steamAppId: Number(game.steam_app_id),
    name: String(game.name),
    headerImage: typeof game.header_image === 'string' ? game.header_image : null,
    lastPlayedAt: typeof game.last_played_at === 'string' ? game.last_played_at : null,
    playtimeMinutes: Number(game.playtime_minutes),
    recentMinutes: Number(game.playtime_recent_minutes),
    achievementUnlocked: game.achievement_unlocked === null ? null : Number(game.achievement_unlocked),
    achievementTotal: game.achievement_total === null ? null : Number(game.achievement_total),
    achievementStatus: String(game.achievement_status),
    achievementUpdatedAt: typeof game.achievement_updated_at === 'string' ? game.achievement_updated_at : null,
    achievementCompletedAt: typeof game.achievement_completed_at === 'string' ? game.achievement_completed_at : null,
    priceStatus: String(game.price_status),
    priceRegion: typeof game.price_region === 'string' ? game.price_region : null,
    priceCurrency: typeof game.price_currency === 'string' ? game.price_currency : null,
    priceInitial: game.price_initial === null ? null : Number(game.price_initial),
    priceFinal: game.price_final === null ? null : Number(game.price_final),
    priceExchangeRate: game.price_exchange_rate === null ? null : Number(game.price_exchange_rate),
    priceExchangeRateAt: typeof game.price_exchange_rate_at === 'string' ? game.price_exchange_rate_at : null,
    priceCheckedAt: typeof game.price_checked_at === 'string' ? game.price_checked_at : null,
  }))
  // 原地补齐批次不会切换 public 指针，所以「最近一次成功同步」要取最近一次完成的 run
  const lastCompleted = await db.prepare(`SELECT completed_at FROM sync_runs
    WHERE completed_at IS NOT NULL AND status IN ('succeeded','partial') ORDER BY completed_at DESC LIMIT 1`)
    .first<{ completed_at: string }>()
  return {
    format: 'baka-steam-library', schemaVersion: 1,
    generatedAt: sync?.completed_at ?? null,
    lastSuccessfulSyncAt: lastCompleted?.completed_at ?? sync?.completed_at ?? null,
    gameCount: Number(sync?.game_count ?? games.length),
    dataStatus: games.length ? 'ready' : 'empty',
    latestSync: presentRun(latestSync),
    games,
  }
}

const STEAM_COVER_HOSTS: readonly string[] = STEAM_CDN_HOSTS
const SHARED_COVER_HOSTS = [
  'shared.steamstatic.com', 'shared.fastly.steamstatic.com', 'shared.cloudflare.steamstatic.com', 'shared.akamai.steamstatic.com',
]
const LEGACY_COVER_HOSTS = ['cdn.cloudflare.steamstatic.com', 'cdn.akamai.steamstatic.com']

function isSteamCoverUrl(value: string, appId: number) {
  try {
    const url = new URL(value)
    const hostAllowed = STEAM_COVER_HOSTS.includes(url.hostname)
    const itemPath = url.pathname.startsWith(`/store_item_assets/steam/apps/${appId}/`)
      && /\.(?:jpe?g|png|webp)$/i.test(url.pathname)
    const legacyPath = url.pathname === `/steam/apps/${appId}/header.jpg`
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && hostAllowed && (itemPath || legacyPath)
  } catch {
    return false
  }
}

function steamCoverCandidates(appId: number, primary: string | null) {
  const candidates: string[] = []
  const add = (value: string | null | undefined) => {
    if (value && isSteamCoverUrl(value, appId) && !candidates.includes(value)) candidates.push(value)
  }
  // 已实测的哈希地址优先：新应用只有这种地址存在（旧路径和无哈希新路径都返回 404）
  add(STEAM_COVER_OVERRIDES[appId])
  if (primary) {
    add(primary)
    try {
      const url = new URL(primary)
      if (url.pathname.startsWith(`/store_item_assets/steam/apps/${appId}/`)) {
        for (const host of SHARED_COVER_HOSTS) add(`https://${host}${url.pathname}${url.search}`)
      } else if (url.pathname === `/steam/apps/${appId}/header.jpg`) {
        for (const host of SHARED_COVER_HOSTS) add(`https://${host}/store_item_assets/steam/apps/${appId}/header.jpg`)
      }
    } catch { /* 忽略非法地址，继续用 AppID 兜底 */ }
  }
  for (const host of LEGACY_COVER_HOSTS) add(`https://${host}/steam/apps/${appId}/header.jpg`)
  return candidates.slice(0, 4)
}

async function coverResponse(db: D1Database, appId: number) {
  const state = await db.prepare('SELECT last_successful_run_id FROM library_state WHERE singleton_id=1')
    .first<{ last_successful_run_id: string | null }>()
  const runId = state?.last_successful_run_id
  if (!runId) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  const game = await db.prepare('SELECT header_image FROM steam_games WHERE sync_id=? AND steam_app_id=?')
    .bind(runId, appId).first<{ header_image: string | null }>()
  if (!game) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })

  for (const source of steamCoverCandidates(appId, game.header_image)) {
    try {
      const upstream = await fetch(source, {
        headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8' },
        signal: AbortSignal.timeout(3_500),
        cf: { cacheTtl: 86_400, cacheEverything: true },
      } as RequestInit)
      const finalUrl = upstream.url || source
      const contentType = upstream.headers.get('Content-Type') ?? ''
      const length = upstream.headers.get('Content-Length')
      const type = contentType.toLowerCase()
      if (!upstream.ok || !type.startsWith('image/') || type.includes('svg') || !isSteamCoverUrl(finalUrl, appId)
        || (length !== null && Number(length) > 5_000_000)) {
        await upstream.body?.cancel()
        continue
      }
      // 不依赖 Content-Length（chunked 响应没有它）：读完实际字节再判断大小上限
      const bytes = await upstream.arrayBuffer()
      if (bytes.byteLength > 5_000_000) continue
      const headers = new Headers({
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=3600, s-maxage=86400',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-site',
      })
      headers.set('Content-Length', String(bytes.byteLength))
      return new Response(bytes, { status: 200, headers })
    } catch {
      // Try the next Steam CDN host without exposing upstream details to the page.
    }
  }
  return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
}

/**
 * `manual` 是管理员在页面上主动点「更新」：cron 每 10 分钟就跑一轮，
 * 如果手动更新也走 9 分钟冷却，几乎每次点击都会撞上自动同步。
 * 手动只保留 90 秒防抖，cron 仍走完整冷却。
 */
async function beginSyncRun(env: Env, manual = false) {
  validateSteamSecrets(env)
  if (!env.SYNC_WORKFLOW) throw new HttpError(503, 'sync_workflow_not_configured')

  const now = new Date()
  const cooldown = manual ? MANUAL_COOLDOWN_MS : SYNC_COOLDOWN_MS
  // Steam 对同一出口 IP 有短时冷却：上一次同步刚跑完就再点，会整段被拒并触发熔断。
  const lastRun = await env.DB.prepare('SELECT started_at FROM sync_runs ORDER BY started_at DESC LIMIT 1')
    .first<{ started_at: string }>()
  const lastStartedAt = lastRun ? Date.parse(lastRun.started_at) : Number.NaN
  if (Number.isFinite(lastStartedAt) && now.getTime() - lastStartedAt < cooldown) {
    throw new HttpError(429, 'sync_too_soon')
  }
  const staleBefore = new Date(now.getTime() - 30 * 60_000).toISOString()
  const lock = await env.DB.prepare('SELECT run_id, locked_at FROM sync_lock WHERE singleton_id=1')
    .first<{ run_id: string; locked_at: string }>()
  if (lock && lock.locked_at > staleBefore) throw new HttpError(409, 'sync_already_running')
  if (lock) {
    await env.DB.prepare(`UPDATE sync_runs SET status='failed', current_stage='failed', error_code='sync_stalled', completed_at=? WHERE id=? AND status IN ('queued','running')`)
      .bind(now.toISOString(), lock.run_id).run()
    await env.DB.prepare('DELETE FROM sync_lock WHERE singleton_id=1 AND run_id=?').bind(lock.run_id).run()
  }

  const runId = crypto.randomUUID()
  // 先抢锁再建 run：抢锁失败不能留下一条新的 sync_runs 记录，否则会把下一次同步的冷却时间重置
  try {
    await env.DB.prepare('INSERT INTO sync_lock (singleton_id, run_id, locked_at) VALUES (1, ?, ?)')
      .bind(runId, now.toISOString()).run()
  } catch {
    throw new HttpError(409, 'sync_already_running')
  }
  try {
    await env.DB.prepare(`INSERT INTO sync_runs (id, status, current_stage, started_at) VALUES (?, 'queued', 'queued', ?)`)
      .bind(runId, now.toISOString()).run()
  } catch (error) {
    await env.DB.prepare('DELETE FROM sync_lock WHERE singleton_id=1 AND run_id=?').bind(runId).run()
    throw error
  }

  try {
    await env.SYNC_WORKFLOW.create({ id: runId, params: { runId } })
  } catch {
    await env.DB.prepare(`UPDATE sync_runs SET status='failed', current_stage='failed', error_code='sync_start_failed', completed_at=? WHERE id=?`)
      .bind(new Date().toISOString(), runId).run()
    await env.DB.prepare('DELETE FROM sync_lock WHERE singleton_id=1 AND run_id=?').bind(runId).run()
    throw new HttpError(503, 'sync_start_failed')
  }
  return runId
}

async function startSync(request: Request, env: Env) {
  requireAllowedOrigin(request, env)
  await requireAdmin(request, env, true)
  return json({ id: await beginSyncRun(env, true), status: 'queued' }, 202)
}

async function readSyncStatus(db: D1Database, id?: string) {
  const row = id
    ? await db.prepare(`SELECT id, status, current_stage, progress_current, progress_total, game_count,
        enrichment_failures, started_at, completed_at, error_code FROM sync_runs WHERE id=?`).bind(id).first<SyncRunRow>()
    : await getLatestRun(db)
  if (!row) throw new HttpError(404, 'sync_not_found')
  return { sync: presentRun(row) }
}

let lastDiagnoseAt = 0

/** 两次同步之间的最小间隔：Steam 的短时冷却通常要几分钟才恢复，配合每小时的定时任务逐个推进批次。 */
const SYNC_COOLDOWN_MS = 9 * 60_000
/** 手动更新只做防抖，不和 cron 抢同一个窗口 */
const MANUAL_COOLDOWN_MS = 90_000

/**
 * 诊断端点：用最小的代价分别检验批量价格接口和 storefront 兜底，
 * 只返回状态与字段名，不返回密钥、不返回整库数据。
 *
 * **只在本地开发启用**：一次调用会用自己的 Steam 凭据打十几个外部请求，
 * 而且需要重置请求节流状态，放在生产环境等于给访客一个免费的外呼入口。
 */
async function diagnose(env: Env) {
  const now = Date.now()
  if (now - lastDiagnoseAt < 60_000) return json({ error: 'diagnose_throttled' }, 429)
  lastDiagnoseAt = now
  resetSteamRequestState()
  const exchange = await getExchangeRate()
  const browse = await probeStoreBrowse(env, [730, 400, 3527290])
  // 用付费游戏探针：免费游戏走 is_free 分支，验证不到 price_overview
  const sample = await getStoreEstimate(620, exchange)
  const achievements: Array<{ appid: number; status: string; total: number | null; unlocked: number | null }> = []
  for (const appid of [730, 440, 570]) {
    const result = await getAchievementProgress(env, appid, null)
    achievements.push({ appid, status: result.status, total: result.total, unlocked: result.unlocked })
  }
  const achievementProbe = await probeAchievements(env, [730, 440, 570])
  return json({
    browse,
    exchangeRate: exchange ? exchange.rate : null,
    appdetails: {
      appId: 620,
      status: sample.status,
      region: sample.region,
      currency: sample.currency,
      initial: sample.initial,
      hasHeader: Boolean(sample.headerImage),
    },
    achievements,
    achievementProbe,
    steamBlocked: steamRequestsBlocked(),
  })
}

/** Asia/Shanghai 的当前月份（UTC+8，与采样日期口径一致）。 */
function currentMonth() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit' })
    .format(new Date()).slice(0, 7)
}

/**
 * 每个采样日的详情：当天各款游戏的时长增量（窗口函数在前后的采样日之间做差），
 * 以及当天新增的成就数。
 *
 * 归属规则：`snap[7] - snap[6]` 是「6 号那次记录之后到 7 号记录之间」的游玩量，
 * 记到**区间的开始日**（6 号）而不是结束日——玩家 6 号玩的时长应该出现在 6 号那格。
 * 最后一次记录之后的增量要等下一次同步才能算出来，所以最新一天不会立刻有数字。
 *
 * 时间范围要往前多带一天，否则月初第一天的增量（需要上月末那一行）算不出来；
 * 算出来的区间开始日如果落在上个月，就归上个月，不进本月日历。
 */
async function loadCalendar(db: D1Database, month: string, firstGameIds: Set<number>, sampleDates: string[]) {
  const [year, monthNumber] = month.split('-').map(Number)
  const previousMonthEnd = new Date(Date.UTC(year!, monthNumber! - 1, 0)).toISOString().slice(0, 10)
  const [plays, unlocked, firstAppearances, firstReadyAchievements] = await Promise.all([
    db.prepare(`SELECT prev_date AS snapshot_date, steam_app_id, name, delta FROM (
        SELECT steam_app_id, name,
          playtime_minutes - LAG(playtime_minutes) OVER (PARTITION BY steam_app_id ORDER BY snapshot_date) AS delta,
          LAG(snapshot_date) OVER (PARTITION BY steam_app_id ORDER BY snapshot_date) AS prev_date
        FROM game_daily_snapshots
        WHERE snapshot_date LIKE ? OR snapshot_date = ?
      ) WHERE delta > 0 AND prev_date LIKE ? ORDER BY prev_date, delta DESC`)
      .bind(`${month}-%`, previousMonthEnd, `${month}-%`)
      .all<{ snapshot_date: string; steam_app_id: number; name: string; delta: number }>(),
    db.prepare(`SELECT prev_date AS snapshot_date, SUM(delta) AS total FROM (
        SELECT steam_app_id,
          achievement_unlocked - LAG(achievement_unlocked) OVER (PARTITION BY steam_app_id ORDER BY snapshot_date) AS delta,
          LAG(snapshot_date) OVER (PARTITION BY steam_app_id ORDER BY snapshot_date) AS prev_date
        FROM game_daily_snapshots
        WHERE (snapshot_date LIKE ? OR snapshot_date = ?) AND achievement_status='ready' AND achievement_unlocked IS NOT NULL
      ) WHERE delta > 0 AND prev_date LIKE ? GROUP BY prev_date`)
      .bind(`${month}-%`, previousMonthEnd, `${month}-%`)
      .all<{ snapshot_date: string; total: number }>(),
    // 每款游戏在窗口里第一次出现的那一行：月内新买的游戏没有前一行可做差，
    // 首次记录的时长就是「从 0 到首次记录」的全部变化。
    db.prepare(`SELECT snapshot_date, steam_app_id, name, playtime_minutes FROM (
        SELECT steam_app_id, name, snapshot_date, playtime_minutes,
          ROW_NUMBER() OVER (PARTITION BY steam_app_id ORDER BY snapshot_date) AS position
        FROM game_daily_snapshots
        WHERE snapshot_date LIKE ? OR snapshot_date = ?
      ) WHERE position = 1 AND snapshot_date LIKE ?`)
      .bind(`${month}-%`, previousMonthEnd, `${month}-%`)
      .all<{ snapshot_date: string; steam_app_id: number; name: string; playtime_minutes: number }>(),
    // 成就的「首次记录」单独取：第一次出现那一行可能还不是 ready（新游戏还在排队抓成就），
    // 所以取该游戏在窗口里第一条 ready 的记录，避免 0 → 首次值那一段被 LAG 吃掉。
    db.prepare(`SELECT snapshot_date, steam_app_id, achievement_unlocked FROM (
        SELECT steam_app_id, snapshot_date, achievement_unlocked,
          ROW_NUMBER() OVER (PARTITION BY steam_app_id ORDER BY snapshot_date) AS position
        FROM game_daily_snapshots
        WHERE (snapshot_date LIKE ? OR snapshot_date = ?) AND achievement_status='ready' AND achievement_unlocked IS NOT NULL
      ) WHERE position = 1 AND snapshot_date LIKE ?`)
      .bind(`${month}-%`, previousMonthEnd, `${month}-%`)
      .all<{ snapshot_date: string; steam_app_id: number; achievement_unlocked: number }>(),
  ])

  const byDate = new Map<string, { appId: number; name: string; minutes: number }[]>()
  for (const row of plays.results ?? []) {
    const list = byDate.get(row.snapshot_date) ?? []
    list.push({ appId: Number(row.steam_app_id), name: String(row.name), minutes: Number(row.delta) })
    byDate.set(row.snapshot_date, list)
  }
  const achievements = new Map((unlocked.results ?? []).map(row => [row.snapshot_date, Number(row.total)]))

  // 月内新入库的游戏：第一次出现时的时长与成就从 0 起算，归到上一个采样日
  // （和普通增量同一条归属规则；找不到上一个采样日就归到出现的那天）。
  // 月初第一个采样日里已有的游戏不在此列——它们第一行之前只是没在窗口里，
  // 不能把累计值当成当天增量。
  const previousSample = new Map<string, string | null>()
  sampleDates.forEach((date, index) => previousSample.set(date, index > 0 ? sampleDates[index - 1]! : null))
  for (const row of firstAppearances.results ?? []) {
    const appId = Number(row.steam_app_id)
    if (firstGameIds.has(appId)) continue
    const minutes = Number(row.playtime_minutes)
    if (minutes <= 0) continue
    const appearedOn = String(row.snapshot_date)
    const date = previousSample.get(appearedOn) ?? appearedOn
    const list = byDate.get(date) ?? []
    list.push({ appId, name: String(row.name), minutes })
    byDate.set(date, list)
  }
  for (const row of firstReadyAchievements.results ?? []) {
    const appId = Number(row.steam_app_id)
    if (firstGameIds.has(appId)) continue
    const count = Number(row.achievement_unlocked)
    if (count <= 0) continue
    const firstReadyOn = String(row.snapshot_date)
    const date = previousSample.get(firstReadyOn) ?? firstReadyOn
    achievements.set(date, (achievements.get(date) ?? 0) + count)
  }
  for (const list of byDate.values()) list.sort((left, right) => right.minutes - left.minutes)

  return { byDate, achievements }
}

/** 当前发布的库（不是最后一次采样的快照），用来让刚入库的游戏立刻出现在月报里。 */
async function loadCurrentGames(db: D1Database) {
  const result = await db.prepare(`SELECT steam_app_id, name, playtime_minutes, achievement_unlocked, achievement_total, achievement_status
    FROM steam_games
    WHERE sync_id = (SELECT last_successful_run_id FROM library_state WHERE singleton_id=1)`)
    .all<Record<string, unknown>>()
  const map = new Map<number, GameSample>()
  for (const row of result.results ?? []) {
    map.set(Number(row.steam_app_id), {
      appId: Number(row.steam_app_id),
      name: String(row.name),
      minutes: Number(row.playtime_minutes),
      achievementUnlocked: row.achievement_unlocked === null ? null : Number(row.achievement_unlocked),
      achievementTotal: row.achievement_total === null ? null : Number(row.achievement_total),
      achievementStatus: String(row.achievement_status),
    })
  }
  return map
}

/**
 * 月报：只读两张每日采样表，聚合交给 buildMonthlyReport。
 * 页面上不做任何统计，也不从 playtime_2weeks 反推月度时长。
 */
async function monthlyResponse(db: D1Database, month: string) {
  const dailyResult = await db.prepare(`SELECT snapshot_date AS date, total_playtime_minutes AS minutes,
      game_count AS games FROM library_daily_snapshots
    WHERE snapshot_date LIKE ? ORDER BY snapshot_date`).bind(`${month}-%`).all<DailyTotal>()
  const daily = dailyResult.results ?? []
  if (!daily.length) return buildMonthlyReport({ month, daily: [], first: null, last: null })

  const loadGames = async (date: string) => {
    const result = await db.prepare(`SELECT steam_app_id, name, playtime_minutes, achievement_unlocked, achievement_total, achievement_status
      FROM game_daily_snapshots WHERE snapshot_date=?`).bind(date).all<Record<string, unknown>>()
    const map = new Map<number, GameSample>()
    for (const row of result.results ?? []) {
      map.set(Number(row.steam_app_id), {
        appId: Number(row.steam_app_id),
        name: String(row.name),
        minutes: Number(row.playtime_minutes),
        achievementUnlocked: row.achievement_unlocked === null ? null : Number(row.achievement_unlocked),
        achievementTotal: row.achievement_total === null ? null : Number(row.achievement_total),
        achievementStatus: String(row.achievement_status),
      })
    }
    return map
  }

  const firstDate = daily[0]!.date
  const lastDate = daily[daily.length - 1]!.date
  // 区间末端用「当前发布的库」而不是最后一次采样：
  // 每日采样在当天第一次同步时就定住了，今天才入库的游戏进不去，
  // 月报的「入手」就会漏掉今天买的东西。用当前库对比月初，新游戏立刻可见。
  const first = await loadGames(firstDate)
  const [current, calendarData] = await Promise.all([
    loadCurrentGames(db),
    loadCalendar(db, month, new Set(first.keys()), daily.map(entry => entry.date)),
  ])
  const last = { date: lastDate, games: current }
  // 每个采样日一格：有增量就带上当天冠军，没有就留空让前端画「这天在休息」
  const calendar = daily.map(entry => {
    const games = calendarData.byDate.get(entry.date) ?? []
    const top = games[0]
    return {
      date: entry.date,
      appId: top?.appId ?? null,
      name: top?.name ?? null,
      minutes: top?.minutes ?? null,
      totalMinutes: games.reduce((sum, game) => sum + game.minutes, 0),
      games: games.slice(0, 10),
      achievements: calendarData.achievements.get(entry.date) ?? null,
    }
  })
  return buildMonthlyReport({
    month, daily, calendar,
    first: { date: firstDate, games: first },
    last,
  })
}

/** Workers 运行时提供 caches.default，但类型声明里只有 CacheStorage 的标准方法。 */
interface RuntimeCache {
  match(request: Request): Promise<Response | null>
  put(request: Request, response: Response): Promise<void>
}

/**
 * 月报是全站最重的读取：日历要给每天算「当天冠军」，窗口函数会把整月 × 全库
 * （30 × 约 490 ≈ 1.5 万行）扫一遍。用 Cache API 挡 5 分钟，
 * 同一月份的重复访问就只剩一次 D1 读取。
 */
async function monthlyCached(db: D1Database, month: string) {
  const cache = (caches as unknown as { default: RuntimeCache }).default
  const key = new Request(`https://baka-award.internal/monthly/${month}`)
  const hit = await cache.match(key)
  if (hit) return hit

  const body = JSON.stringify(await monthlyResponse(db, month))
  const response = new Response(body, {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=300',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    },
  })
  await cache.put(key, response.clone())
  return response
}

/** Steam 徽章：等级、经验、每个徽章的等级与稀有度。只读已发布的版本。 */
async function badgesResponse(db: D1Database) {
  const state = await db.prepare(`SELECT player_xp, player_level, xp_needed, badge_count, synced_at, last_error, current_version
    FROM steam_badge_state WHERE singleton_id=1`).first<Record<string, unknown>>()
  // 同步是版本化发布：current_version 指向最后一批完整写入的数据，
  // 半途失败的写入不会被这里读到。
  const result = await db.prepare(`SELECT badgeid, appid, level, xp, scarcity, completion_time, image_url
    FROM steam_badges WHERE version = ? ORDER BY xp DESC, badgeid`)
    .bind(Number(state?.current_version ?? 0)).all<Record<string, unknown>>()
  return {
    playerXp: Number(state?.player_xp ?? 0),
    playerLevel: Number(state?.player_level ?? 0),
    xpNeeded: Number(state?.xp_needed ?? 0),
    badgeCount: Number(state?.badge_count ?? 0),
    syncedAt: state?.synced_at ?? null,
    lastError: state?.last_error ? 'sync_error' : null,
    badges: (result.results ?? []).map(row => ({
      badgeId: Number(row.badgeid),
      appId: row.appid === null ? null : Number(row.appid),
      level: Number(row.level),
      xp: Number(row.xp),
      scarcity: row.scarcity === null ? null : Number(row.scarcity),
      completionTime: row.completion_time ?? null,
      imageUrl: row.image_url ?? null,
    })),
  }
}
/** 代理 Steam 徽章图标：Worker 的网络能到 CDN，客户端不必直连。 */
/**
 * 徽章图标代理。安全策略与 coverResponse 对齐：
 * 精确主机白名单、路径白名单、超时、MIME 校验、大小上限、重定向后的最终地址复检。
 */
const BADGE_ICON_HOSTS = [
  'community.fastly.steamstatic.com', 'shared.fastly.steamstatic.com',
  'community.cloudflare.steamstatic.com', 'shared.cloudflare.steamstatic.com',
  'community.akamai.steamstatic.com', 'shared.akamai.steamstatic.com',
]
const BADGE_ICON_MAX_BYTES = 2_000_000
const BADGE_ICON_TIMEOUT_MS = 4_000

function isBadgeIconUrl(value: string) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false
    if (!BADGE_ICON_HOSTS.includes(url.hostname)) return false
    // 徽章图标只有这两种路径：活动/年限徽章与游戏徽章
    const allowedPath = url.pathname.startsWith('/public/images/badges/')
      || url.pathname.startsWith('/community_assets/images/items/')
    return allowedPath && /\.(?:jpe?g|png|webp|gif)$/i.test(url.pathname)
  } catch {
    return false
  }
}

async function badgeIconResponse(src: string | null) {
  if (!src || !isBadgeIconUrl(src)) return new Response(null, { status: 400 })
  try {
    const upstream = await fetch(src, {
      headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8' },
      signal: AbortSignal.timeout(BADGE_ICON_TIMEOUT_MS),
      cf: { cacheTtl: 2_592_000, cacheEverything: true },
    } as RequestInit)
    const finalUrl = upstream.url || src
    const contentType = upstream.headers.get('Content-Type') ?? ''
    const length = upstream.headers.get('Content-Length')
    const type = contentType.toLowerCase()
    // 重定向之后的地址也要复检，避免跳出白名单；SVG 不允许（可以带脚本）
    if (!upstream.ok || !type.startsWith('image/') || type.includes('svg')
      || !isBadgeIconUrl(finalUrl)
      || (length !== null && Number(length) > BADGE_ICON_MAX_BYTES)) {
      await upstream.body?.cancel()
      return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
    }
    const bytes = await upstream.arrayBuffer()
    if (bytes.byteLength > BADGE_ICON_MAX_BYTES) {
      return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
    }
    const headers = new Headers({
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=2592000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-site',
    })
    headers.set('Content-Length', String(bytes.byteLength))
    return new Response(bytes, { status: 200, headers })
  } catch {
    return new Response(null, { status: 502, headers: { 'Cache-Control': 'no-store' } })
  }
}
async function route(request: Request, env: Env) {
  const url = new URL(request.url)
  const path = url.pathname.replace(/\/+$/, '') || '/'
  const coverMatch = request.method === 'GET' ? path.match(/^\/v1\/cover\/(\d+)$/) : null
  if (coverMatch) {
    const appId = Number(coverMatch[1])
    if (!Number.isSafeInteger(appId) || appId <= 0) return new Response(null, { status: 404 })
    return coverResponse(env.DB, appId)
  }
  if (request.method === 'GET' && path === '/v1/library') return json(await libraryResponse(env.DB))
  if (request.method === 'GET' && path === '/v1/badges') return json(await badgesResponse(env.DB))
  if (request.method === 'GET' && path === '/v1/badge-icon') return badgeIconResponse(url.searchParams.get('src'))
  if (request.method === 'GET' && path === '/v1/monthly') {
    const requested = url.searchParams.get('month') ?? currentMonth()
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(requested)) throw new HttpError(400, 'invalid_month')
    return monthlyCached(env.DB, requested)
  }
  if (request.method === 'GET' && path === '/v1/diagnose') {
    // 生产环境不暴露：需要时用 wrangler dev（ENVIRONMENT=development）在本地跑
    if (env.ENVIRONMENT !== 'development') throw new HttpError(404, 'not_found')
    return diagnose(env)
  }
  if (request.method === 'GET' && path === '/v1/sync/status') return json(await readSyncStatus(env.DB))
  if (request.method === 'GET' && /^\/v1\/sync\/[0-9a-f-]{36}$/i.test(path)) return json(await readSyncStatus(env.DB, path.split('/').at(-1)))
  if (request.method === 'POST' && path === '/v1/auth/login') {
    if (Number(request.headers.get('Content-Length') ?? 0) > 2048) throw new HttpError(413, 'request_too_large')
    const result = await login(request, env)
    return json({ csrfToken: result.csrfToken, expiresAt: result.expiresAt }, 200, { 'Set-Cookie': result.setCookie })
  }
  if (request.method === 'POST' && path === '/v1/auth/logout') {
    const result = await logout(request, env)
    return json({ ok: true }, 200, { 'Set-Cookie': result.setCookie })
  }
  if (request.method === 'POST' && path === '/v1/sync') return startSync(request, env)
  if (request.method === 'GET' && path === '/v1/anticipated') return json(await anticipatedResponse(env.DB))
  if (request.method === 'PUT' && path === '/v1/anticipated') return json(await saveAnticipated(request, env))
  throw new HttpError(404, 'not_found')
}

export default {
  async fetch(request: Request, env: Env) {
    try {
      return await route(request, env)
    } catch (error) {
      const safe = errorCode(error)
      return json({ error: safe.code }, safe.status)
    }
  },

  /**
   * 每 10 分钟的定时任务：自动推进一批 enrichment。
   * 单轮只处理约 30 款价格 + 10 款成就（Steam 的突发限额在 40–50 请求），
   * 靠多轮把 488 款补齐；冷却中、已有运行或未配置凭据时静默跳过。
   */
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(promise: Promise<unknown>): void }) {
    ctx.waitUntil((async () => {
      try {
        await beginSyncRun(env)
        console.log('scheduled sync started')
      } catch (error) {
        const code = error instanceof HttpError ? error.code : 'scheduled_skipped'
        console.log('scheduled sync skipped:', code)
      }
    })())
  },
}





