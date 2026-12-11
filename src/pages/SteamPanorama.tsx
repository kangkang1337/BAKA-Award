import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { SteamFilmNav } from '../components/SteamFilmNav'
import '../styles/steam-panorama.css'

interface LibraryGame {
  steamAppId: number
  name: string
  playtimeMinutes: number
  achievementUnlocked: number | null
  achievementTotal: number | null
  achievementStatus: string
}

const BASE_URL = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`
const API_ROOT = new URL(`${BASE_URL}v1/`, window.location.origin)
const coverUrl = (appId: number) => new URL(`cover/${appId}`, API_ROOT).toString()

const hoursLabel = (minutes: number) => {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return hours ? (rest ? `${hours}h ${rest}m` : `${hours}h`) : `${rest}m`
}

const isPerfect = (game: LibraryGame) =>
  game.achievementStatus === 'ready'
  && (game.achievementTotal ?? 0) > 0
  && game.achievementUnlocked === game.achievementTotal

const RATIO = 460 / 215

/** 窄屏用：按 sqrt 缩放，避免 480h 和 1h 差出几百倍 */
function tileWidth(minutes: number) {
  const ratio = Math.sqrt(minutes / (60 * 60))
  return Math.round(Math.max(92, Math.min(520, ratio * 460)))
}

/**
 * 逐行铺满的布局。
 *
 * 每一行的卡片数量逐渐变多（3、4、5…），行内卡片同高、宽度 = 行高 × 460/215，
 * 所以每行正好铺满容器宽度；越靠后卡片越小，但至少还有八九十像素。
 * 用二分调整「每行增长的速度」让总高度贴合可用高度。
 */
function planRows(games: LibraryGame[], width: number, height: number) {
  if (!games.length || width <= 0 || height <= 0) return [] as { games: LibraryGame[]; rowHeight: number }[]

  const build = (grow: number) => {
    const rows: { games: LibraryGame[]; rowHeight: number }[] = []
    let index = 0
    let row = 0
    while (index < games.length) {
      const count = Math.max(2, Math.round(3 + row * grow))
      const slice = games.slice(index, index + count)
      rows.push({ games: slice, rowHeight: width / (slice.length * RATIO) })
      index += count
      row += 1
    }
    return rows
  }

  const totalHeight = (rows: { rowHeight: number }[]) => rows.reduce((sum, row) => sum + row.rowHeight, 0)

  let low = 0.02
  let high = 3
  let best = build(low)
  for (let step = 0; step < 26; step += 1) {
    const mid = (low + high) / 2
    const rows = build(mid)
    best = rows
    if (totalHeight(rows) > height) low = mid
    else high = mid
  }
  return best
}

export function SteamPanorama({ onHome, onNavigate }: { onHome: () => void; onNavigate: (path: string) => void }) {
  const [games, setGames] = useState<LibraryGame[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  // 桌面端要一屏装下，所以得知道可用区域；窄屏仍然允许滚动
  const [viewport, setViewport] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  const wallRef = useRef<HTMLElement | null>(null)
  const [wallSize, setWallSize] = useState({ w: 0, h: 0 })

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    let cancelled = false
    fetch(new URL('library', API_ROOT), { headers: { Accept: 'application/json' } })
      .then((response) => {
        if (!response.ok) throw new Error(`status:${response.status}`)
        return response.json() as Promise<{ games?: LibraryGame[] }>
      })
      .then((data) => {
        if (cancelled) return
        setGames(data.games ?? [])
        setState('ready')
      })
      .catch(() => { if (!cancelled) setState('error') })
    return () => { cancelled = true }
  }, [])

  const played = useMemo(
    () => games.filter(game => game.playtimeMinutes > 0).sort((a, b) => b.playtimeMinutes - a.playtimeMinutes),
    [games],
  )

  const totalMinutes = played.reduce((total, game) => total + game.playtimeMinutes, 0)
  const perfectCount = played.filter(isPerfect).length

  // 桌面：可用宽高 → 反推缩放系数，让整墙刚好铺满一屏；窄屏退回固定 px 宽度并允许滚动
  const desktop = viewport.w >= 900

  // 墙的高度由 flex 撑满剩余视口，实测后才知道；卡片尺寸反过来依赖它
  useEffect(() => {
    const element = wallRef.current
    if (!desktop || !element) return
    const measure = () => setWallSize({
      // clientWidth 包含左右 padding（40px × 2），可排布宽度要减掉
      w: Math.max(0, element.clientWidth - 80),
      h: element.clientHeight,
    })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [desktop, state])

  const rows = useMemo(
    () => (desktop && wallSize.w > 0 && wallSize.h > 0 ? planRows(played, wallSize.w, wallSize.h) : []),
    [desktop, played, wallSize],
  )

  const renderTile = (game: LibraryGame, width: number, rowHeight?: number) => {
    const perfect = isPerfect(game)
    const style = rowHeight ? { width: `${width}px`, height: `${rowHeight}px` } : { width: `${width}px` }
    return <figure key={game.steamAppId} className={`panorama-tile${perfect ? ' is-perfect' : ''}`}
      style={style}
      title={`${game.name} · ${hoursLabel(game.playtimeMinutes)}${perfect ? ' · 全成就' : ''}`}>
      <img src={coverUrl(game.steamAppId)} alt="" loading="lazy" decoding="async"
        onError={event => { event.currentTarget.style.visibility = 'hidden' }}/>
      <figcaption>
        <b>{game.name}</b>
        <span>{hoursLabel(game.playtimeMinutes)}</span>
      </figcaption>
    </figure>
  }

  return <main className="panorama-page">
    <SteamFilmNav active="panorama" onHome={onHome} onNavigate={onNavigate}/>

    <section className="panorama-intro">
      <div className="panorama-kicker"><span/>02 / PLAYTIME PANORAMA</div>
      <h1>时长<br/><em>全景</em></h1>
      <p>每一格都是一款玩过的游戏，格子越宽代表花的时间越多。头图保持原始比例，全成就的用酸绿色描边。</p>
      {state === 'ready' && played.length > 0 && <div className="panorama-stats">
        <span><b>{played.length}</b> 款玩过的游戏</span>
        <span><b>{Math.floor(totalMinutes / 60).toLocaleString('zh-CN')}</b> 小时</span>
        <span><b>{perfectCount}</b> 款全成就</span>
      </div>}
    </section>

    {state === 'loading' && <p className="panorama-message">正在读取游戏库…</p>}
    {state === 'error' && <p className="panorama-message">暂时读不到游戏库，稍后再试</p>}

    {state === 'ready' && played.length > 0 && <section ref={wallRef} className={`panorama-wall${desktop ? ' is-fit' : ''}`}>
      {desktop
        ? <div className="panorama-rows">
            {rows.map((row, index) => <div key={index} className="panorama-row" style={{ height: `${row.rowHeight}px` }}>
              {row.games.map(game => renderTile(game, row.rowHeight * RATIO, row.rowHeight))}
            </div>)}
          </div>
        : played.map(game => renderTile(game, tileWidth(game.playtimeMinutes)))}
    </section>}

    <footer className="panorama-footer">
      <a href={`${BASE_URL}steam-film/me`} onClick={event => { event.preventDefault(); onNavigate('/steam-film/me') }}><ArrowLeft size={13}/> 回到游戏库</a>
      <span>WIDTH = PLAYTIME · {played.length} GAMES</span>
      <span>数据来自 Steam 公有接口</span>
    </footer>
  </main>
}
