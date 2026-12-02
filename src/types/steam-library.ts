export type AchievementStatus = 'ready' | 'unsupported' | 'unavailable' | 'failed' | 'pending'
export type PriceStatus = 'ready' | 'free' | 'unknown' | 'failed' | 'stale'
export type SyncStatus = 'queued' | 'running' | 'partial' | 'succeeded' | 'failed'

export interface SteamLibraryGame {
  steamAppId: number
  name: string
  headerImage: string | null
  lastPlayedAt: string | null
  playtimeMinutes: number
  recentMinutes: number
  achievementUnlocked: number | null
  achievementTotal: number | null
  achievementStatus: AchievementStatus
  achievementUpdatedAt: string | null
  priceStatus: PriceStatus
  priceRegion: string | null
  priceCurrency: string | null
  priceInitial: number | null
  priceFinal: number | null
  priceExchangeRate: number | null
  priceExchangeRateAt: string | null
  priceCheckedAt: string | null
}

export interface SteamLibrarySync {
  id: string
  status: SyncStatus
  stage: string
  progressCurrent: number
  progressTotal: number
  gameCount: number
  partialCount: number
  startedAt: string
  completedAt: string | null
  errorCode: string | null
}

export interface SteamLibraryData {
  format: 'baka-steam-library'
  schemaVersion: 1
  generatedAt: string | null
  lastSuccessfulSyncAt: string | null
  gameCount: number
  dataStatus: 'ready' | 'empty'
  latestSync: SteamLibrarySync | null
  games: SteamLibraryGame[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function nullableInteger(value: unknown): value is number | null {
  return value === null || Number.isSafeInteger(value) && Number(value) >= 0
}

function validSync(value: unknown): value is SteamLibrarySync | null {
  if (value === null) return true
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && ['queued', 'running', 'partial', 'succeeded', 'failed'].includes(String(value.status))
    && typeof value.stage === 'string'
    && Number.isSafeInteger(value.progressCurrent) && Number(value.progressCurrent) >= 0
    && Number.isSafeInteger(value.progressTotal) && Number(value.progressTotal) >= 0
    && Number.isSafeInteger(value.gameCount) && Number(value.gameCount) >= 0
    && Number.isSafeInteger(value.partialCount) && Number(value.partialCount) >= 0
    && typeof value.startedAt === 'string' && Number.isFinite(Date.parse(value.startedAt))
    && nullableString(value.completedAt)
    && nullableString(value.errorCode)
}

export function isSteamLibraryData(value: unknown): value is SteamLibraryData {
  if (!isRecord(value) || value.format !== 'baka-steam-library' || value.schemaVersion !== 1 || !Array.isArray(value.games)) return false
  if (!Number.isSafeInteger(value.gameCount) || value.gameCount !== value.games.length) return false
  if (value.dataStatus !== (value.games.length ? 'ready' : 'empty')) return false
  if (!nullableString(value.generatedAt) || !nullableString(value.lastSuccessfulSyncAt) || !validSync(value.latestSync)) return false
  return value.games.every(item => {
    if (!isRecord(item)) return false
    return Number.isSafeInteger(item.steamAppId) && Number(item.steamAppId) > 0
      && typeof item.name === 'string' && item.name.trim().length > 0
      && nullableString(item.headerImage) && nullableString(item.lastPlayedAt)
      && Number.isSafeInteger(item.playtimeMinutes) && Number(item.playtimeMinutes) >= 0
      && Number.isSafeInteger(item.recentMinutes) && Number(item.recentMinutes) >= 0
      && nullableInteger(item.achievementUnlocked) && nullableInteger(item.achievementTotal)
      && ['ready', 'unsupported', 'unavailable', 'failed', 'pending'].includes(String(item.achievementStatus))
      && nullableString(item.achievementUpdatedAt)
      && ['ready', 'free', 'unknown', 'failed', 'stale'].includes(String(item.priceStatus))
      && nullableString(item.priceRegion) && nullableString(item.priceCurrency)
      && nullableInteger(item.priceInitial) && nullableInteger(item.priceFinal)
      && (item.priceExchangeRate === null || typeof item.priceExchangeRate === 'number' && Number.isFinite(item.priceExchangeRate))
      && nullableString(item.priceExchangeRateAt) && nullableString(item.priceCheckedAt)
  })
}
