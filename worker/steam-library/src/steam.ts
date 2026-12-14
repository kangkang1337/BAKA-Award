import type { AchievementResult, Env, OwnedGame, PriceResult } from './types'

export const STEAM_OWNED_GAMES_URL = 'https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/'
const STEAM_SCHEMA_URL = 'https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/'
const STEAM_ACHIEVEMENTS_URL = 'https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/'
const STEAM_STORE_URL = 'https://store.steampowered.com/api/appdetails'
/** 商店数据的官方 API 入口：与 Steam Web API 同域，数据中心出口不会被 storefront 直接拒绝。 */
export const STEAM_BROWSE_URL = 'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/'
const EXCHANGE_RATE_URL = 'https://open.er-api.com/v6/latest/USD'

/** Steam CDN 主机白名单：shared.* 走新路径，cdn.* 走旧路径。 */
export const STEAM_CDN_HOSTS = [
  'shared.steamstatic.com',
  'shared.fastly.steamstatic.com',
  'shared.cloudflare.steamstatic.com',
  'shared.akamai.steamstatic.com',
  'cdn.cloudflare.steamstatic.com',
  'cdn.akamai.steamstatic.com',
] as const

/**
 * 全局请求节流。Steam Web API 对同一出口 IP 的突发请求很敏感：实测一次全库同步
 * （488 款 × 2 个请求）在约 40 款之后就整段被拒，剩余记录全部落成 failed。
 *
 * 三个机制配合：
 *   1. 请求之间固定 150 ms 间隔；
 *   2. 429 / 5xx 触发全局冷却（所有并发一起等），退避期间不再连续撞墙；
 *   3. 连续失败 50 次才熔断跳过，阈值不能太低——20 次只有约 10 款游戏，
 *      一次抖动就会让整库被判死，反而把上一轮的 failed 原样写回去。
 */
const REQUEST_INTERVAL_MS = 700
const MAX_CONSECUTIVE_FAILURES = 80
const THROTTLE_COOLDOWN_MS = 10_000
const SERVER_COOLDOWN_MS = 2_000
const requestState = { nextAt: 0, coolDownUntil: 0, consecutiveFailures: 0 }

export function resetSteamRequestState() {
  requestState.nextAt = 0
  requestState.coolDownUntil = 0
  requestState.consecutiveFailures = 0
}

/** 连续失败过多时返回 true：调用方应停止继续请求，避免把剩余记录全部刷成失败。 */
export function steamRequestsBlocked() {
  return requestState.consecutiveFailures >= MAX_CONSECUTIVE_FAILURES
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function waitForSlot() {
  const now = Date.now()
  const wait = Math.max(requestState.nextAt - now, requestState.coolDownUntil - now)
  if (wait > 0) await sleep(wait)
  requestState.nextAt = Date.now() + REQUEST_INTERVAL_MS
}

export class SteamFailure extends Error {
  readonly category: string
  readonly status?: number

  // 显式赋值而不是构造参数属性：Node 的类型剥离（strip-only）不支持 parameter property，
  // 保持这种写法才能让 src/steam.ts 直接在本地 node:test 里跑。
  constructor(category: string, status?: number) {
    super(category)
    this.category = category
    this.status = status
  }
}

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

async function fetchJson(url: string, categoryPrefix = 'steam') {
  if (steamRequestsBlocked()) throw new SteamFailure(`${categoryPrefix}-rate-limited`)
  const retryableStatus = (status: number) => status === 408 || status === 425 || status === 429 || status >= 500
  const attempts = 3
  let lastFailure: SteamFailure = new SteamFailure(`${categoryPrefix}-http-error`)
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    await waitForSlot()
    let response: Response
    try {
      response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10_000) })
    } catch {
      lastFailure = new SteamFailure(`${categoryPrefix}-network-error`)
      if (attempt < attempts - 1) {
        await sleep(800 * (attempt + 1))
        continue
      }
      break
    }
    if (!response.ok) {
      void response.body?.cancel()
      if (retryableStatus(response.status)) {
        lastFailure = new SteamFailure(`${categoryPrefix}-http-error`, response.status)
        // 429 是明确的限流信号：让所有并发一起冷却，而不是各自撞墙；5xx 只做短冷却
        const isThrottled = response.status === 429
        requestState.coolDownUntil = Date.now() + (isThrottled ? THROTTLE_COOLDOWN_MS : SERVER_COOLDOWN_MS)
        if (attempt < attempts - 1) {
          await sleep(isThrottled ? 2_000 * 2 ** attempt : 800 * (attempt + 1))
          continue
        }
        break
      }
      if (response.status === 401 || response.status === 403) throw new SteamFailure(`${categoryPrefix}-api-rejected`, response.status)
      if (response.status === 404) throw new SteamFailure(`${categoryPrefix}-not-found`, response.status)
      throw new SteamFailure(`${categoryPrefix}-http-error`, response.status)
    }
    try {
      const result: unknown = await response.json()
      const parsed = object(result)
      if (!parsed) throw new Error('invalid')
      requestState.consecutiveFailures = 0
      return parsed
    } catch {
      lastFailure = new SteamFailure(`${categoryPrefix}-response-invalid`)
      if (attempt < attempts - 1) {
        await sleep(800 * (attempt + 1))
        continue
      }
      break
    }
  }
  requestState.consecutiveFailures += 1
  throw lastFailure
}

export function validateSteamSecrets(env: Env) {
  if (!env.STEAM_API_KEY || !/^[A-F0-9]{32}$/i.test(env.STEAM_API_KEY)) throw new SteamFailure('steam-config-invalid')
  if (!env.STEAM_ID64 || !/^\d{17}$/.test(env.STEAM_ID64)) throw new SteamFailure('steam-config-invalid')
}

export async function getOwnedGames(env: Env): Promise<OwnedGame[]> {
  validateSteamSecrets(env)
  const url = new URL(STEAM_OWNED_GAMES_URL)
  url.searchParams.set('key', env.STEAM_API_KEY!)
  url.searchParams.set('steamid', env.STEAM_ID64!)
  url.searchParams.set('include_appinfo', '1')
  url.searchParams.set('include_played_free_games', '1')
  url.searchParams.set('include_free_sub', '1')
  url.searchParams.set('include_extended_appinfo', '0')
  const payload = await fetchJson(url.toString())
  const response = object(payload.response)
  if (!response || !Array.isArray(response.games) || !Number.isInteger(response.game_count)) throw new SteamFailure('steam-response-invalid')
  if (response.game_count !== response.games.length) throw new SteamFailure('steam-response-invalid')
  const seen = new Set<number>()
  const games: OwnedGame[] = []
  for (const item of response.games) {
    const game = object(item)
    const appid = game?.appid
    const name = game?.name
    const total = game?.playtime_forever
    const recent = game?.playtime_2weeks ?? 0
    const lastPlayed = game?.rtime_last_played ?? 0
    if (!Number.isSafeInteger(appid) || Number(appid) <= 0 || seen.has(Number(appid)) || typeof name !== 'string' || !name.trim()
      || !Number.isSafeInteger(total) || Number(total) < 0 || !Number.isSafeInteger(recent) || Number(recent) < 0
      || !Number.isSafeInteger(lastPlayed) || Number(lastPlayed) < 0) {
      throw new SteamFailure('steam-data-invalid')
    }
    seen.add(Number(appid))
    games.push({ appid: Number(appid), name: name.trim(), playtime_forever: Number(total), playtime_2weeks: Number(recent), rtime_last_played: Number(lastPlayed) })
  }
  return games
}

function apiUrl(endpoint: string, env: Env, appId: number) {
  const url = new URL(endpoint)
  url.searchParams.set('key', env.STEAM_API_KEY!)
  url.searchParams.set('steamid', env.STEAM_ID64!)
  url.searchParams.set('appid', String(appId))
  return url.toString()
}


/** 全成就时取最后一个成就的解锁时间；没全成就或数据异常时返回 null */
function completionTime(achievements: unknown[], unlocked: number, total: number): string | null {
  if (unlocked <= 0 || unlocked !== total) return null
  let latest = 0
  for (const entry of achievements) {
    const item = object(entry)
    if (item?.achieved !== 1) continue
    const time = Number(item.unlocktime)
    if (Number.isFinite(time) && time > latest) latest = time
  }
  return latest > 0 ? new Date(latest * 1000).toISOString() : null
}
const STEAM_BADGES_URL = 'https://api.steampowered.com/IPlayerService/GetBadges/v1/'

export interface SteamBadge {
  badgeId: number
  /** 游戏徽章的 badgeid 固定为 1，靠 appid 区分；活动 / 年限徽章没有 appid */
  appId: number | null
  level: number
  xp: number
  scarcity: number | null
  completionTime: string | null
}

export interface SteamBadgeSummary {
  playerXp: number
  playerLevel: number
  xpNeeded: number
  badges: SteamBadge[]
}

/**
 * IPlayerService/GetBadges：公开接口，不需要登录态。
 * 游戏徽章的 badgeId 通常等于 appid，活动徽章是别的编号，页面上按这个区分。
 */
export async function getBadges(env: Env): Promise<SteamBadgeSummary> {  validateSteamSecrets(env)
  const url = new URL(STEAM_BADGES_URL)
  url.searchParams.set('key', env.STEAM_API_KEY!)
  url.searchParams.set('steamid', env.STEAM_ID64!)
  const payload = await fetchJson(url.toString(), 'badges')
  const response = object(payload.response)
  if (!response) throw new SteamFailure('steam-response-invalid')

  const playerXp = Number(response.player_xp ?? 0)
  const playerLevel = Number(response.player_level ?? 0)
  const nextLevel = Number(response.player_xp_needed_to_level_up ?? 0)
  if (!Number.isFinite(playerXp) || !Number.isFinite(playerLevel)) throw new SteamFailure('steam-data-invalid')

  const badges: SteamBadge[] = []
  for (const item of Array.isArray(response.badges) ? response.badges : []) {
    const entry = object(item)
    const badgeId = entry?.badgeid
    if (!Number.isSafeInteger(badgeId)) continue
    const xp = Number(entry?.xp ?? 0)
    const level = Number(entry?.level ?? 0)
    const appid = entry?.appid
    const scarcity = entry?.scarcity
    const completion = entry?.completion_time
    badges.push({
      badgeId: Number(badgeId),
      appId: Number.isSafeInteger(appid) && Number(appid) > 0 ? Number(appid) : null,
      level: Number.isFinite(level) ? level : 0,
      xp: Number.isFinite(xp) ? xp : 0,
      scarcity: Number.isFinite(Number(scarcity)) && Number(scarcity) > 0 ? Number(scarcity) : null,
      completionTime: Number.isFinite(Number(completion)) && Number(completion) > 0
        ? new Date(Number(completion) * 1000).toISOString()
        : null,
    })
  }

  return {
    playerXp,
    playerLevel,
    // player_xp_needed_to_level_up 本身就是「还差多少经验」，不是下一级的总门槛
    xpNeeded: Number.isFinite(nextLevel) ? Math.max(0, nextLevel) : 0,
    badges,
  }
}

export async function getAchievementProgress(env: Env, appId: number, cachedSchema?: { total: number | null; status: 'ready' | 'unsupported' | 'failed'; checkedAt: string } | null, forceSchemaRefresh = false): Promise<AchievementResult> {
  let total: number | null = null
  let schemaStatus: 'ready' | 'unsupported' | 'failed'
  let schemaCheckedAt: string | undefined
  const cacheFresh = !forceSchemaRefresh && cachedSchema && cachedSchema.status !== 'failed'
    && Date.now() - Date.parse(cachedSchema.checkedAt) < (cachedSchema.status === 'unsupported' ? 90 : 180) * 86_400_000

  if (cacheFresh) {
    total = cachedSchema!.total
    schemaStatus = cachedSchema!.status
    schemaCheckedAt = cachedSchema!.checkedAt
  } else {
    let payload: Record<string, unknown>
    try {
      payload = await fetchJson(apiUrl(STEAM_SCHEMA_URL, env, appId))
    } catch (error) {
      if (error instanceof SteamFailure && error.status === 404) {
        return { status: 'unsupported', unlocked: null, total: 0, updatedAt: new Date().toISOString(), schemaStatus: 'unsupported', schemaCheckedAt: new Date().toISOString() }
      }
      if (error instanceof SteamFailure && error.category === 'steam-api-rejected') {
        // 403 大多是限流或权限抖动，不等于「这台机器上没有玩家数据」。
        // 按可重试处理，否则一次偶发 403 会让这款游戏在 7 天窗口里一直显示「玩家数据不可用」。
        return { status: 'failed', unlocked: null, total: null, updatedAt: null, schemaStatus: 'failed', schemaCheckedAt: new Date().toISOString() }
      }
      return { status: 'failed', unlocked: null, total: null, updatedAt: null, schemaStatus: 'failed', schemaCheckedAt: new Date().toISOString() }
    }
    const game = object(payload.game)
    const stats = object(game?.availableGameStats)
    const achievements = stats?.achievements
    if (!game) return { status: 'failed', unlocked: null, total: null, updatedAt: null, schemaStatus: 'failed', schemaCheckedAt: new Date().toISOString() }
    if (achievements === undefined) {
      total = 0
      schemaStatus = 'unsupported'
    } else if (Array.isArray(achievements) && achievements.every(entry => object(entry) !== null)) {
      total = achievements.length
      schemaStatus = total === 0 ? 'unsupported' : 'ready'
    } else {
      return { status: 'failed', unlocked: null, total: null, updatedAt: null, schemaStatus: 'failed', schemaCheckedAt: new Date().toISOString() }
    }
    schemaCheckedAt = new Date().toISOString()
  }

  if (schemaStatus === 'unsupported' || total === 0) {
    return { status: 'unsupported', unlocked: null, total: 0, updatedAt: new Date().toISOString(), schemaStatus: 'unsupported', schemaCheckedAt }
  }

  try {
    const payload = await fetchJson(apiUrl(STEAM_ACHIEVEMENTS_URL, env, appId))
    const playerstats = object(payload.playerstats)
    if (!playerstats || playerstats.success !== true) {
      return { status: 'unavailable', unlocked: null, total, updatedAt: new Date().toISOString(), schemaStatus, schemaCheckedAt }
    }
    if (!Array.isArray(playerstats.achievements) || !playerstats.achievements.every(entry => {
      const item = object(entry)
      return item && (item.achieved === 0 || item.achieved === 1)
    })) {
      return { status: 'failed', unlocked: null, total, updatedAt: null, schemaStatus, schemaCheckedAt }
    }
    const unlocked = playerstats.achievements.reduce((count: number, entry) => count + (object(entry)!.achieved === 1 ? 1 : 0), 0)
    const reportedTotal = playerstats.achievements.length
    // 全成就时，达成时间 = 最后一个解锁的成就的时间
    const completedAt = completionTime(playerstats.achievements, unlocked, reportedTotal)
    if (reportedTotal !== total) {
      // 缓存里的 schema 可能已过期（游戏后来新增了成就），先强制刷新一次
      if (cacheFresh && !forceSchemaRefresh) return getAchievementProgress(env, appId, null, true)
      // 仍然不一致时以玩家数据为准：Steam 的 schema 条数与玩家成就条数偶尔天然不同，
      // 不该因此把整款游戏判成 failed（这类失败会表现为「一个成就都没有」）
      return { status: 'ready', unlocked, total: reportedTotal, updatedAt: new Date().toISOString(), completedAt, schemaStatus, schemaCheckedAt }
    }
    return { status: 'ready', unlocked, total, updatedAt: new Date().toISOString(), completedAt, schemaStatus, schemaCheckedAt }
  } catch (error) {
    if (error instanceof SteamFailure) {
      // 404：这款游戏在成就服务里没有条目，是终态
      if (error.status === 404) {
        return { status: 'unavailable', unlocked: null, total, updatedAt: new Date().toISOString(), schemaStatus, schemaCheckedAt }
      }
      // 401/403：多半是限流或权限抖动，按可重试处理，否则一次偶发拒绝会冻住整轮窗口
      if (error.category === 'steam-api-rejected') {
        return { status: 'failed', unlocked: null, total, updatedAt: null, schemaStatus: 'failed', schemaCheckedAt: new Date().toISOString() }
      }
    }
    return { status: 'failed', unlocked: null, total, updatedAt: null, schemaStatus, schemaCheckedAt }
  }
}

export async function getExchangeRate() {
  try {
    const payload = await fetchJson(EXCHANGE_RATE_URL, 'exchange')
    const rates = object(payload.rates)
    const rate = rates?.CNY
    if (payload.result !== 'success' || typeof rate !== 'number' || !Number.isFinite(rate) || rate < 1 || rate > 20) return null
    return { rate, fetchedAt: new Date().toISOString(), source: 'open.er-api.com' }
  } catch {
    return null
  }
}

interface StorePrice {
  kind: 'priced' | 'free' | 'unavailable'
  initial: number | null
  final: number | null
  currency: 'CNY' | 'USD' | null
  headerImage: string | null
}

function storeHeaderImage(value: unknown, appId: number) {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    const hostAllowed = (STEAM_CDN_HOSTS as readonly string[]).includes(url.hostname)
    const itemPath = url.pathname.startsWith(`/store_item_assets/steam/apps/${appId}/`)
    const legacyPath = url.pathname === `/steam/apps/${appId}/header.jpg`
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && hostAllowed && (itemPath || legacyPath) ? url.toString() : null
  } catch {
    return null
  }
}

async function getStorePrice(appId: number, region: 'cn' | 'us'): Promise<StorePrice> {
  const url = new URL(STEAM_STORE_URL)
  url.searchParams.set('appids', String(appId))
  url.searchParams.set('cc', region)
  url.searchParams.set('l', 'schinese')
  const payload = await fetchJson(url.toString(), 'store')
  const result = object(payload[String(appId)])
  if (!result || result.success !== true) return { kind: 'unavailable', initial: null, final: null, currency: null, headerImage: null }
  const data = object(result.data)
  if (!data) throw new SteamFailure('store-response-invalid')
  const headerImage = storeHeaderImage(data.header_image, appId)
  const overview = object(data.price_overview)
  if (overview) {
    const currency = overview.currency
    const initial = overview.initial
    const final = overview.final
    const expectedCurrency = region === 'cn' ? 'CNY' : 'USD'
    if (currency === expectedCurrency && Number.isSafeInteger(initial) && Number(initial) >= 0 && Number.isSafeInteger(final) && Number(final) >= 0) {
      return { kind: 'priced', initial: Number(initial), final: Number(final), currency: expectedCurrency, headerImage }
    }
  }
  if (data.is_free === true) return { kind: 'free', initial: 0, final: 0, currency: 'CNY', headerImage }
  return { kind: 'unavailable', initial: null, final: null, currency: null, headerImage }
}

interface BrowsePrice {
  currency: string
  initial: number
  final: number
}

function readBrowsePrice(value: unknown): BrowsePrice | null {
  const price = object(value)
  if (!price) return null
  const currency = typeof price.currency_code === 'string' ? price.currency_code : null
  const initial = Number.isSafeInteger(price.original_price) ? Number(price.original_price) : null
  const final = Number.isSafeInteger(price.final_price) ? Number(price.final_price) : null
  if (!currency || initial === null || final === null || initial < 0 || final < 0) return null
  return { currency, initial, final }
}

function browseItemPrice(item: Record<string, unknown>): BrowsePrice | null {
  const best = readBrowsePrice(object(item.best_purchase_option)?.price)
  if (best) return best
  const options = Array.isArray(item.purchase_options) ? item.purchase_options : []
  for (const option of options) {
    const price = readBrowsePrice(object(option)?.price)
    if (price) return price
  }
  return null
}

function emptyPrice(status: PriceResult['status'], checkedAt: string, headerImage: string | null): PriceResult {
  return { status, region: null, currency: null, initial: null, final: null, headerImage, exchangeRate: null, exchangeRateAt: null, checkedAt }
}

/**
 * 解析 IStoreBrowseService/GetItems 的响应。结构不可识别时返回 null，调用方据此回退到
 * storefront appdetails（后者对数据中心出口通常不可用，只作兜底）。
 */
export function parseStoreBrowseResponse(
  payload: unknown,
  exchange: { rate: number; fetchedAt: string } | null,
  checkedAt: string,
): Map<number, PriceResult> | null {
  const response = object(object(payload)?.response)
  if (!response) return null
  const items = Array.isArray(response.store_items) ? response.store_items
    : Array.isArray(response.items) ? response.items
      : null
  if (!items) return null
  const result = new Map<number, PriceResult>()
  for (const raw of items) {
    const item = object(raw)
    if (!item) continue
    const appId = Number.isSafeInteger(item.appid) ? Number(item.appid)
      : Number.isSafeInteger(item.id) ? Number(item.id)
        : null
    if (appId === null || appId <= 0) continue
    const headerImage = storeHeaderImage(object(item.assets)?.header, appId)
    if (item.success === 0 || item.success === false) {
      result.set(appId, emptyPrice('unknown', checkedAt, headerImage))
      continue
    }
    const price = browseItemPrice(item)
    if (!price) {
      result.set(appId, item.is_free === true
        ? { status: 'free', region: 'cn', currency: 'CNY', initial: 0, final: 0, headerImage, exchangeRate: null, exchangeRateAt: null, checkedAt }
        : emptyPrice('unknown', checkedAt, headerImage))
      continue
    }
    const free = price.final === 0
    if (price.currency === 'CNY') {
      result.set(appId, {
        status: free ? 'free' : 'ready', region: 'cn', currency: 'CNY',
        initial: price.initial, final: price.final, headerImage, exchangeRate: null, exchangeRateAt: null, checkedAt,
      })
      continue
    }
    if (price.currency === 'USD' && exchange) {
      result.set(appId, {
        status: free ? 'free' : 'ready', region: 'us', currency: 'CNY',
        initial: Math.round(price.initial * exchange.rate), final: Math.round(price.final * exchange.rate),
        headerImage, exchangeRate: exchange.rate, exchangeRateAt: exchange.fetchedAt, checkedAt,
      })
      continue
    }
    result.set(appId, emptyPrice('unknown', checkedAt, headerImage))
  }
  return result
}

/**
 * 构造批量价格请求。
 *
 * 注意：IStoreBrowseService 用的是 Steam 标准下标参数（`ids[0][appid]`），
 * **不是** `input_json`——用 input_json 会得到一个不含任何条目的空响应，
 * 表现就是整库价格全部落成 failed。
 */
export function buildStoreBrowseUrl(apiKey: string, appIds: number[], countryCode = 'CN') {
  const url = new URL(STEAM_BROWSE_URL)
  url.searchParams.set('key', apiKey)
  appIds.forEach((appid, index) => url.searchParams.set(`ids[${index}][appid]`, String(appid)))
  url.searchParams.set('context[language]', 'schinese')
  url.searchParams.set('context[country_code]', countryCode)
  // 响应里是否有价格取决于这几个 data_request 开关
  url.searchParams.set('data_request[include_all_purchase_options]', 'true')
  url.searchParams.set('data_request[include_best_purchase_option]', 'true')
  url.searchParams.set('data_request[include_assets]', 'true')
  return url
}

/** 备用参数风格：部分 Steam 端点只认 input_json，留作第二通道。 */
export function buildStoreBrowseJsonUrl(apiKey: string, appIds: number[], countryCode = 'CN') {
  const url = new URL(STEAM_BROWSE_URL)
  url.searchParams.set('key', apiKey)
  url.searchParams.set('input_json', JSON.stringify({
    ids: appIds.map(appid => ({ appid })),
    context: { language: 'schinese', country_code: countryCode, steam_realm: 1 },
    data_request: { include_all_purchase_options: true, include_best_purchase_option: true, include_assets: true },
  }))
  return url
}

export interface BrowseProbe {
  ok: boolean
  itemCount: number
  itemKeys: string[]
  error?: string
  status?: number
}

export interface AchievementProbe {
  appId: number
  schemaOk: boolean
  schemaTotal: number | null
  schemaError?: string
  playerOk: boolean
  playerTotal: number | null
  playerError?: string
}

/**
 * 诊断用：分别统计 schema 与玩家成就的原始结果，用来区分「请求被拒（429/5xx）」
 * 和「两边条数天然不同」这两种都会表现为 failed 的情况。
 */
export async function probeAchievements(env: Env, appIds: number[]): Promise<AchievementProbe[]> {
  requestState.consecutiveFailures = 0
  requestState.coolDownUntil = 0
  const results: AchievementProbe[] = []
  for (const appId of appIds) {
    const entry: AchievementProbe = { appId, schemaOk: false, schemaTotal: null, playerOk: false, playerTotal: null }
    try {
      const schema = await fetchJson(apiUrl(STEAM_SCHEMA_URL, env, appId), 'probe-schema')
      const achievements = object(object(schema.game)?.availableGameStats)?.achievements
      entry.schemaOk = true
      entry.schemaTotal = Array.isArray(achievements) ? achievements.length : null
    } catch (error) {
      entry.schemaError = error instanceof SteamFailure ? `${error.category}${error.status ? `:${error.status}` : ''}` : 'unknown'
    }
    try {
      const payload = await fetchJson(apiUrl(STEAM_ACHIEVEMENTS_URL, env, appId), 'probe-player')
      const playerstats = object(payload.playerstats)
      entry.playerOk = playerstats?.success === true
      entry.playerTotal = Array.isArray(playerstats?.achievements) ? playerstats.achievements.length : null
      if (typeof playerstats?.error === 'string') entry.playerError = playerstats.error
    } catch (error) {
      entry.playerError = error instanceof SteamFailure ? `${error.category}${error.status ? `:${error.status}` : ''}` : 'unknown'
    }
    results.push(entry)
  }
  return results
}

/** 诊断用：跑一次最小批量请求，把失败原因分类暴露出来（不含任何密钥）。 */
export async function probeStoreBrowse(env: Env, appIds: number[]): Promise<BrowseProbe> {
  requestState.consecutiveFailures = 0
  requestState.coolDownUntil = 0
  try {
    const payload = await fetchJson(buildStoreBrowseUrl(env.STEAM_API_KEY!, appIds).toString(), 'browse-probe')
    const response = object(object(payload)?.response)
    const items = Array.isArray(response?.store_items) ? response.store_items
      : Array.isArray(response?.items) ? response.items
        : null
    const first = items && items.length ? object(items[0]) : null
    return { ok: Boolean(items), itemCount: items?.length ?? 0, itemKeys: first ? Object.keys(first) : [] }
  } catch (error) {
    return {
      ok: false,
      itemCount: 0,
      itemKeys: [],
      error: error instanceof SteamFailure ? error.category : 'unknown',
      status: error instanceof SteamFailure ? error.status : undefined,
    }
  }
}

export async function getStoreEstimate(appId: number, exchange: { rate: number; fetchedAt: string } | null): Promise<PriceResult> {
  const checkedAt = new Date().toISOString()
  let requestFailure: SteamFailure | null = null
  let headerImage: string | null = null
  try {
    const china = await getStorePrice(appId, 'cn')
    headerImage = china.headerImage
    if (china.kind === 'free') return { status: 'free', region: 'cn', currency: 'CNY', initial: 0, final: 0, headerImage, exchangeRate: null, exchangeRateAt: null, checkedAt }
    if (china.kind === 'priced') return { status: 'ready', region: 'cn', currency: 'CNY', initial: china.initial, final: china.final, headerImage, exchangeRate: null, exchangeRateAt: null, checkedAt }
  } catch (error) {
    requestFailure = error instanceof SteamFailure ? error : new SteamFailure('store-request-failed')
  }
  try {
    const us = await getStorePrice(appId, 'us')
    headerImage = us.headerImage ?? headerImage
    if (us.kind === 'free') return { status: 'free', region: 'us', currency: 'CNY', initial: 0, final: 0, headerImage, exchangeRate: null, exchangeRateAt: null, checkedAt }
    if (us.kind === 'priced' && exchange) {
      return {
        status: 'ready', region: 'us', currency: 'CNY',
        initial: Math.round(us.initial! * exchange.rate), final: Math.round(us.final! * exchange.rate),
        headerImage, exchangeRate: exchange.rate, exchangeRateAt: exchange.fetchedAt, checkedAt,
      }
    }
    if (requestFailure) return { status: 'failed', region: null, currency: null, initial: null, final: null, headerImage, exchangeRate: null, exchangeRateAt: null, checkedAt }
    return { status: 'unknown', region: null, currency: null, initial: null, final: null, headerImage, exchangeRate: null, exchangeRateAt: null, checkedAt }
  } catch (error) {
    if (error instanceof SteamFailure) {
      return { status: 'failed', region: null, currency: null, initial: null, final: null, headerImage, exchangeRate: null, exchangeRateAt: null, checkedAt }
    }
    return { status: 'failed', region: null, currency: null, initial: null, final: null, headerImage, exchangeRate: null, exchangeRateAt: null, checkedAt }
  }
}


/**
 * 特殊徽章（活动 / 年限）的图标只能从社区徽章页抓。
 * 游戏徽章的 badgeid 固定是 1，跳过以免错配——那类用游戏封面代替。
 */
export async function fetchBadgeIcons(env: Env): Promise<Map<string, string>> {
  const icons = new Map<string, string>()
  const steamid = env.STEAM_ID64
  if (!steamid) return icons
  for (let page = 1; page <= 3; page += 1) {
    try {
      const response = await fetch(`https://steamcommunity.com/profiles/${steamid}/badges/?p=${page}`, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BAKA-AWARD/1.0)' },
      })
      if (!response.ok) break
      const html = await response.text()
      for (const match of html.matchAll(/data-delayed-image="([^"]+)"/g)) {
        const url = match[1]
        // 游戏徽章：community_assets/images/items/<appid>/<hash>.png
        const byApp = url.match(/\/items\/(\d+)\//)
        if (byApp) { icons.set(`app:${byApp[1]}`, url); continue }
        // 活动 / 年限徽章：public/images/badges/<badgeid>_<name>/level_XX.png
        const byBadge = url.match(/\/badges\/(\d+)_/)
        if (byBadge) icons.set(`badge:${byBadge[1]}`, url)
      }
    } catch {
      break
    }
  }
  return icons
}


