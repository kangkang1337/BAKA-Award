import { useEffect, useMemo, useState } from 'react'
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

/** 按时长分档：卡片宽度表达权重，头图始终保持 460:215 */
type Tier = 'xl' | 'l' | 'm' | 's'

function tierOf(minutes: number): Tier {
  if (minutes >= 150 * 60) return 'xl'
  if (minutes >= 50 * 60) return 'l'
  if (minutes >= 10 * 60) return 'm'
  return 's'
}

export function SteamPanorama({ onHome, onNavigate }: { onHome: () => void; onNavigate: (path: string) => void }) {
  const [games, setGames] = useState<LibraryGame[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')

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

    {state === 'ready' && played.length > 0 && <section className="panorama-wall">
      {played.map(game => {
        const tier = tierOf(game.playtimeMinutes)
        return <figure key={game.steamAppId} className={`panorama-tile is-${tier}${isPerfect(game) ? ' is-perfect' : ''}`}>
          <img src={coverUrl(game.steamAppId)} alt="" loading="lazy" decoding="async"
            onError={event => { event.currentTarget.style.visibility = 'hidden' }}/>
          <figcaption>
            <b title={game.name}>{game.name}</b>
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
