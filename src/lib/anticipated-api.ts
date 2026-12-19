import type { AnticipatedGame, AnticipatedYear } from '../data/anticipated'

const BASE_URL = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`
const API_ROOT = new URL(`${BASE_URL}v1/`, window.location.origin)

async function apiRequest(path: string, init: RequestInit = {}) {
  const response = await fetch(new URL(path, API_ROOT), {
    ...init,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json', ...init.headers },
  })
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const code = payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string' ? payload.error : ''
    throw new Error(`${response.status}:${code}`)
  }
  return payload
}

function isGame(value: unknown): value is AnticipatedGame {
  if (!value || typeof value !== 'object') return false
  const game = value as Record<string, unknown>
  return typeof game.id === 'string' && typeof game.name === 'string' && typeof game.note === 'string' && typeof game.status === 'string'
}

function readYears(payload: unknown): AnticipatedYear[] | null {
  if (!payload || typeof payload !== 'object') return null
  const years = (payload as { years?: unknown }).years
  if (!Array.isArray(years)) return null
  const valid = years.every(year => year && typeof year === 'object'
    && typeof (year as { year?: unknown }).year === 'number'
    && Array.isArray((year as { games?: unknown }).games)
    && ((year as { games: unknown[] }).games).every(isGame))
  return valid ? years as AnticipatedYear[] : null
}

/** 读取全部年份；失败时调用方可以退回 ANTICIPATED_FALLBACK。 */
export async function loadAnticipated(): Promise<AnticipatedYear[]> {
  const years = readYears(await apiRequest('anticipated'))
  if (!years) throw new Error('invalid_anticipated_response')
  return years
}

/** 整份保存（需要管理会话 + CSRF）。返回服务端整理后的数据。 */
export async function saveAnticipated(years: AnticipatedYear[], csrfToken: string): Promise<AnticipatedYear[]> {
  const payload = await apiRequest('anticipated', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ years }),
  })
  const saved = readYears(payload)
  if (!saved) throw new Error('invalid_anticipated_response')
  return saved
}

export async function loginAdmin(password: string): Promise<string> {
  const payload = await apiRequest('auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  }) as { csrfToken?: unknown }
  if (typeof payload?.csrfToken !== 'string' || !payload.csrfToken) throw new Error('invalid_auth_response')
  return payload.csrfToken
}

export function anticipatedErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : ''
  if (message.includes('invalid_credentials')) return '密码不正确，请再试一次'
  if (message.includes('admin_session')) return '会话已过期，请重新登录'
  if (message.includes('csrf_rejected')) return '会话已过期，请重新登录'
  if (message.includes('origin_rejected')) return '请求来源未通过验证'
  if (message.includes('login_temporarily_locked')) return '尝试次数过多，请稍后再试'
  if (message.includes('invalid_anticipated')) return '数据格式不合法（名字不能为空、状态要在列表里）'
  if (message.includes('invalid_auth_response')) return '登录没有返回会话，请稍后重试'
  if (message.includes('invalid_anticipated_response')) return '返回的数据不符合预期'
  return '暂时无法完成请求，请稍后重试'
}

/** 管理会话过期 / CSRF 失效：需要清掉 token 重新登录（而不是当成普通报错） */
export function isAdminSessionError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : ''
  return message.includes('admin_session') || message.includes('csrf_rejected')
}
