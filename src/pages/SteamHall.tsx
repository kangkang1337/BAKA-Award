import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { ArrowLeft, MoveRight } from 'lucide-react'
import { Brand } from '../components/Brand'
import '../styles/steam-hall.css'

interface LibraryGame {
  steamAppId: number
  name: string
  playtimeMinutes: number
  achievementUnlocked: number | null
  achievementTotal: number | null
  achievementStatus: string
  achievementCompletedAt: string | null
}

const BASE_URL = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`
const API_ROOT = new URL(`${BASE_URL}v1/`, window.location.origin)
const coverUrl = (appId: number) => new URL(`cover/${appId}`, API_ROOT).toString()

function hoursLabel(minutes: number) {
  const totalHours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!totalHours) return `${rest}m`
  return rest ? `${totalHours}h ${rest}m` : `${totalHours}h`
}

const isPerfect = (game: LibraryGame) =>
  game.achievementStatus === 'ready'
  && (game.achievementTotal ?? 0) > 0
  && game.achievementUnlocked === game.achievementTotal

/** 达成时间：有就按时间倒序，没有日期的排在后面 */
const byCompletion = (left: LibraryGame, right: LibraryGame) => {
  const leftTime = left.achievementCompletedAt ? Date.parse(left.achievementCompletedAt) : Number.NaN
  const rightTime = right.achievementCompletedAt ? Date.parse(right.achievementCompletedAt) : Number.NaN
  if (Number.isFinite(leftTime) && Number.isFinite(rightTime)) return rightTime - leftTime
  if (Number.isFinite(leftTime)) return -1
  if (Number.isFinite(rightTime)) return 1
  return right.playtimeMinutes - left.playtimeMinutes
}

function completedLabel(value: string | null) {
  if (!value) return null
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return null
  const date = new Date(time)
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`
}

export function SteamHall({ onHome, onNavigate }: { onHome: () => void; onNavigate?: (path: string) => void }) {
  const [games, setGames] = useState<LibraryGame[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const listRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch(new URL('library', API_ROOT), { headers: { Accept: 'application/json' } })
      .then((response) => {
        if (!response.ok) throw new Error(`status:${response.status}`)
        return response.json() as Promise<{ games?: LibraryGame[] }>
      })
      .then((data) => {
        if (cancelled) return
        setGames((data.games ?? []).filter(isPerfect).sort(byCompletion))
        setState('ready')
      })
      .catch(() => { if (!cancelled) setState('error') })
    return () => { cancelled = true }
  }, [])

  // 碑文逐条淡入，进入视口一次就够
  useEffect(() => {
    if (!listRef.current || !games.length) return
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add('is-in')
        observer.unobserve(entry.target)
      }
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.1 })
    for (const node of listRef.current.querySelectorAll('.hall-tomb')) observer.observe(node)
    return () => observer.disconnect()
  }, [games])

  const totalAchievements = games.reduce((sum, game) => sum + (game.achievementTotal ?? 0), 0)

  // 平均几天达成一个全成就：首尾达成时间之间的跨度 ÷ 间隔数
  const completionTimes = games
    .map(game => (game.achievementCompletedAt ? Date.parse(game.achievementCompletedAt) : Number.NaN))
    .filter(Number.isFinite)
  let averageDays: number | null = null
  if (completionTimes.length > 1) {
    const span = Math.max(...completionTimes) - Math.min(...completionTimes)
    averageDays = span / (completionTimes.length - 1) / 86_400_000
  }

  return <main className="hall-page">
    {/* 四周漂浮的不规则玻璃：纯装饰、低对比，不参与布局 */}
    <div className="hall-glass" aria-hidden="true">
      <i/><i/><i/><i/><i/><i/>
    </div>

    <header className="hall-topbar">
      <a className="hall-brand" href={BASE_URL} onClick={event => { event.preventDefault(); onHome() }}>
        <Brand/>
      </a>
      <span className="hall-topbar__note">THE HALL OF COMPLETION · 04</span>
    </header>

    <section className="hall-intro">
      <div className="hall-kicker"><span/>01 / COMPLETION ARCHIVE</div>
      <h1>全成就<br/><em>长廊</em></h1>
      <p>每一座碑都是一款被玩到 100% 的游戏，按达成时间从近到远排列。它们不是奖杯，只是时间留下来的痕迹</p>
    </section>

    {state === 'ready' && games.length > 0 && <section className="hall-stats">
      <div><b>{games.length}</b><span>座全成就</span></div>
      <div><b>{totalAchievements.toLocaleString('zh-CN')}</b><span>枚成就</span></div>
      <div>
        <b>{averageDays === null ? '—' : averageDays.toFixed(1)}</b>
        <span>{averageDays === null ? '达成间隔' : '天 / 一个全成就'}</span>
      </div>
    </section>}

    {state === 'loading' && <p className="hall-message">正在读取档案…</p>}
    {state === 'error' && <p className="hall-message">暂时读不到游戏库，稍后再试</p>}
    {state === 'ready' && games.length === 0 && <p className="hall-message">还没有全成就的游戏</p>}

    <section className="hall-list" ref={listRef}>
      {games.map((game, index) => <article className="hall-tomb" key={game.steamAppId} style={{ '--delay': `${Math.min(index, 12) * 45}ms` } as CSSProperties}>
        <div className="hall-tomb__index"><span>{String(index + 1).padStart(3, '0')}</span><i/></div>
        <figure className="hall-tomb__art">
          <img src={coverUrl(game.steamAppId)} alt="" loading={index < 4 ? 'eager' : 'lazy'} fetchPriority={index < 4 ? 'high' : undefined} decoding="async"/>
        </figure>
        <div className="hall-tomb__body">
          <h2 title={game.name}>{game.name}</h2>
          <div className="hall-tomb__data">
            <span><b>{game.achievementTotal}</b> / {game.achievementTotal} 成就</span>
            {completedLabel(game.achievementCompletedAt) && <span>达成 <b>{completedLabel(game.achievementCompletedAt)}</b></span>}
            <span><b>{hoursLabel(game.playtimeMinutes)}</b></span>
          </div>
          <span className="hall-tomb__badge">COMPLETION</span>
        </div>
      </article>)}
    </section>

    <footer className="hall-footer">
      <a href={BASE_URL} onClick={event => { event.preventDefault(); onHome() }}><ArrowLeft size={13}/> 回到 BAKA AWARD</a>
      <span>DATA FROM STEAM · ONE TOMB PER COMPLETION</span>
      <a href={`${BASE_URL}steam-film`} onClick={event => { event.preventDefault(); onNavigate?.('/steam-film') }}>STEAM FILM ARCHIVE <MoveRight size={13}/></a>
    </footer>
  </main>
}
