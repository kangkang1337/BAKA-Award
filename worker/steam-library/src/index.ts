import type { D1Database, Env } from './types'
import { SteamFailure, validateSteamSecrets } from './steam'
import { HttpError, login, logout, requireAdmin, requireAllowedOrigin } from './security'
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
    errorCode: row.error_code,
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
      achievement_status, achievement_updated_at, price_status, price_region, price_currency,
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
    priceStatus: String(game.price_status),
    priceRegion: typeof game.price_region === 'string' ? game.price_region : null,
    priceCurrency: typeof game.price_currency === 'string' ? game.price_currency : null,
    priceInitial: game.price_initial === null ? null : Number(game.price_initial),
    priceFinal: game.price_final === null ? null : Number(game.price_final),
    priceExchangeRate: game.price_exchange_rate === null ? null : Number(game.price_exchange_rate),
    priceExchangeRateAt: typeof game.price_exchange_rate_at === 'string' ? game.price_exchange_rate_at : null,
    priceCheckedAt: typeof game.price_checked_at === 'string' ? game.price_checked_at : null,
  }))
  return {
    format: 'baka-steam-library', schemaVersion: 1,
    generatedAt: sync?.completed_at ?? null,
    lastSuccessfulSyncAt: sync?.completed_at ?? null,
    gameCount: Number(sync?.game_count ?? games.length),
    dataStatus: games.length ? 'ready' : 'empty',
    latestSync: presentRun(latestSync),
    games,
  }
}

async function startSync(request: Request, env: Env) {
  requireAllowedOrigin(request, env)
  await requireAdmin(request, env, true)
  validateSteamSecrets(env)
  if (!env.SYNC_WORKFLOW) throw new HttpError(503, 'sync_workflow_not_configured')

  const now = new Date()
  const staleBefore = new Date(now.getTime() - 6 * 60 * 60_000).toISOString()
  const lock = await env.DB.prepare('SELECT run_id, locked_at FROM sync_lock WHERE singleton_id=1')
    .first<{ run_id: string; locked_at: string }>()
  if (lock && lock.locked_at > staleBefore) throw new HttpError(409, 'sync_already_running')
  if (lock) {
    await env.DB.prepare(`UPDATE sync_runs SET status='failed', current_stage='failed', error_code='sync_stalled', completed_at=? WHERE id=? AND status IN ('queued','running')`)
      .bind(now.toISOString(), lock.run_id).run()
    await env.DB.prepare('DELETE FROM sync_lock WHERE singleton_id=1 AND run_id=?').bind(lock.run_id).run()
  }

  const runId = crypto.randomUUID()
  await env.DB.prepare(`INSERT INTO sync_runs (id, status, current_stage, started_at) VALUES (?, 'queued', 'queued', ?)`)
    .bind(runId, now.toISOString()).run()
  try {
    await env.DB.prepare('INSERT INTO sync_lock (singleton_id, run_id, locked_at) VALUES (1, ?, ?)')
      .bind(runId, now.toISOString()).run()
  } catch {
    await env.DB.prepare(`UPDATE sync_runs SET status='failed', current_stage='failed', error_code='sync_already_running', completed_at=? WHERE id=?`)
      .bind(new Date().toISOString(), runId).run()
    throw new HttpError(409, 'sync_already_running')
  }

  try {
    await env.SYNC_WORKFLOW.create({ id: runId, params: { runId } })
  } catch {
    await env.DB.prepare(`UPDATE sync_runs SET status='failed', current_stage='failed', error_code='sync_start_failed', completed_at=? WHERE id=?`)
      .bind(new Date().toISOString(), runId).run()
    await env.DB.prepare('DELETE FROM sync_lock WHERE singleton_id=1 AND run_id=?').bind(runId).run()
    throw new HttpError(503, 'sync_start_failed')
  }
  return json({ id: runId, status: 'queued' }, 202)
}

async function readSyncStatus(db: D1Database, id?: string) {
  const row = id
    ? await db.prepare(`SELECT id, status, current_stage, progress_current, progress_total, game_count,
        enrichment_failures, started_at, completed_at, error_code FROM sync_runs WHERE id=?`).bind(id).first<SyncRunRow>()
    : await getLatestRun(db)
  if (!row) throw new HttpError(404, 'sync_not_found')
  return { sync: presentRun(row) }
}

async function route(request: Request, env: Env) {
  const url = new URL(request.url)
  const path = url.pathname.replace(/\/+$/, '') || '/'
  if (request.method === 'GET' && path === '/v1/library') return json(await libraryResponse(env.DB))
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
}
