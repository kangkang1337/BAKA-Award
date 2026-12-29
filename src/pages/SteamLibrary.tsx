import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { AlertCircle, ArrowLeft, Check, Clock3, Coins, Gamepad2, LockKeyhole, RotateCw, Search, Trophy } from 'lucide-react'
import { SteamFilmNav } from '../components/SteamFilmNav'
import { coverCandidates } from '../data/steam-cover'
import type { SteamLibraryData, SteamLibraryGame, SteamLibrarySync } from '../types/steam-library'
import { isSteamLibraryData } from '../types/steam-library'
import '../styles/steam-library.css'

const BASE_URL = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`
const API_ROOT = new URL(`${BASE_URL}v1/`, window.location.origin)
const PAGE_SIZE = 36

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

function apiErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : ''
  if (message.includes('steam-config-invalid')) return '服务端 Steam 配置尚未完成'
  if (message.includes('steam-already-running') || message.includes('sync_already_running')) return '已经有一次更新正在运行'
  if (message.includes('sync_too_soon')) return '上一轮同步刚结束，等一分半再试'
  if (message.includes('admin_session') || message.includes('csrf')) return '管理会话已过期，请重新输入密码'
  if (message.includes('invalid_credentials')) return '密码不正确，请再试一次'
  if (message.includes('origin_rejected')) return '请求来源未通过验证'
  if (message.includes('login_temporarily_locked')) return '尝试次数过多，请稍后再试'
  return '暂时无法完成请求，请稍后重试'
}

function safeDate(value: string | null) {
  if (!value) return null
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : null
}

function dateTimeLabel(value: string | null) {
  const timestamp = safeDate(value)
  if (timestamp === null) return '尚无成功同步记录'
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(timestamp)
}

function durationLabel(minutes: number) {
  if (minutes <= 0) return '0 分钟'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!hours) return `${rest} 分钟`
  return rest ? `${hours.toLocaleString('zh-CN')} 小时 ${rest} 分钟` : `${hours.toLocaleString('zh-CN')} 小时`
}

function hoursLabel(minutes: number) {
  return `${(minutes / 60).toLocaleString('zh-CN', { maximumFractionDigits: 1 })} 小时`
}

function moneyLabel(fen: number) {
  return new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', maximumFractionDigits: 2 }).format(fen / 100)
}

function gameCompare(left: SteamLibraryGame, right: SteamLibraryGame) {
  const leftPlayed = safeDate(left.lastPlayedAt)
  const rightPlayed = safeDate(right.lastPlayedAt)
  if (leftPlayed !== null && rightPlayed === null) return -1
  if (leftPlayed === null && rightPlayed !== null) return 1
  if (leftPlayed !== null && rightPlayed !== null && leftPlayed !== rightPlayed) return rightPlayed - leftPlayed
  if (leftPlayed === null && rightPlayed === null && left.playtimeMinutes !== right.playtimeMinutes) return right.playtimeMinutes - left.playtimeMinutes
  return left.name.localeCompare(right.name, 'zh-CN')
}

function latestStatusLabel(run: SteamLibrarySync | null) {
  if (!run) return '尚无更新记录'
  if (run.status === 'queued') return '更新任务已排队'
  if (run.status === 'running') return '正在更新游戏库'
  if (run.status === 'partial') {
    if (run.errorCode === 'batch_pending') return '本次补了一批数据，剩余项会在后续自动更新中继续'
    if (run.errorCode === 'enrichment_throttled') return `Steam 接口限流，${run.partialCount} 项留待下次补齐`
    return `更新完成，${run.partialCount} 项数据不可用或未能刷新`
  }
  if (run.status === 'failed') return '更新失败；页面可能停留在新旧混合的数据上，下次成功同步会收敛'
  return '最近一次更新完成'
}

function stageLabel(run: SteamLibrarySync) {
  if (run.stage === 'library') return '[1/4] 获取 Steam 游戏库'
  if (run.stage === 'playtime') return '[2/4] 保存游玩时长快照'
  if (run.stage === 'prices') return '[3/4] 更新库存估值'
  if (run.stage === 'achievements') return '[4/4] 获取成就数据'
  if (run.stage === 'complete') return '更新完成'
  if (run.stage === 'failed') return '更新失败'
  return '等待开始'
}

function achievementLabel(game: SteamLibraryGame) {
  if (game.achievementStatus === 'unsupported') return { text: '无可用成就', progress: null }
  if (game.achievementStatus === 'unavailable') return { text: '玩家数据不可用', progress: null }
  if (game.achievementStatus === 'pending') return { text: '尚未获取', progress: null }
  if (game.achievementStatus === 'failed') {
    if (game.achievementUnlocked !== null && game.achievementTotal !== null) {
      return { text: `${game.achievementUnlocked} / ${game.achievementTotal} · 本次未更新`, progress: null }
    }
    return { text: '本次获取失败', progress: null }
  }
  if (game.achievementUnlocked === null || game.achievementTotal === null) return { text: '数据不可用', progress: null }
  const percentage = game.achievementTotal > 0 ? Math.min(100, game.achievementUnlocked / game.achievementTotal * 100) : 0
  return { text: `${game.achievementUnlocked} / ${game.achievementTotal}`, progress: percentage }
}

/** 全成就：Steam 那边叫「完美游戏」。必须有成就且一个不落。 */
function isPerfectGame(game: SteamLibraryGame) {
  return game.achievementStatus === 'ready'
    && game.achievementTotal !== null && game.achievementTotal > 0
    && game.achievementUnlocked !== null && game.achievementUnlocked >= game.achievementTotal
}

function LibraryCover({ game }: { game: SteamLibraryGame }) {
  const sources = useMemo(() => [
    new URL(`cover/${game.steamAppId}`, API_ROOT).toString(),
    ...coverCandidates(game.steamAppId, game.headerImage),
  ], [game.steamAppId, game.headerImage])
  const [attempt, setAttempt] = useState(0)
  const source = sources[attempt]
  return <div className={`steam-library-game__cover${source ? '' : ' is-missing'}`}>
    {source ? <img src={source} alt={`${game.name} 游戏封面`} loading="lazy" decoding="async" onError={() => setAttempt(value => value < sources.length ? value + 1 : value)}/>
      : <span><Gamepad2 size={25}/><small>NO COVER</small></span>}
    {isPerfectGame(game) && <span className="steam-perfect-badge" title="全部成就达成" aria-label="全部成就达成">
      <svg viewBox="18 5 64 81" aria-hidden="true">
        {/* 绶带：按参考图的花边直径:露出长度 = 144:40 换算，尾端斜切 */}
        <g fill="#8ec8f2" stroke="#2e5c8f" strokeWidth="4" strokeLinejoin="round">
          <path d="M37 48 L51 48 L44 78 L28 84 Z"/>
          <path d="M49 48 L63 48 L72 84 L56 78 Z"/>
          {/* 16 齿花边 */}
          <polygon points="50,7 54.9,12.3 61.5,9.3 64,16 71.2,15.8 71,23 77.7,25.5 74.7,32.1 80,37 74.7,41.9 77.7,48.5 71,51 71.2,58.2 64,58 61.5,64.7 54.9,61.7 50,67 45.1,61.7 38.5,64.7 36,58 28.8,58.2 29,51 22.3,48.5 25.3,41.9 20,37 25.3,32.1 22.3,25.5 29,23 28.8,15.8 36,16 38.5,9.3 45.1,12.3"/>
        </g>
        <circle cx="50" cy="37" r="15.5" fill="#ff9d1b"/>
        <circle cx="50" cy="37" r="12.5" fill="#ffd83a"/>
      </svg>
    </span>}
  </div>
}

function LibraryGameCard({ game }: { game: SteamLibraryGame }) {
  const achievements = achievementLabel(game)
  return <article className="steam-library-game">
    <LibraryCover game={game}/>
    <div className="steam-library-game__main">
      <div className="steam-library-game__heading"><h3 title={game.name}>{game.name}</h3><span>APP / {game.steamAppId}</span></div>
      <div className="steam-library-game__metrics">
        <div><span>最近游玩</span><b>{game.lastPlayedAt ? dateTimeLabel(game.lastPlayedAt) : '未记录'}</b></div>
        <div><span>累计时长</span><b>{durationLabel(game.playtimeMinutes)}</b></div>
        <div><span>近两周</span><b>{durationLabel(game.recentMinutes)}</b></div>
        <div className="steam-library-achievement"><span><Trophy size={12}/> 成就</span><b>{achievements.text}</b>
          {achievements.progress !== null && <div className="steam-library-achievement__bar" role="img" aria-label={`成就进度 ${Math.round(achievements.progress)}%`}><i style={{ width: `${achievements.progress}%` }}/></div>}
        </div>
      </div>
    </div>
  </article>
}

export function SteamLibrary({ onHome, onNavigate }: { onHome: () => void; onNavigate: (path: string) => void }) {
  const [data, setData] = useState<SteamLibraryData | null>(null)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const loadMoreRef = useRef<HTMLDivElement | null>(null)
  const [syncId, setSyncId] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [formState, setFormState] = useState<'idle' | 'submitting'>('idle')
  const [formError, setFormError] = useState('')

  const loadLibrary = useCallback(async (silent = false) => {
    if (!silent) {
      setLoadState('loading')
      setLoadError('')
    }
    try {
      const payload = await apiRequest('library')
      if (!isSteamLibraryData(payload)) throw new Error('invalid_library_data')
      setData(payload)
      setLoadState('ready')
      if (payload.latestSync && ['queued', 'running'].includes(payload.latestSync.status)) setSyncId(payload.latestSync.id)
      else setSyncId(null)
    } catch (error) {
      // 同步结束后的静默刷新失败时不要把它变成整页错误、也不要闪回 loading
      if (silent) return
      setLoadState('error')
      setLoadError(error instanceof Error && error.message === 'invalid_library_data' ? '服务端返回的数据格式暂不兼容' : '无法连接 Steam 收藏服务，请稍后重试')
    }
  }, [])

  useEffect(() => { void loadLibrary() }, [loadLibrary])

  useEffect(() => {
    if (!syncId) return
    let cancelled = false
    let timer = 0
    let failures = 0
    const poll = async () => {
      try {
        const payload = await apiRequest(`sync/${syncId}`) as { sync?: SteamLibrarySync }
        if (cancelled || !payload.sync) return
        failures = 0
        const run = payload.sync
        setData(current => current ? { ...current, latestSync: run } : current)
        if (run.status === 'queued' || run.status === 'running') timer = window.setTimeout(poll, 2200)
        else {
          setSyncId(null)
          await loadLibrary(true)
        }
      } catch {
        if (cancelled) return
        failures += 1
        // 指数退避并设上限，避免服务不可用时每 5 秒无限重试
        if (failures > 8) {
          setSyncId(null)
          void loadLibrary(true)
          return
        }
        timer = window.setTimeout(poll, Math.min(5000 * 2 ** (failures - 1), 30_000))
      }
    }
    void poll()
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [syncId, loadLibrary])

  useEffect(() => { setVisibleCount(PAGE_SIZE) }, [search, data?.games])

  const allSorted = useMemo(() => [...(data?.games ?? [])].sort(gameCompare), [data?.games])
  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('zh-CN')
    return term ? allSorted.filter(game => game.name.toLocaleLowerCase('zh-CN').includes(term)) : allSorted
  }, [allSorted, search])
  const visibleGames = filtered.slice(0, visibleCount)
  useEffect(() => {
    const sentinel = loadMoreRef.current
    if (!sentinel || visibleCount >= filtered.length || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisibleCount(current => Math.min(current + PAGE_SIZE, filtered.length))
      }
    }, { rootMargin: '480px 0px' })
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [filtered.length, visibleCount])
  const stats = useMemo(() => {
    const games = data?.games ?? []
    const minutes = games.reduce((sum, game) => sum + game.playtimeMinutes, 0)
    const priced = games.filter(game => ['ready', 'free', 'stale'].includes(game.priceStatus) && game.priceInitial !== null)
    const estimateFen = priced.reduce((sum, game) => sum + (game.priceInitial ?? 0), 0)
    const priceFailedCount = games.filter(game => game.priceStatus === 'failed').length
    const priceUnknownCount = games.filter(game => game.priceStatus === 'unknown').length
    return { minutes, estimateFen, pricedCount: priced.length, priceFailedCount, priceUnknownCount, gameCount: games.length }
  }, [data?.games])

  async function submitSync(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!password || formState === 'submitting') return
    setFormState('submitting')
    setFormError('')
    const submittedPassword = password
    setPassword('')
    try {
      const auth = await apiRequest('auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: submittedPassword }),
      }) as { csrfToken?: string }
      if (!auth.csrfToken) throw new Error('invalid_auth_response')
      const started = await apiRequest('sync', {
        method: 'POST', headers: { 'X-CSRF-Token': auth.csrfToken }, body: '{}',
      }) as { id?: string }
      if (!started.id) throw new Error('invalid_sync_response')
      // 等退出登录真的完成再收尾，失败时至少把会话没清掉的事说清楚
      let logoutWarning = ''
      try {
        await apiRequest('auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': auth.csrfToken } })
      } catch {
        logoutWarning = '同步已启动，但退出管理会话失败，可稍后刷新页面'
      }
      setDialogOpen(false)
      if (logoutWarning) setLoadError(logoutWarning)
      setSyncId(started.id)
      setData(current => current ? { ...current, latestSync: { id: started.id!, status: 'queued', stage: 'queued', progressCurrent: 0, progressTotal: 0, gameCount: 0, partialCount: 0, startedAt: new Date().toISOString(), completedAt: null, errorCode: null } } : current)
    } catch (error) {
      setFormError(apiErrorMessage(error))
    } finally {
      setFormState('idle')
    }
  }

  const latestSync = data?.latestSync ?? null
  const updating = Boolean(latestSync && (latestSync.status === 'queued' || latestSync.status === 'running'))
  const progressPercent = latestSync && latestSync.progressTotal > 0 ? Math.min(100, latestSync.progressCurrent / latestSync.progressTotal * 100) : 0

  return <main className="steam-library-page">
    <SteamFilmNav active="library" onHome={onHome} onNavigate={onNavigate}/>

    <section className="steam-library-intro">
      <div className="steam-library-intro__copy">
        <div className="steam-library-kicker"><Gamepad2 size={14}/> BAKA AWARD — CUTEKK'S PROFILE</div>
        <h1>CUTEKK'S PROFILE</h1>
        <p>一路玩过与仍留在库里的游戏，都在这里</p>
      </div>
      <div className="steam-library-intro__stamp"><span>CUTEKK'S</span><b>PROFILE</b><small>PERSONAL COLLECTION</small></div>
    </section>

    <section className="steam-library-syncbar" aria-label="同步状态">
      <div className="steam-library-syncbar__info">
        <span>最近一次成功同步</span><b>{dateTimeLabel(data?.lastSuccessfulSyncAt ?? null)}</b>
        <small>{latestStatusLabel(latestSync)}</small>
      </div>
      {updating && latestSync && <div className="steam-library-progress" role="status">
        <div><span>{stageLabel(latestSync)}</span><small>{latestSync.progressTotal ? `${latestSync.progressCurrent.toLocaleString('zh-CN')} / ${latestSync.progressTotal.toLocaleString('zh-CN')}` : '准备中'}</small></div>
        <i><b style={{ width: `${progressPercent}%` }}/></i>
      </div>}
      <button className="steam-library-update" type="button" disabled={updating} onClick={() => { setFormError(''); setDialogOpen(true) }}>
        {updating ? <RotateCw size={14} className="is-spinning"/> : <RotateCw size={14}/>} {updating ? '更新中' : '更新'}
      </button>
    </section>

    {latestSync?.status === 'failed' && <div className="steam-library-callout" role="status"><AlertCircle size={15}/>本次同步未完成；数据可能是新旧混合状态，下次成功同步会收敛</div>}
    {latestSync?.status === 'partial' && <div className="steam-library-callout" role="status"><AlertCircle size={15}/>{latestSync.errorCode === 'batch_pending' ? '本次更新了一批数据，剩余项目会在后续自动更新中继续补齐' : '游戏库已更新；部分成就或估值暂时沿用旧资料，或标记为不可用'}</div>}

    <section className="steam-library-stats" aria-label="游戏库统计">
      <article><div><Coins size={15}/><span>库存估值</span></div><strong>{data ? stats.pricedCount ? moneyLabel(stats.estimateFen) : '暂不可估' : '—'}</strong><small>{data ? `${stats.pricedCount ? 'Steam 商店标价估算' : `无有效价格 · 请求失败 ${stats.priceFailedCount} 款，未取得标价 ${stats.priceUnknownCount} 款`} · 覆盖 ${stats.pricedCount} / ${stats.gameCount} 款` : '等待游戏库数据'}</small></article>
      <article><div><Clock3 size={15}/><span>总时长</span></div><strong>{data ? hoursLabel(stats.minutes) : '—'}</strong><small>按全库累计游玩分钟数合计</small></article>
      <article><div><Gamepad2 size={15}/><span>游戏数量</span></div><strong>{data ? <>{stats.gameCount.toLocaleString('zh-CN')} <i>款</i></> : '—'}</strong><small>Steam API 当前可读取的游戏</small></article>
    </section>

    <div className="steam-library-estimate-note"><span>ESTIMATE / METHOD</span><p>库存估值按 Steam 商店原价估算，不代表实际购买花费或 Steam 市场转售价。没有可用价格的游戏不计入估值；美区价格按同步时记录的汇率换算为人民币</p></div>

    <section className="steam-library-list" aria-label="Steam 游戏列表">
      <div className="steam-library-list__heading"><div><span>THE COLLECTION / {String(stats.gameCount).padStart(3, '0')}</span><h2>游戏库</h2></div>
        <label className="steam-library-search"><Search size={15}/><input type="search" value={search} onChange={event => setSearch(event.currentTarget.value)} placeholder="搜索游戏名称" aria-label="搜索游戏名称"/></label>
      </div>
      <div className="steam-library-list__meta"><span>{loadState === 'loading' ? '正在读取…' : `${filtered.length.toLocaleString('zh-CN')} 款游戏`}</span><span>按最近游玩时间排列</span></div>

      {loadState === 'loading' ? <div className="steam-library-message" role="status"><RotateCw size={21} className="is-spinning"/><p>正在读取 Steam 收藏…</p></div>
        : loadState === 'error' ? <div className="steam-library-message" role="alert"><AlertCircle size={23}/><p>Steam 收藏暂时无法读取</p><small>{loadError}</small><button type="button" onClick={() => void loadLibrary()}><RotateCw size={13}/>重新读取</button></div>
          : visibleGames.length === 0 ? <div className="steam-library-message"><Gamepad2 size={24}/><p>{stats.gameCount ? '没有找到匹配的游戏' : '还没有同步到游戏库'}</p><small>{stats.gameCount ? '试试其他游戏名称' : '点击右上角“更新”，输入管理密码后开始首次同步'}</small></div>
            : <>
              <div className="steam-library-games">{visibleGames.map(game => <LibraryGameCard key={game.steamAppId} game={game}/>)}</div>
              {visibleCount < filtered.length && (typeof IntersectionObserver === 'undefined'
                ? <button className="steam-library-load-more" type="button" onClick={() => setVisibleCount(current => Math.min(current + PAGE_SIZE, filtered.length))}>加载更多游戏</button>
                : <div className="steam-library-load-more" ref={loadMoreRef} role="status">继续向下滚动以加载更多 · {visibleCount} / {filtered.length}</div>)}
              {visibleCount >= filtered.length && filtered.length > PAGE_SIZE && <div className="steam-library-load-more is-complete" role="status">已显示全部 {filtered.length} 款游戏</div>}
            </>}
    </section>

    <section className="steam-library-source-note"><span>DATA / SOURCE NOTES</span><p>游戏列表、游玩时长、成就和商店标价由服务端从 Steam 获取。Steam API 返回范围受游戏库可见性及免费游戏返回规则影响，数量可能与 Steam 客户端中的所有类别不同。页面不展示首次游玩时间或私人评语；这两项继续由独立的个人时间轴维护</p></section>
    <footer className="steam-library-footer"><button type="button" onClick={onHome}><ArrowLeft size={13}/>回到 BAKA AWARD 年度档案</button><span>THE GAMES I KEEP CLOSE</span></footer>

    {dialogOpen && <div className="steam-library-dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && formState === 'idle') setDialogOpen(false) }}>
      <form className="steam-library-dialog" role="dialog" aria-modal="true" aria-labelledby="steam-library-dialog-title" onSubmit={submitSync}>
        <div className="steam-library-dialog__icon"><LockKeyhole size={18}/></div>
        <span>ADMIN / AUTHORIZATION</span>
        <h2 id="steam-library-dialog-title">更新 Steam 游戏库</h2>
        <p>输入管理密码以启动一次服务端同步。密码不会发送到 Steam，也不会保存到浏览器</p>
        <label htmlFor="steam-library-password">管理密码</label>
        <input id="steam-library-password" type="password" value={password} onChange={event => setPassword(event.currentTarget.value)} autoComplete="current-password" autoFocus required disabled={formState === 'submitting'}/>
        {formError && <small className="steam-library-dialog__error" role="alert">{formError}</small>}
        <div className="steam-library-dialog__actions"><button type="button" onClick={() => setDialogOpen(false)} disabled={formState === 'submitting'}>取消</button><button type="submit" disabled={formState === 'submitting' || !password}>{formState === 'submitting' ? <RotateCw size={13} className="is-spinning"/> : <Check size={13}/>}验证并更新</button></div>
      </form>
    </div>}
  </main>
}
