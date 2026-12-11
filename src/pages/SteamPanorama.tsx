import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { SteamFilmNav } from '../components/SteamFilmNav'
import { treemap } from '../data/treemap'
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
// 窄屏用竖版画布，否则 1200×680 压到 375 宽只剩两百像素高，格子小到看不清
const WIDE = { w: 1200, h: 680 }
const NARROW = { w: 620, h: 980 }

const hoursLabel = (minutes: number) => {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return hours ? (rest ? `${hours}h ${rest}m` : `${hours}h`) : `${rest}m`
}

const isPerfect = (game: LibraryGame) =>
  game.achievementStatus === 'ready'
  && (game.achievementTotal ?? 0) > 0
  && game.achievementUnlocked === game.achievementTotal

export function SteamPanorama({ onHome, onNavigate }: { onHome: () => void; onNavigate: (path: string) => void }) {
  const [games, setGames] = useState<LibraryGame[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [narrow, setNarrow] = useState(() => window.innerWidth < 720)

  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < 720)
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

  const canvas = narrow ? NARROW : WIDE

  const nodes = useMemo(
    () => treemap(played.map(game => ({ value: game.playtimeMinutes, data: game })), canvas.w, canvas.h),
    [played, canvas.w, canvas.h],
  )

  const totalMinutes = played.reduce((total, game) => total + game.playtimeMinutes, 0)
  const perfectCount = played.filter(isPerfect).length
  // 只有面积够大的块才写字，否则会糊成一团
  const labelThreshold = (canvas.w * canvas.h) / 90

  return <main className="panorama-page">
    <SteamFilmNav active="panorama" onHome={onHome} onNavigate={onNavigate}/>

    <section className="panorama-intro">
      <div className="panorama-kicker"><span/>02 / PLAYTIME PANORAMA</div>
      <h1>时长<br/><em>全景</em></h1>
      <p>每一块的面积就是一款游戏花掉的时间。全成就的块是酸绿色，剩下的按深浅区分。这里没有排名，只有比例。</p>
      {state === 'ready' && played.length > 0 && <div className="panorama-stats">
        <span><b>{played.length}</b> 款玩过的游戏</span>
        <span><b>{Math.floor(totalMinutes / 60).toLocaleString('zh-CN')}</b> 小时</span>
        <span><b>{perfectCount}</b> 款全成就</span>
      </div>}
    </section>

    {state === 'loading' && <p className="panorama-message">正在读取游戏库…</p>}
    {state === 'error' && <p className="panorama-message">暂时读不到游戏库，稍后再试</p>}

    {state === 'ready' && nodes.length > 0 && <section className="panorama-canvas">
      <svg viewBox={`0 0 ${canvas.w} ${canvas.h}`} role="img" aria-label="游玩时长矩形树图">
        {nodes.map((node) => {
          const game = node.data
          const perfect = isPerfect(game)
          const area = node.w * node.h
          const showLabel = area > labelThreshold
          return <g key={game.steamAppId} className={`panorama-cell${perfect ? ' is-perfect' : ''}`}>
            <title>{`${game.name} · ${hoursLabel(game.playtimeMinutes)}`}</title>
            <rect x={node.x + 1} y={node.y + 1} width={Math.max(0, node.w - 2)} height={Math.max(0, node.h - 2)} rx={2}/>
            {showLabel && <>
              <text x={node.x + 8} y={node.y + 18} className="panorama-cell__name">
                {game.name.length > Math.max(4, Math.floor(node.w / 7)) ? `${game.name.slice(0, Math.max(4, Math.floor(node.w / 7)))}…` : game.name}
              </text>
              <text x={node.x + 8} y={node.y + 33} className="panorama-cell__time">{hoursLabel(game.playtimeMinutes)}</text>
            </>}
          </g>
        })}
      </svg>
    </section>}

    <footer className="panorama-footer">
      <a href={`${BASE_URL}steam-film/me`} onClick={event => { event.preventDefault(); onNavigate('/steam-film/me') }}><ArrowLeft size={13}/> 回到游戏库</a>
      <span>AREA = PLAYTIME · {played.length} GAMES</span>
      <span>数据来自 Steam 公有接口</span>
    </footer>
  </main>
}
