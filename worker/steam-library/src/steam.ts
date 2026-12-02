import type { AchievementResult, Env, OwnedGame, PriceResult } from './types'

export const STEAM_OWNED_GAMES_URL = 'https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/'
const STEAM_SCHEMA_URL = 'https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/'
const STEAM_ACHIEVEMENTS_URL = 'https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/'
const STEAM_STORE_URL = 'https://store.steampowered.com/api/appdetails'
const EXCHANGE_RATE_URL = 'https://open.er-api.com/v6/latest/USD'

export class SteamFailure extends Error {
  constructor(readonly category: string) { super(category) }
}

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

async function fetchJson(url: string, categoryPrefix = 'steam') {
  let response: Response
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12_000) })
  } catch {
    throw new SteamFailure(`${categoryPrefix}-network-error`)
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new SteamFailure(`${categoryPrefix}-api-rejected`)
    throw new SteamFailure(`${categoryPrefix}-http-error`)
  }
  try {
    const result: unknown = await response.json()
    const parsed = object(result)
    if (!parsed) throw new Error('invalid')
    return parsed
  } catch {
    throw new SteamFailure(`${categoryPrefix}-response-invalid`)
  }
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

export async function getAchievementProgress(env: Env, appId: number, cachedSchema?: { total: number | null; status: 'ready' | 'unsupported' | 'failed'; checkedAt: string } | null): Promise<AchievementResult> {
  let total: number | null = null
  let schemaStatus: 'ready' | 'unsupported' | 'failed'
  let schemaCheckedAt: string | undefined
  const cacheFresh = cachedSchema && cachedSchema.status !== 'failed'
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
    if (!Array.isArray(playerstats.achievements) || playerstats.achievements.length !== total || !playerstats.achievements.every(entry => {
      const item = object(entry)
      return item && (item.achieved === 0 || item.achieved === 1)
    })) {
      return { status: 'failed', unlocked: null, total, updatedAt: null, schemaStatus, schemaCheckedAt }
    }
    const unlocked = playerstats.achievements.reduce((count: number, entry) => count + (object(entry)!.achieved === 1 ? 1 : 0), 0)
    return { status: 'ready', unlocked, total, updatedAt: new Date().toISOString(), schemaStatus, schemaCheckedAt }
  } catch (error) {
    if (error instanceof SteamFailure && error.category === 'steam-api-rejected') {
      return { status: 'unavailable', unlocked: null, total, updatedAt: new Date().toISOString(), schemaStatus, schemaCheckedAt }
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
}

async function getStorePrice(appId: number, region: 'cn' | 'us'): Promise<StorePrice> {
  const url = new URL(STEAM_STORE_URL)
  url.searchParams.set('appids', String(appId))
  url.searchParams.set('cc', region)
  url.searchParams.set('l', 'schinese')
  const payload = await fetchJson(url.toString(), 'store')
  const result = object(payload[String(appId)])
  if (!result || result.success !== true) return { kind: 'unavailable', initial: null, final: null, currency: null }
  const data = object(result.data)
  if (!data) throw new SteamFailure('store-response-invalid')
  const overview = object(data.price_overview)
  if (overview) {
    const currency = overview.currency
    const initial = overview.initial
    const final = overview.final
    const expectedCurrency = region === 'cn' ? 'CNY' : 'USD'
    if (currency === expectedCurrency && Number.isSafeInteger(initial) && Number(initial) >= 0 && Number.isSafeInteger(final) && Number(final) >= 0) {
      return { kind: 'priced', initial: Number(initial), final: Number(final), currency: expectedCurrency }
    }
  }
  if (data.is_free === true) return { kind: 'free', initial: 0, final: 0, currency: 'CNY' }
  return { kind: 'unavailable', initial: null, final: null, currency: null }
}

export async function getStoreEstimate(appId: number, exchange: { rate: number; fetchedAt: string } | null): Promise<PriceResult> {
  const checkedAt = new Date().toISOString()
  let requestFailure: SteamFailure | null = null
  try {
    const china = await getStorePrice(appId, 'cn')
    if (china.kind === 'free') return { status: 'free', region: 'cn', currency: 'CNY', initial: 0, final: 0, exchangeRate: null, exchangeRateAt: null, checkedAt }
    if (china.kind === 'priced') return { status: 'ready', region: 'cn', currency: 'CNY', initial: china.initial, final: china.final, exchangeRate: null, exchangeRateAt: null, checkedAt }
  } catch (error) {
    requestFailure = error instanceof SteamFailure ? error : new SteamFailure('store-request-failed')
  }
  try {
    const us = await getStorePrice(appId, 'us')
    if (us.kind === 'free') return { status: 'free', region: 'us', currency: 'CNY', initial: 0, final: 0, exchangeRate: null, exchangeRateAt: null, checkedAt }
    if (us.kind === 'priced' && exchange) {
      return {
        status: 'ready', region: 'us', currency: 'CNY',
        initial: Math.round(us.initial! * exchange.rate), final: Math.round(us.final! * exchange.rate),
        exchangeRate: exchange.rate, exchangeRateAt: exchange.fetchedAt, checkedAt,
      }
    }
    if (requestFailure) throw requestFailure
    return { status: 'unknown', region: null, currency: null, initial: null, final: null, exchangeRate: null, exchangeRateAt: null, checkedAt }
  } catch (error) {
    if (error instanceof SteamFailure) throw error
    throw new SteamFailure('store-request-failed')
  }
}
