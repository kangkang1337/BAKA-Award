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

/** 卡片宽度：按 sqrt 缩放，避免 480h 和 1h 差出几百倍；以 60 小时为 460px 基准 */
function tileWidth(minutes: number) {
  const ratio = Math.sqrt(minutes / (60 * 60))
  return Math.round(Math.max(92, Math.min(520, ratio * 460)))
}

const RATIO = 460 / 215

/** 模拟 flex 折行后整墙的高度，用来反推缩放系数 */
function wallHeight(widths: number[], containerWidth: number) {
  let x = 0
  let y = 0
  let rowHeight = 0
  for (const width of widths) {
    const height = width / RATIO
    if (x > 0 && x + width > containerWidth) {
      y += rowHeight
      x = 0
      rowHeight = 0
    }
    x += width
    rowHeight = Math.max(rowHeight, height)
  }
  return y + rowHeight
}

/**
 * 二分出最大的缩放系数，使整墙刚好装进 width × height。
 * 宽度 = scale × √分钟，所以大游戏自然占更多面积。
 */
function fitScale(minutes: number[], width: number, height: number) {
  const roots = minutes.map(value => Math.sqrt(Math.max(1, value)))
  let low = 0.05
  let high = 400
  for (let step = 0; step < 32; step += 1) {
    const mid = (low + high) / 2
    if (wallHeight(roots.map(root => mid * root), width) <= height) low = mid
    else high = mid
  }
  return low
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

  const scale = useMemo(() => {
    if (!desktop || !played.length || !wallSize.w || !wallSize.h) return 0
    return fitScale(played.map(game => game.playtimeMinutes), wallSize.w, wallSize.h)
  }, [desktop, played, wallSize])

  const widthFor = (minutes: number) => {
    if (!desktop) return tileWidth(minutes)
    // 首帧还没量到墙的尺寸，先给一个能看见的宽度，量完立刻替换
    if (!scale) return 64
    return Math.max(18, scale * Math.sqrt(minutes))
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
      {played.map(game => {
        const perfect = isPerfect(game)
        return <figure key={game.steamAppId} className={`panorama-tile${perfect ? ' is-perfect' : ''}`}
          style={{ width: `${widthFor(game.playtimeMinutes)}px` }}
          title={`${game.name} · ${hoursLabel(game.playtimeMinutes)}${perfect ? ' · 全成就' : ''}`}>
          <img src={coverUrl(game.steamAppId)} alt="" loading="lazy" decoding="async"
            onError={event => { event.currentTarget.style.visibility = 'hidden' }}/>
          <figcaption>
            <b>{game.name}</b>
            <span>{hoursLabel(game.playtimeMinutes)}</span>
          </figcaption>
        </figure>
      })}
    </section>}

    <footer className="panorama-footer">
      <a href={`${BASE_URL}steam-film/me`} onClick={event => { event.preventDefault(); onNavigate('/steam-film/me') }}><ArrowLeft size={13}/> 回到游戏库</a>
      <span>WIDTH = PLAYTIME · {played.length} GAMES</span>
      <span>数据来自 Steam 公有接口</span>
    </footer>
  </main>
}
