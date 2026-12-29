import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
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
 * 网格镶嵌：每个单元本身就是 460:215 的比例，卡片占 n×n 个单元。
 * 占几格由时长决定，所以大的铺开、小的密排，但所有边都落在同一套网格线上。
 */
function sizeOf(minutes: number) {
  if (minutes >= 100 * 60) return 3
  if (minutes >= 20 * 60) return 2
  return 1
}

/** 用 skyline 模拟 dense 排布后的行数，sizes 需要从大到小传入 */
function simulateRows(sizes: number[], cols: number) {
  const heights = new Array<number>(cols).fill(0)
  for (const size of sizes) {
    let bestLevel = Infinity
    let bestCol = 0
    for (let col = 0; col + size <= cols; col += 1) {
      let level = 0
      for (let offset = 0; offset < size; offset += 1) level = Math.max(level, heights[col + offset] ?? 0)
      if (level < bestLevel) { bestLevel = level; bestCol = col }
    }
    for (let offset = 0; offset < size; offset += 1) heights[bestCol + offset] = bestLevel + size
  }
  return heights.length ? Math.max(...heights) : 0
}

function planGrid(games: LibraryGame[], width: number, height: number) {
  if (!games.length || !(width > 0) || !(height > 0)) return null
  const sizes = games.map(game => sizeOf(game.playtimeMinutes))
  const cells = sizes.reduce((sum, size) => sum + size * size, 0)
  if (!cells) return null

  // 先给一个理论列数，再逐列加大直到模拟出来的行数真的装得下
  const ideal = Math.round(Math.sqrt((cells * width) / (height * RATIO)))
  for (let cols = Math.max(8, ideal); cols <= 64; cols += 1) {
    const cellWidth = width / cols
    if (!Number.isFinite(cellWidth) || cellWidth <= 0) return null
    const cellHeight = cellWidth / RATIO
    if (simulateRows(sizes, cols) * cellHeight <= height) return { cols, cellWidth, cellHeight }
  }

  // 极端情况：按 64 列铺，反正会被裁一点
  const cellWidth = width / 64
  return { cols: 64, cellWidth, cellHeight: cellWidth / RATIO }
}

export function SteamPanorama({ onHome, onNavigate }: { onHome: () => void; onNavigate: (path: string) => void }) {
  const [games, setGames] = useState<LibraryGame[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  // 桌面端要一屏装下，所以得知道可用区域；窄屏仍然允许滚动
  const [viewport, setViewport] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))

  useEffect(() => {
    let frame = 0
    const onResize = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setViewport({ w: window.innerWidth, h: window.innerHeight }))
    }
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', onResize)
    }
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

  // 直接用视口尺寸估算，不依赖 DOM 测量：
  // header 76 + 压缩后的标题区约 174 + 页脚约 62
  const grid = useMemo(() => {
    if (!desktop || !played.length) return null
    const wallWidth = Math.max(320, Math.min(1400, viewport.w * 0.94) - 80)
    const wallHeight = Math.max(220, viewport.h - 76 - 174 - 62)
    return planGrid(played, wallWidth, wallHeight)
  }, [desktop, played, viewport])

  const renderTile = (game: LibraryGame, style: CSSProperties, index = 0) => {
    const perfect = isPerfect(game)
    return <figure key={game.steamAppId} className={`panorama-tile${perfect ? ' is-perfect' : ''}`}
      style={style}
      title={`${game.name} · ${hoursLabel(game.playtimeMinutes)}${perfect ? ' · 全成就' : ''}`}>
      <img src={coverUrl(game.steamAppId)} alt="" loading={index < 6 ? 'eager' : 'lazy'} fetchPriority={index < 6 ? 'high' : undefined} decoding="async"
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
      <p>每一格都是一款玩过的游戏，格子越宽代表花的时间越多。头图保持原始比例，全成就的用酸绿色描边</p>
      {state === 'ready' && played.length > 0 && <div className="panorama-stats">
        <span><b>{played.length}</b> 款玩过的游戏</span>
        <span><b>{Math.floor(totalMinutes / 60).toLocaleString('zh-CN')}</b> 小时</span>
        <span><b>{perfectCount}</b> 款全成就</span>
      </div>}
    </section>

    {state === 'loading' && <p className="panorama-message">正在读取游戏库…</p>}
    {state === 'error' && <p className="panorama-message">暂时读不到游戏库，稍后再试</p>}

    {state === 'ready' && played.length > 0 && <section className={`panorama-wall${desktop ? ' is-fit' : ''}`}>
      {desktop
        ? grid && <div className="panorama-grid" style={{
            gridTemplateColumns: `repeat(${grid.cols}, ${grid.cellWidth}px)`,
            gridAutoRows: `${grid.cellHeight}px`,
          }}>
            {played.map((game, index) => {
              const size = sizeOf(game.playtimeMinutes)
              return renderTile(game, { gridColumn: `span ${size}`, gridRow: `span ${size}` }, index)
            })}
          </div>
        : played.map((game, index) => renderTile(game, { width: `${tileWidth(game.playtimeMinutes)}px` }, index))}
    </section>}

    <footer className="panorama-footer">
      <a href={`${BASE_URL}steam-film/me`} onClick={event => { event.preventDefault(); onNavigate('/steam-film/me') }}><ArrowLeft size={13}/> 回到游戏库</a>
      <span>WIDTH = PLAYTIME · {played.length} GAMES</span>
      <span>数据来自 Steam 公有接口</span>
    </footer>
  </main>
}

