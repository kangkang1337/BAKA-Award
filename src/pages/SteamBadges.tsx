import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Brand } from '../components/Brand'
import '../styles/steam-badges.css'

interface BadgeEntry {
  badgeId: number
  appId: number | null
  level: number
  xp: number
  scarcity: number | null
  completionTime: string | null
  imageUrl: string | null
}

interface BadgePayload {
  playerXp: number
  playerLevel: number
  xpNeeded: number
  badgeCount: number
  syncedAt: string | null
  badges: BadgeEntry[]
}

interface LibraryGame {
  steamAppId: number
  name: string
}

const BASE_URL = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`
const API_ROOT = new URL(`${BASE_URL}v1/`, window.location.origin)
const coverUrl = (appId: number) => new URL(`cover/${appId}`, API_ROOT).toString()

const numberLabel = (value: number) => value.toLocaleString('zh-CN')
// Steam CDN 在国内不稳，统一走 Worker 转发
const proxied = (url: string | null) =>
  url && /^https?:/i.test(url) ? API_ROOT.origin + '/v1/badge-icon?src=' + encodeURIComponent(url) : url

export function SteamBadges({ onHome }: { onHome: () => void }) {
  const [payload, setPayload] = useState<BadgePayload | null>(null)
  const [names, setNames] = useState<Map<number, string>>(new Map())
  // 徽章图标来自本地脚本生成的静态 JSON
  const [iconMap, setIconMap] = useState<Record<string, string>>({})
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    let cancelled = false
    Promise.all([
      fetch(new URL('badges', API_ROOT), { headers: { Accept: 'application/json' } })
        .then((response) => (response.ok ? response.json() as Promise<BadgePayload> : null)),
      fetch(new URL('library', API_ROOT), { headers: { Accept: 'application/json' } })
        .then((response) => (response.ok ? response.json() as Promise<{ games?: LibraryGame[] }> : null)),
    ])
      .then(([badges, library]) => {
        if (cancelled) return
        if (!badges) throw new Error('badges')
        setPayload(badges)
        const map = new Map<number, string>()
        for (const game of library?.games ?? []) map.set(game.steamAppId, game.name)
        setNames(map)
        setState('ready')
      })
      .catch(() => { if (!cancelled) setState('error') })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    let cancelled = false
    fetch(BASE_URL + 'data/steam-film/badges.v1.json')
      .then(response => (response.ok ? response.json() : null))
      .then((data: { icons?: Record<string, string> } | null) => {
        if (!cancelled && data?.icons) setIconMap(data.icons)
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [])

  // 游戏徽章的 badgeId 通常等于 appid，能配上名字；活动徽章配不上就退回编号
  const entries = useMemo(
    () => [...(payload?.badges ?? [])].sort((left, right) => right.level - left.level || right.xp - left.xp),
    [payload],
  )

  // player_xp_needed_to_level_up 是「还差多少」，所以当前等级进度 ≈ 已得 / (已得 + 还差)
  const progress = useMemo(() => {
    if (!payload) return 0
    if (!payload.xpNeeded) return 100
    const total = payload.playerXp + payload.xpNeeded
    return total > 0 ? Math.min(100, Math.round((payload.playerXp / total) * 100)) : 0
  }, [payload])

  return <main className="badges-page">
    <header className="badges-topbar">
      <a className="badges-brand" href={BASE_URL} onClick={event => { event.preventDefault(); onHome() }}><Brand/></a>
      <span className="badges-topbar__note">BADGE CABINET · 05</span>
    </header>

    <section className="badges-intro">
      <div className="badges-kicker"><span/>05 / BADGE CABINET</div>
      <h1>徽章<br/><em>陈列</em></h1>
      <p>每一枚都是 Steam 上合成出来的收集品。游戏徽章配的是那款游戏的封面，其余是活动与年限徽章。</p>
    </section>

    {state === 'loading' && <p className="badges-message">正在读取徽章…</p>}
    {state === 'error' && <p className="badges-message">暂时读不到徽章数据，稍后再试</p>}

    {state === 'ready' && payload && <>
      <section className="badges-level" aria-label="Steam 等级">
        <div className="badges-level__num">{payload.playerLevel}</div>
        <div className="badges-level__body">
          <span>STEAM LEVEL</span>
          <div className="badges-level__bar"><i style={{ width: `${progress}%` }}/></div>
          <small>{numberLabel(payload.playerXp)} XP · 还差 {numberLabel(payload.xpNeeded)} 升到 {payload.playerLevel + 1} 级</small>
        </div>
        <div className="badges-level__count">
          <b>{payload.badgeCount}</b>
          <span>枚徽章</span>
        </div>
      </section>

      <section className="badges-wall">
        {entries.map(entry => {
          const appId = entry.appId
          const name = appId ? names.get(appId) : undefined
          const coverId = appId ?? entry.badgeId
          const icon = appId ? iconMap['app:' + appId] : iconMap['badge:' + entry.badgeId]
          const image = proxied(icon ?? entry.imageUrl ?? null) ?? (appId ? coverUrl(appId) : null)
          return <figure className="badge-case" key={entry.badgeId}>
            <div className="badge-case__shot">
              <img className="badge-case__icon" src={image ?? coverUrl(coverId)} alt=""
                loading="lazy" decoding="async"
                onError={event => { event.currentTarget.dataset.missing = '1'; event.currentTarget.style.visibility = 'hidden' }}/>
              <span className="badge-case__fallback">{entry.level}</span>
              <div className="badge-case__glass"/>
            </div>
            <figcaption>
              <b title={name ?? `Steam 徽章 #${entry.badgeId}`}>{name ?? `Steam 徽章 #${entry.badgeId}`}</b>
              <span>LV.{entry.level}{entry.scarcity ? ` · ${numberLabel(entry.scarcity)} 人拥有` : ''}</span>
            </figcaption>
          </figure>
        })}
      </section>
    </>}

    <footer className="badges-footer">
      <a href={BASE_URL} onClick={event => { event.preventDefault(); onHome() }}><ArrowLeft size={13}/> 回到 BAKA AWARD</a>
      <span>DATA FROM STEAM · IPlayerService/GetBadges</span>
    </footer>
  </main>
}




