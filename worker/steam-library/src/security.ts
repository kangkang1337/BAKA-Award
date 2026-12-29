import type { D1Database, Env } from './types'

export const SESSION_COOKIE = 'baka_admin'
export const SESSION_TTL_SECONDS = 60 * 60

export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code)
  }
}

async function authStage<T>(code: string, action: () => Promise<T>): Promise<T> {
  try {
    return await action()
  } catch (error) {
    if (error instanceof HttpError) throw error
    // The code identifies the failed phase without exposing SQL, credentials,
    // tokens, or raw runtime errors in the public response or logs.
    const message = error instanceof Error ? error.message.toLowerCase() : ''
    const reason = message.includes('cpu') && message.includes('limit') ? 'cpu_limit'
      : message.includes('iteration') ? 'iteration_limit'
        : error instanceof DOMException && ['OperationError', 'NotSupportedError', 'DataError'].includes(error.name) ? error.name
          : 'runtime_error'
    console.error('steam-library-auth-stage-failed', code, reason)
    throw new HttpError(500, code)
  }
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64ToBytes(value: string) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4))
  return Uint8Array.from(binary, character => character.charCodeAt(0))
}

async function hmacHex(secret: string, value: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value)))
  return [...signature].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

function constantTimeEqual(left: string, right: string) {
  const a = new TextEncoder().encode(left)
  const b = new TextEncoder().encode(right)
  let difference = a.length ^ b.length
  const length = Math.max(a.length, b.length)
  for (let index = 0; index < length; index += 1) difference |= (a[index] ?? 0) ^ (b[index] ?? 0)
  return difference === 0
}

export async function verifyPassword(password: string, encoded: string) {
  const [scheme, iterationsText, saltText, expectedText, extra] = encoded.split('$')
  const iterations = Number(iterationsText)
  // Cloudflare Workers currently caps WebCrypto PBKDF2 at 100,000 iterations.
  if (scheme !== 'pbkdf2_sha256' || extra !== undefined || !Number.isInteger(iterations) || iterations !== 100_000) return false
  let salt: Uint8Array
  let expected: Uint8Array
  try {
    salt = base64ToBytes(saltText)
    expected = base64ToBytes(expectedText)
  } catch {
    return false
  }
  if (salt.length < 16 || expected.length !== 32) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const stableSalt = new Uint8Array(salt).buffer as ArrayBuffer
  const actual = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: stableSalt, iterations }, key, 256))
  return constantTimeEqual(bytesToBase64Url(actual), bytesToBase64Url(expected))
}

function cookieValue(request: Request, name: string) {
  const header = request.headers.get('Cookie') ?? ''
  for (const entry of header.split(';')) {
    const [key, ...rest] = entry.trim().split('=')
    if (key === name) return rest.join('=')
  }
  return null
}

function cookieHeader(value: string, maxAge: number) {
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`
}

export function requireAllowedOrigin(request: Request, env: Env) {
  const origin = request.headers.get('Origin')
  const allowed = new Set(['https://bakaaward.com'])
  if (env.ENVIRONMENT === 'development' && env.DEV_ORIGIN) allowed.add(env.DEV_ORIGIN)
  if (!origin || !allowed.has(origin)) throw new HttpError(403, 'origin_rejected')
  const fetchSite = request.headers.get('Sec-Fetch-Site')
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') throw new HttpError(403, 'origin_rejected')
}

async function rateLimitKey(request: Request, secret: string) {
  const address = request.headers.get('CF-Connecting-IP') ?? 'unknown'
  return hmacHex(secret, `login-ip:${address}`)
}

async function checkLoginLock(db: D1Database, ipHash: string, now: string) {
  const row = await db.prepare('SELECT locked_until FROM login_attempts WHERE ip_hash = ?').bind(ipHash).first<{ locked_until: string | null }>()
  return Boolean(row?.locked_until && row.locked_until > now)
}

async function recordLoginFailure(db: D1Database, ipHash: string, now: Date) {
  const nowIso = now.toISOString()
  const windowCutoff = new Date(now.getTime() - 15 * 60_000).toISOString()
  const lockedUntil = new Date(now.getTime() + 15 * 60_000).toISOString()
  // 单条 UPSERT 完成「窗口内 +1 / 窗口外重置」和锁定判断，避免并发请求的读-改-写互相覆盖
  await db.prepare(`INSERT INTO login_attempts (ip_hash, failure_count, window_started_at, locked_until)
    VALUES (?, 1, ?, NULL)
    ON CONFLICT(ip_hash) DO UPDATE SET
      failure_count = CASE WHEN login_attempts.window_started_at > ? THEN login_attempts.failure_count + 1 ELSE 1 END,
      window_started_at = CASE WHEN login_attempts.window_started_at > ? THEN login_attempts.window_started_at ELSE ? END,
      locked_until = CASE WHEN (CASE WHEN login_attempts.window_started_at > ? THEN login_attempts.failure_count + 1 ELSE 1 END) >= 5 THEN ? ELSE NULL END`)
    .bind(ipHash, nowIso, windowCutoff, windowCutoff, nowIso, windowCutoff, lockedUntil).run()
}

export async function login(request: Request, env: Env) {
  requireAllowedOrigin(request, env)
  if (!env.ADMIN_PASSWORD_HASH || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) throw new HttpError(503, 'auth_not_configured')
  const now = new Date()
  const ipHash = await authStage('login_rate_limit_crypto_failed', () => rateLimitKey(request, env.SESSION_SECRET!))
  const isLocked = await authStage('login_rate_limit_read_failed', () => checkLoginLock(env.DB, ipHash, now.toISOString()))
  if (isLocked) throw new HttpError(429, 'login_temporarily_locked')
  const rawBody = await request.text().catch(() => '')
  // 以实际读取到的字节数为准，Content-Length 可以被 chunked 或伪造绕过
  if (new TextEncoder().encode(rawBody).length > 2048) throw new HttpError(413, 'request_too_large')
  let body: { password?: unknown } | null = null
  try {
    const parsed = JSON.parse(rawBody) as unknown
    body = parsed && typeof parsed === 'object' ? parsed as { password?: unknown } : null
  } catch {
    body = null
  }
  const password = typeof body?.password === 'string' && body.password.length <= 1024 ? body.password : ''
  const valid = password.length > 0 && await authStage('login_password_verify_failed', () => verifyPassword(password, env.ADMIN_PASSWORD_HASH!))
  if (!valid) {
    await authStage('login_rate_limit_write_failed', () => recordLoginFailure(env.DB, ipHash, now))
    throw new HttpError(401, 'invalid_credentials')
  }

  const sessionToken = await authStage('login_session_crypto_failed', async () => bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32))))
  const csrfToken = await authStage('login_session_crypto_failed', async () => bytesToBase64Url(crypto.getRandomValues(new Uint8Array(24))))
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000).toISOString()
  const tokenHash = await authStage('login_session_crypto_failed', () => hmacHex(env.SESSION_SECRET!, `session:${sessionToken}`))
  const csrfHash = await authStage('login_session_crypto_failed', () => hmacHex(env.SESSION_SECRET!, `csrf:${csrfToken}`))
  await authStage('login_session_store_failed', async () => {
    await env.DB.prepare('DELETE FROM login_attempts WHERE ip_hash = ?').bind(ipHash).run()
    await env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').bind(now.toISOString()).run()
    await env.DB.prepare('INSERT INTO admin_sessions (token_hash, csrf_hash, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .bind(tokenHash, csrfHash, now.toISOString(), expiresAt).run()
  })
  return {
    csrfToken,
    expiresAt,
    setCookie: cookieHeader(sessionToken, SESSION_TTL_SECONDS),
  }
}

export async function requireAdmin(request: Request, env: Env, requireCsrf = false) {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) throw new HttpError(503, 'auth_not_configured')
  const token = cookieValue(request, SESSION_COOKIE)
  if (!token || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) throw new HttpError(401, 'admin_session_required')
  const tokenHash = await hmacHex(env.SESSION_SECRET, `session:${token}`)
  const session = await env.DB.prepare('SELECT csrf_hash, expires_at FROM admin_sessions WHERE token_hash = ?').bind(tokenHash)
    .first<{ csrf_hash: string; expires_at: string }>()
  if (!session || session.expires_at <= new Date().toISOString()) throw new HttpError(401, 'admin_session_expired')
  if (requireCsrf) {
    requireAllowedOrigin(request, env)
    const csrfToken = request.headers.get('X-CSRF-Token') ?? ''
    if (!csrfToken || !constantTimeEqual(session.csrf_hash, await hmacHex(env.SESSION_SECRET, `csrf:${csrfToken}`))) {
      throw new HttpError(403, 'csrf_rejected')
    }
  }
  return { tokenHash, csrfHash: session.csrf_hash }
}

export async function logout(request: Request, env: Env) {
  requireAllowedOrigin(request, env)
  const session = await requireAdmin(request, env, true)
  await env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(session.tokenHash).run()
  return { setCookie: cookieHeader('', 0) }
}
