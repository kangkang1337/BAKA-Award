import type { D1Database, Env } from './types'
import { HttpError, requireAdmin, requireAllowedOrigin } from './security'

export const ANTICIPATED_STATUSES = ['planned', 'playing', 'watching', 'completed', 'unrealized'] as const
export type AnticipatedStatus = typeof ANTICIPATED_STATUSES[number]

interface GameRow {
  id: string
  year: number
  position: number
  name: string
  image: string | null
  note: string
  category: string | null
  status: string
}

export interface AnticipatedGameView {
  id: string
  name: string
  image: string | null
  note: string
  category: string | null
  status: AnticipatedStatus
}

export interface AnticipatedYearView {
  year: number
  games: AnticipatedGameView[]
}

const MAX_YEARS = 20
const MAX_GAMES_PER_YEAR = 100
const MIN_YEAR = 2000
const MAX_YEAR = 2100

function trimmed(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

/**
 * 校验并整理 PUT 的整份数据。任何不合法都抛 invalid_anticipated。
 * 返回按年份倒序、游戏保持提交顺序的结果。
 */
export function normalizeAnticipated(input: unknown): AnticipatedYearView[] {
  if (!Array.isArray(input) || input.length > MAX_YEARS) throw new HttpError(400, 'invalid_anticipated')
  const seenIds = new Set<string>()
  const seenYears = new Set<number>()
  const years: AnticipatedYearView[] = []

  for (const raw of input) {
    const rawYear = (raw as Record<string, unknown> | null)?.year
    const rawGames = (raw as Record<string, unknown> | null)?.games
    if (typeof rawYear !== 'number' || !Number.isInteger(rawYear) || rawYear < MIN_YEAR || rawYear > MAX_YEAR) {
      throw new HttpError(400, 'invalid_anticipated')
    }
    if (seenYears.has(rawYear)) throw new HttpError(400, 'invalid_anticipated')
    seenYears.add(rawYear)
    if (!Array.isArray(rawGames) || rawGames.length > MAX_GAMES_PER_YEAR) throw new HttpError(400, 'invalid_anticipated')

    const games: AnticipatedGameView[] = []
    for (const entry of rawGames) {
      const rawGame = entry as Record<string, unknown> | null
      const id = typeof rawGame?.id === 'string' ? rawGame.id.trim() : ''
      if (!id || id.length > 100 || seenIds.has(id)) throw new HttpError(400, 'invalid_anticipated')
      seenIds.add(id)

      const name = trimmed(rawGame?.name, 200)
      if (!name) throw new HttpError(400, 'invalid_anticipated')
      const status = typeof rawGame?.status === 'string' && (ANTICIPATED_STATUSES as readonly string[]).includes(rawGame.status)
        ? rawGame.status as AnticipatedStatus
        : null
      if (!status) throw new HttpError(400, 'invalid_anticipated')
      const category = typeof rawGame?.category === 'string' && rawGame.category.trim()
        ? rawGame.category.trim().slice(0, 80)
        : null
      const rawImage = typeof rawGame?.image === 'string' ? rawGame.image.trim() : ''
      // 只接受 https 或站内相对路径（单个 /，不能是 // 协议相对地址）
      const imageAllowed = !rawImage || rawImage.length <= 500
        && ((rawImage.startsWith('/') && !rawImage.startsWith('//')) || /^https:\/\//i.test(rawImage))
      if (!imageAllowed) throw new HttpError(400, 'invalid_anticipated')
      const image = rawImage || null

      games.push({ id, name, image, note: trimmed(rawGame?.note, 600), category, status })
    }
    years.push({ year: rawYear, games })
  }

  return years.sort((left, right) => right.year - left.year)
}

export async function anticipatedResponse(db: D1Database): Promise<{ years: AnticipatedYearView[] }> {
  const [yearResult, gameResult] = await Promise.all([
    db.prepare('SELECT year FROM anticipated_years ORDER BY year DESC').all<{ year: number }>(),
    db.prepare(
      'SELECT id, year, position, name, image, note, category, status FROM anticipated_games ORDER BY year DESC, position ASC',
    ).all<GameRow>(),
  ])
  const byYear = new Map<number, AnticipatedGameView[]>()
  for (const row of yearResult.results ?? []) byYear.set(row.year, [])
  for (const row of gameResult.results ?? []) {
    const list = byYear.get(row.year) ?? []
    list.push({
      id: row.id,
      name: row.name,
      image: row.image ?? null,
      note: row.note ?? '',
      category: row.category ?? null,
      status: row.status as AnticipatedStatus,
    })
    byYear.set(row.year, list)
  }
  return {
    years: [...byYear.entries()]
      .map(([year, games]) => ({ year, games }))
      .sort((left, right) => right.year - left.year),
  }
}

/** PUT /v1/anticipated：整份替换，需要管理员会话 + CSRF。 */
export async function saveAnticipated(request: Request, env: Env): Promise<{ years: AnticipatedYearView[] }> {
  await requireAllowedOrigin(request, env)
  await requireAdmin(request, env, true)
  if (Number(request.headers.get('Content-Length') ?? 0) > 200_000) throw new HttpError(413, 'request_too_large')
  // 以实际读取到的字节数为准：chunked 或伪造的 Content-Length 不能绕过上限
  const rawBody = await request.text().catch(() => '')
  if (new TextEncoder().encode(rawBody).length > 200_000) throw new HttpError(413, 'request_too_large')
  let body: { years?: unknown } | null = null
  try {
    const parsed = JSON.parse(rawBody) as unknown
    body = parsed && typeof parsed === 'object' ? parsed as { years?: unknown } : null
  } catch {
    body = null
  }
  const years = normalizeAnticipated(body?.years)
  const updatedAt = new Date().toISOString()

  const statements = [
    env.DB.prepare('DELETE FROM anticipated_games'),
    env.DB.prepare('DELETE FROM anticipated_years'),
  ]
  for (const year of years) {
    // 年份单独写一行，空年份（还没填游戏）也能保存下来
    statements.push(env.DB.prepare('INSERT INTO anticipated_years (year, updated_at) VALUES (?, ?)').bind(year.year, updatedAt))
    year.games.forEach((game, position) => {
      statements.push(env.DB.prepare(
        'INSERT INTO anticipated_games (id, year, position, name, image, note, category, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).bind(game.id, year.year, position, game.name, game.image, game.note, game.category, game.status, updatedAt))
    })
  }
  await env.DB.batch(statements)
  return anticipatedResponse(env.DB)
}
