export interface D1Result<T = unknown> {
  results?: T[]
  success?: boolean
  meta?: { changes?: number; duration?: number; [key: string]: unknown }
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  first<T = Record<string, unknown>>(): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>
  run<T = unknown>(): Promise<D1Result<T>>
}

export interface D1Database {
  prepare(sql: string): D1PreparedStatement
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>
}

export interface WorkflowBinding {
  create(options: { id: string; params: { runId: string } }): Promise<unknown>
}

export interface Env {
  DB: D1Database
  SYNC_WORKFLOW: WorkflowBinding
  ENVIRONMENT?: string
  DEV_ORIGIN?: string
  STEAM_API_KEY?: string
  STEAM_ID64?: string
  ADMIN_PASSWORD_HASH?: string
  SESSION_SECRET?: string
}

export interface OwnedGame {
  appid: number
  name: string
  playtime_forever: number
  playtime_2weeks: number
  rtime_last_played: number
}

export interface StagedGame {
  appId: number
  name: string
  headerImage: string
  lastPlayedAt: string | null
  playtimeMinutes: number
  recentMinutes: number
}

export interface AchievementResult {
  status: 'ready' | 'unsupported' | 'unavailable' | 'failed'
  unlocked: number | null
  total: number | null
  updatedAt: string | null
  /** 全成就达成时间：最后一个成就的 unlocktime；未全成就时为 null */
  completedAt?: string | null
  schemaStatus?: 'ready' | 'unsupported' | 'failed'
  schemaCheckedAt?: string
}

export interface PriceResult {
  status: 'ready' | 'free' | 'unknown' | 'failed' | 'stale'
  region: 'cn' | 'us' | null
  currency: 'CNY' | 'USD' | null
  initial: number | null
  final: number | null
  headerImage: string | null
  exchangeRate: number | null
  exchangeRateAt: string | null
  checkedAt: string | null
}

export interface WorkflowStep {
  do<T>(name: string, callback: () => Promise<T>): Promise<T>
}

export interface WorkflowEvent<T> { payload: T }

export interface WorkflowEntrypoint<E, P> {
  env: E
  ctx: unknown
  run(event: WorkflowEvent<P>, step: WorkflowStep): Promise<unknown>
}
