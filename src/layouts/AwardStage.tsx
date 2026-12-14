import { useEffect, useRef, useState } from 'react'
import { ArrowDown, Sparkles } from 'lucide-react'
import type { Award, Guest } from '../types'
import { GuestCard } from '../components/GuestCard'

const placeholderMarks: Record<string, string> = {
  gameplay: '↗',
  narrative: '∞',
  art: '33',
  music: '♫',
  indie: '—',
  guide: '?',
  'one-more-turn': '05',
  surprise: '◇',
  'just-like-it': '♡',
  goty: '大',
  'konata-certified': '♥',
  performance: '✦',
  'most-loss': '¥',
  elder: '◯',
  'touhou-intro': '東',
  'more-than-game': '22',
  'suika-pick': '酒',
}

function WinnerArt({ award, className = '' }: { award: Award; className?: string }) {
  const [failedImages, setFailedImages] = useState<string[]>([])
  const [loadedHero, setLoadedHero] = useState<string>()
  const startedImages = useRef(new Set<string>())
  const loadedImages = useRef(new Set<string>())
  const imageTimers = useRef(new Map<string, number>())
  const game = award.winner
  const images = [game?.cover, ...(game?.screenshots ?? [])].filter((src): src is string => Boolean(src))
  const visibleImages = images.filter(image => !failedImages.includes(image)).slice(0, 4)
  const fail = (image: string) => {
    const timer = imageTimers.current.get(image)
    if (timer !== undefined) window.clearTimeout(timer)
    imageTimers.current.delete(image)
    setFailedImages(current => current.includes(image) ? current : [...current, image])
  }
  const startLoading = (image: string) => {
    if (startedImages.current.has(image) || loadedImages.current.has(image) || failedImages.includes(image)) return
    startedImages.current.add(image)
    const timer = window.setTimeout(() => fail(image), 15_000)
    imageTimers.current.set(image, timer)
  }
  const loaded = (image: string, isHero: boolean, element: HTMLImageElement) => {
    const timer = imageTimers.current.get(image)
    if (timer !== undefined) window.clearTimeout(timer)
    imageTimers.current.delete(image)
    loadedImages.current.add(image)
    element.classList.add('is-loaded')
    if (isHero) {
      setLoadedHero(image)
    }
  }
  const clearImageTimers = () => {
    for (const imageTimer of imageTimers.current.values()) window.clearTimeout(imageTimer)
    imageTimers.current.clear()
  }
  useEffect(() => () => clearImageTimers(), [])
  const src = visibleImages[0]
  return <div className={`winner-art ${className} ${src ? 'winner-art--image' : ''}`}>
    {src ? visibleImages.length > 1 ? <div className={`winner-gallery winner-gallery--${award.layout} winner-gallery--${award.id} winner-gallery--count-${Math.min(visibleImages.length, 4)}`}>{visibleImages.map((image, index) => <img ref={element => { if (element) startLoading(image) }} className={`gallery-image gallery-image--${index + 1} image-fade`} key={image} src={image} alt={`${game?.name ?? '获奖游戏'} 游戏画面 ${index + 1}`} loading="eager" fetchPriority="high" decoding="async" onLoad={event => loaded(image, index === 0, event.currentTarget)} onError={() => fail(image)}/>)}</div> : <img ref={element => { if (element) startLoading(src) }} className="image-fade" src={src} alt={`${game?.name ?? '获奖游戏'} 游戏画面`} loading="eager" fetchPriority="high" decoding="async" onLoad={event => loaded(src, true, event.currentTarget)} onError={() => fail(src)}/> : <div className={`winner-placeholder winner-placeholder--${award.id}`}><span className="placeholder-index">{award.number} / ARCHIVE</span><span className="placeholder-mark" aria-hidden="true">{placeholderMarks[award.id] ?? '✳'}</span><span className="placeholder-label">{game ? 'VISUAL ARCHIVE · IMAGE SLOT' : 'WINNER TO BE REVEALED'}</span></div>}
    {src && loadedHero !== src && <span className="image-loading-status" role="status" aria-live="polite">画面载入中…</span>}
    {award.id === 'one-more-turn' && <div className="winner-time-mark" aria-hidden="true"><span>5 MINUTES</span><strong>03:00 AM</strong></div>}
    {src && game?.name && <span className="winner-name">{game.name}</span>}
  </div>
}

export function AwardStage({ award, guest, year, awardCount, active }: { award: Award; guest: Guest; year: number; awardCount: number; active: boolean }) {
  const cls = `award-stage layout-${award.layout} award-${award.id} ${active ? 'is-active' : ''}`
  const guestImage = award.guestImage ?? guest.image
  return <article key={award.id} className={cls} aria-hidden={!active}>
    <div className="award-stage__main">
      <header className="award-heading"><span className="award-number">{award.number}<i> / {awardCount}</i></span><div><div className="eyebrow">{award.english}</div><h2>{award.title}</h2></div><span className="award-stamp">BAKA<br/>AWARD<br/>{year}</span></header>
      <div className="award-content">
        <div className="award-story"><p className="award-description">{award.description}</p><div className="winner-reveal"><span className="eyebrow">{award.winner ? 'THE WINNER' : 'THE ENVELOPE IS STILL SEALED'}</span><h3>{award.winner?.name ?? '获奖名单待揭晓'}</h3>{!award.winner && <p className="muted">数据确认后，这里将揭晓本届获奖作品。</p>}</div></div>
        <WinnerArt award={award} className="award-visual"/>
        {award.reason && <div className="award-reason"><span className="eyebrow">WHY IT WON</span><p>{award.reason}</p></div>}
        <div className={`judge-note judge-note--${award.layout}`}><span className="judge-note__label">{guestImage && <img className="judge-note__portrait image-fade" src={guestImage} alt="" aria-hidden="true" loading="eager" decoding="async" onLoad={event => event.currentTarget.classList.add('is-loaded')} onError={event => { event.currentTarget.hidden = true }}/>}<Sparkles size={13}/> GUEST NOTE</span><p>{award.guestComment || '嘉宾短评待补入典礼档案。'}</p></div>
      </div>
      <footer className="award-stage__foot"><span>PERSONAL PICKS · {year}</span><span>{award.number} — {awardCount} <ArrowDown size={14}/></span></footer>
    </div>
    <div className="guest-rail"><GuestCard guest={guest} image={award.guestImage} year={year} compact/><span className="rail-caption">A CEREMONY OF ONE<br/>FOR THE GAMES THAT STAYED</span></div>
  </article>
}

