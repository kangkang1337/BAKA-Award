import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type TouchEvent } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Home as HomeIcon, SkipBack, SkipForward } from 'lucide-react'
import type { YearData } from '../types'
import { Brand } from '../components/Brand'
import { GuestCard } from '../components/GuestCard'
import { RibbonBurst } from '../components/RibbonBurst'
import { AwardStage } from '../layouts/AwardStage'
import { Starfall } from '../components/Starfall'
import { CeremonyCurtain } from '../components/CeremonyCurtain'
import { isPosterReady } from '../poster/ready'

type Scene = 'opening' | 'guest' | 'award' | 'summary' | 'nextGuest' | 'finale'

/**
 * 首次挂载时直接从地址栏 hash 决定场景与奖项索引，
 * 避免先渲染一帧 opening 再切到目标幕（移动端会看到闪烁，地址 hash 还会被写成 #opening 再改回来）。
 */
function initialSceneFromLocation(data: YearData): { scene: Scene; awardIndex: number } {
  const hash = window.location.hash.replace(/^#/, '')
  const hasSummary = Boolean(data.closingSummary)
  const hasNextGuest = Boolean(data.nextGuest)
  if (hash === 'opening' || hash === 'guest' || hash === 'finale') return { scene: hash, awardIndex: 0 }
  // 这一届没有写总结 / 还没定下一届嘉宾时，直链不能切到空白幕
  if (hash === 'summary' && hasSummary) return { scene: 'summary', awardIndex: 0 }
  if (hash === 'nextGuest' && hasNextGuest) return { scene: 'nextGuest', awardIndex: 0 }
  const ids = [...data.awards, ...(data.specialAward ? [data.specialAward] : [])].map(award => award.id)
  const index = hash ? ids.indexOf(hash) : -1
  if (index >= 0) return { scene: 'award', awardIndex: index }
  return { scene: 'opening', awardIndex: 0 }
}

export function Ceremony({ data, onHome, openLineup, openYearbook, openPoster }: { data: YearData; onHome: () => void; openLineup?: () => void; openYearbook?: () => void; openPoster?: () => void }) {
  const [initial] = useState(() => initialSceneFromLocation(data))
  const [scene, setScene] = useState<Scene>(initial.scene)
  const [curtainClosed, setCurtainClosed] = useState(false)
  const [awardIndex, setAwardIndex] = useState(initial.awardIndex)
  const [direction, setDirection] = useState(1)
  const touchStart = useRef<number | null>(null)
  const [nextGuestRevealed, setNextGuestRevealed] = useState(false)
  const totalAwards = data.awards.length + (data.specialAward ? 1 : 0)
  const gameOfTheYearAward = data.awards.find(award => award.id === 'goty')
  const allAwards = useMemo(() => [
    ...data.awards,
    ...(data.specialAward ? [data.specialAward] : []),
  ], [data.awards, data.specialAward])
  const gameOfTheYear = gameOfTheYearAward?.winner
  const revealGameOfTheYear = scene === 'award' && allAwards[awardIndex]?.id === 'goty'
  // 结尾两个可选环节：总结没写 / 下一届没定就跳过，进度条和圆点按实际存在的阶段算
  const hasSummary = Boolean(data.closingSummary)
  const hasNextGuest = Boolean(data.nextGuest)
  const summaryStep = 2 + totalAwards
  const nextGuestStep = summaryStep + (hasSummary ? 1 : 0)
  const finaleStep = nextGuestStep + (hasNextGuest ? 1 : 0)
  const totalSteps = finaleStep + 1

  // 翻页时把当前阶段写进地址，刷新或分享都能回到这里；用 replaceState 不堆历史
  useEffect(() => {
    const slug = scene === 'award' ? allAwards[awardIndex]?.id : scene
    if (!slug) return
    const nextUrl = `${window.location.pathname}${window.location.search}#${slug}`
    if (window.location.pathname + window.location.search + window.location.hash !== nextUrl) {
      window.history.replaceState(window.history.state, '', nextUrl)
    }
  }, [scene, awardIndex, allAwards])
  const nextAwardToPreload = scene === 'award' ? allAwards[awardIndex + 1] : scene === 'finale' ? undefined : allAwards[0]
  const step = scene === 'opening' ? 0 : scene === 'guest' ? 1 : scene === 'award' ? awardIndex + 2
    : scene === 'summary' ? summaryStep : scene === 'nextGuest' ? nextGuestStep : finaleStep
  const beginAwards = useCallback(() => { setAwardIndex(0); setScene('award') }, [])
  const next = useCallback(() => {
    setDirection(1)
    if (scene === 'opening') setScene('guest')
    else if (scene === 'guest') beginAwards()
    else if (scene === 'award' && awardIndex < allAwards.length - 1) setAwardIndex(i => i + 1)
    else if (scene === 'award') setScene(hasSummary ? 'summary' : hasNextGuest ? 'nextGuest' : 'finale')
    else if (scene === 'summary') setScene(hasNextGuest ? 'nextGuest' : 'finale')
    else if (scene === 'nextGuest') setScene('finale')
    else onHome()
  }, [scene, awardIndex, allAwards.length, beginAwards, onHome, hasSummary, hasNextGuest])
  const previous = useCallback(() => {
    setDirection(-1)
    if (scene === 'guest') setScene('opening')
    else if (scene === 'award' && awardIndex > 0) setAwardIndex(i => i - 1)
    else if (scene === 'award') setScene('guest')
    else if (scene === 'summary') { setScene('award'); setAwardIndex(allAwards.length - 1) }
    else if (scene === 'nextGuest') {
      if (hasSummary) setScene('summary')
      else { setScene('award'); setAwardIndex(allAwards.length - 1) }
    }
    else if (scene === 'finale') {
      if (hasNextGuest) setScene('nextGuest')
      else if (hasSummary) setScene('summary')
      else { setScene('award'); setAwardIndex(allAwards.length - 1) }
    }
    else onHome()
  }, [scene, awardIndex, allAwards.length, onHome, hasSummary, hasNextGuest])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); next() }
      if (e.key === 'ArrowLeft') { e.preventDefault(); previous() }
      if (e.key === 'Escape') onHome()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [next, previous, onHome])
  useEffect(() => {
    if (!nextAwardToPreload) return
    const winner = nextAwardToPreload.winner
    const imageSources = new Set([
      winner?.cover,
      ...(winner?.screenshots ?? []),
      nextAwardToPreload.guestImage,
      data.guest.image,
      data.nextGuest?.image,
    ].filter((src): src is string => Boolean(src)))
    for (const src of imageSources) {
      const image = new Image()
      image.decoding = 'async'
      image.fetchPriority = 'low'
      image.src = src
    }
  }, [nextAwardToPreload, data.guest.image, data.nextGuest?.image])
  const handleTouchStart = (e: TouchEvent) => { touchStart.current = e.touches[0]?.clientX ?? null }
  const handleTouchEnd = (e: TouchEvent) => {
    if (touchStart.current === null) return
    const touch = e.changedTouches[0]
    if (!touch) { touchStart.current = null; return }
    const delta = touch.clientX - touchStart.current
    if (Math.abs(delta) > 55) delta < 0 ? next() : previous()
    touchStart.current = null
  }
  const progress = scene === 'finale' ? 100 : Math.round((step / finaleStep) * 100)
  useEffect(() => {
    setCurtainClosed(false)
    if (scene === 'finale' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setCurtainClosed(true)
    }
  }, [scene])
  // 每次进入下一届揭晓都是模糊状态，点一下才亮出来
  useEffect(() => {
    if (scene !== 'nextGuest') setNextGuestRevealed(false)
  }, [scene])
  return <main className={`ceremony-page ceremony-page--${data.year}`} style={{ '--bg': data.theme.background, '--fg': data.theme.foreground, '--accent': data.theme.accent, '--accent-soft': data.theme.accentSecondary ?? data.theme.accent, '--muted': data.theme.secondary, '--grid': data.theme.grid, '--type': data.theme.typography } as CSSProperties} onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
    <div className="ceremony-grain" aria-hidden="true"/>
    {revealGameOfTheYear && (data.year === 2026 ? <Starfall key="goty-starfall"/> : <RibbonBurst key="goty-ribbon-burst"/>)}
    <header className="ceremony-topbar"><Brand onHome={onHome}/><div className="ceremony-edition"><span>BAKA AWARD</span><i>/</i>{data.year} <span className="edition-state">{scene === 'opening' ? 'OPENING' : scene === 'guest' ? 'GUEST' : scene === 'summary' ? 'SUMMARY' : scene === 'nextGuest' ? 'NEXT GUEST' : scene === 'finale' ? 'FINALE' : `AWARD ${String(awardIndex + 1).padStart(2, '0')}`}</span></div><button className="home-button" onClick={() => openLineup?.()}><span>PROGRAM</span></button><button className="home-button" onClick={onHome}><HomeIcon size={15}/><span>ARCHIVE</span></button></header>
    <div className="ceremony-progress"><span>{data.edition}</span><div className="progress-track"><i style={{ width: `${progress}%` }}/></div><span>{String(step).padStart(2, '0')}<i> / {String(finaleStep).padStart(2, '0')}</i></span></div>
    <section className={`ceremony-stage ${scene === 'finale' ? 'ceremony-stage--closing' : ''}`} key={`${scene}-${awardIndex}-${direction}`}>
      {scene === 'opening' && (data.year === 2027
        ? <article className="frequency-cover scene-enter" aria-label="2027 BAKA AWARD 低频共振开场">
            <div className="frequency-cover__glow" aria-hidden="true"/>
            <div className="frequency-cover__bars" aria-hidden="true">{[42, 66, 30, 78, 52, 88, 36, 60, 74, 44, 92, 56, 70, 34].map((height, index) => <i key={index} style={{ height: `${height}%`, animationDelay: `${(index % 5) * .18}s` }}/>)}</div>
            <div className="frequency-cover__index">BAKA AWARD <span>·</span> THIRD CEREMONY <span>·</span> 2027</div>
            <div className="frequency-cover__copy">
              <p className="frequency-cover__kicker"><i/> PERSONAL GAME ARCHIVE / 03</p>
              <h1>2027</h1>
              <p className="frequency-cover__title">低频共振<br/><em>LOW FREQUENCY</em></p>
              <p className="frequency-cover__note">深夜、蓝色灯光、低音。<br/>这一年，照自己的节奏来</p>
              <div className="frequency-cover__signature"><span>RYO YAMADA</span><i/><span>GUEST OF THE YEAR</span></div>
            </div>
            <div className="frequency-cover__margin-note">LOW FREQUENCY<br/><span>KEEP THE VOLUME LOW.<br/>KEEP THE TEMPO YOURS.</span></div>
            <span className="frequency-cover__folio">03 <i>—</i> 10</span>
          </article>
        : data.year === 2026
        ? <article className="voyage-cover scene-enter" aria-label="2026 BAKA AWARD 星空宴会开场">
            <div className="voyage-cover__nebula" aria-hidden="true"/><div className="voyage-cover__planet" aria-hidden="true"/><div className="voyage-cover__orbit voyage-cover__orbit--one" aria-hidden="true"/><div className="voyage-cover__orbit voyage-cover__orbit--two" aria-hidden="true"/>
            <div className="voyage-cover__index">BAKA AWARD <span>·</span> SECOND CEREMONY <span>·</span> 2026</div>
            <div className="voyage-cover__copy"><p className="voyage-cover__kicker"><i/> PERSONAL GAME ARCHIVE / 02</p><h1>2026</h1><p className="voyage-cover__title">在无边的世界里<br/><em>相遇，然后一起走一段</em></p><p className="voyage-cover__note">一整年的路，在这里稍作停留。<br/>把玩过的世界、记得的片刻，留给今夜。</p><div className="voyage-cover__signature"><span>IBUKI SUIKA</span><i/> <span>GUEST OF THE YEAR</span></div></div>
            <div className="voyage-table-scene" aria-hidden="true"><div className="voyage-table-scene__horizon"/><div className="voyage-table-scene__planet-small"/><div className="voyage-table-scene__table"><i className="voyage-table-scene__cloth"/><i className="voyage-table-scene__book"/><i className="voyage-table-scene__ticket"/><i className="voyage-table-scene__cup"/><i className="voyage-table-scene__lantern"/></div><div className="voyage-table-scene__guest"><i className="voyage-figure__horn voyage-figure__horn--left"/><i className="voyage-figure__horn voyage-figure__horn--right"/><i className="voyage-figure__hair"/><i className="voyage-figure__face"/><i className="voyage-figure__body"/><i className="voyage-figure__cup"/></div><span className="voyage-table-scene__caption">ONE SMALL TABLE / A VERY LARGE UNIVERSE</span></div>
            <div className="voyage-cover__margin-note">TRAVEL NOTE № 026<br/><span>THE NIGHT IS WIDE.<br/>THIS MOMENT IS OURS.</span></div><span className="voyage-cover__folio">02 <i>—</i> 16</span>
          </article>
        : <article className="opening-scene scene-enter"><div className="opening-watermark">FIRST<br/>EDITION</div><div className="opening-main"><div className="eyebrow"><span className="live-dot"/> A PERSONAL CEREMONY · {data.year}</div><p className="opening-pretitle">THE YEAR IN GAMES</p><h1>BAKA<br/><span>AWARD</span></h1><div className="opening-year">{String(data.year).slice(0, 2)}<span>{String(data.year).slice(-2)}</span><b>{data.edition}</b></div><p className="opening-caption">个人年度游戏颁奖典礼。<br/>泉此方：「今年也玩了不少嘛。」</p></div><div className="opening-seal"><span>BAKA<br/>AWARD</span><i>✳</i><small>VOL. 01</small></div><div className="opening-coordinates">ARCHIVE NO. 001<br/>PERSONAL PICKS / {data.year}</div></article>)}
      {scene === 'guest' && <article className="guest-scene scene-enter"><div className="guest-scene__text"><div className="eyebrow">STAGE 02 / THE FACE OF THIS YEAR</div><p className="guest-overline">MEET THE GUEST</p><h1>本届<br/><em>Guest</em></h1><p>{data.guest.introduction}</p><div className="guest-status">{data.year} GUEST <b>·</b> {data.guest.displayName}</div></div><GuestCard guest={data.guest} year={data.year}/><span className="guest-scene__index">02 <i>/ {finaleStep}</i></span></article>}
      {scene === 'award' && <AwardStage award={allAwards[awardIndex]!} guest={data.guest} year={data.year} awardCount={totalAwards} active/>}
      {scene === 'summary' && data.closingSummary && <article className="summary-scene scene-enter">
        <div className="eyebrow"><span className="live-dot"/> GUEST SUMMARY · {data.year}</div>
        <h1>这一年的<br/><em>最后一句话</em></h1>
        <div className="summary-scene__body">
          {data.closingSummary.split(/\n+/).filter(line => line.trim()).map((line, index) => <p key={index}>{line}</p>)}
        </div>
        <span className="summary-scene__sign">{data.guest.displayName}</span>
      </article>}
      {scene === 'nextGuest' && data.nextGuest && <article className={`next-guest-scene scene-enter${nextGuestRevealed ? ' is-revealed' : ''}`} role="button" tabIndex={0} aria-label="揭晓下一届嘉宾" onClick={() => setNextGuestRevealed(true)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setNextGuestRevealed(true) } }}>
        <div className="eyebrow">NEXT YEAR'S GUEST</div>
        <div className="next-guest-scene__year">{data.nextGuest.year}</div>
        <div className="next-guest-scene__label">THE NEXT ARRIVAL</div>
        <figure className="next-guest-scene__art">
          <img src={data.nextGuest.image} alt={data.nextGuest.displayName} loading="lazy" decoding="async"/>
        </figure>
        <div className="next-guest-scene__name">{data.nextGuest.displayName}</div>
        <div className="next-guest-scene__note">SEE YOU NEXT YEAR</div>
        {!nextGuestRevealed && <span className="next-guest-scene__hint">点击揭晓</span>}
      </article>}
      {scene === 'finale' && <article className={`finale-scene scene-enter ${data.year === 2026 ? 'finale-scene--voyage' : ''}`}><div className="finale-lines" aria-hidden="true"/><div className="eyebrow"><span className="live-dot"/> END OF CEREMONY · {data.year}</div><p>AND THE YEAR'S BIGGEST AWARD GOES TO...</p><h1>BAKA<br/><span>GAME OF<br/>THE YEAR</span></h1><div className="finale-winner">{gameOfTheYear?.name ?? '获奖名单待揭晓'}</div><p className="finale-note">{data.finaleNote ?? <>这一年的游戏旅程暂告一段落。<br/>档案留存，下一届再见。</>}</p><button className="finale-home" onClick={onHome}>返回年度档案馆 <ArrowUpRight size={16}/></button><button className="finale-home" onClick={() => openYearbook?.()}>查看历年年度印记 <ArrowUpRight size={16}/></button></article>}
    </section>
    <nav className="award-nav" aria-label="颁奖典礼导航"><button className="nav-arrow" onClick={previous} aria-label="上一个阶段"><ArrowLeft/></button><div className="nav-middle"><span>{scene === 'award' ? allAwards[awardIndex]?.title : scene === 'opening' ? 'OPENING' : scene === 'guest' ? 'INTRODUCING THE GUEST' : scene === 'summary' ? 'THE YEAR IN CLOSING' : scene === 'nextGuest' ? "NEXT YEAR'S GUEST" : 'THE FINALE'}</span><div className="nav-dots">{Array.from({ length: totalSteps }, (_, i) => <button key={i} aria-label={`跳转至第 ${i + 1} 阶段`} className={i === step ? 'is-current' : i < step ? 'is-past' : ''} onClick={() => { if (i === 0) setScene('opening'); else if (i === 1) setScene('guest'); else if (i < 2 + totalAwards) { setAwardIndex(i - 2); setScene('award') } else if (hasSummary && i === summaryStep) setScene('summary'); else if (hasNextGuest && i === nextGuestStep) setScene('nextGuest'); else setScene('finale') }}/>)}</div></div><button className="nav-arrow nav-arrow--next" onClick={next} aria-label="下一个阶段"><ArrowRight/></button><span className="nav-key-hint"><SkipBack size={12}/> <SkipForward size={12}/> USE ← →</span></nav>
    {scene === 'opening' && <CeremonyCurtain mode="opening"/>}
    {scene === 'finale' && <>
      <CeremonyCurtain mode="closing" onComplete={() => setCurtainClosed(true)}/>
      {curtainClosed && <button className="finale-return-hitarea" onClick={onHome} aria-label="返回年度档案馆">
        <span>点击任意位置返回年度档案馆</span>
      </button>}
      {curtainClosed && isPosterReady(data) && <button className="finale-poster" onClick={() => openPoster?.()}>
        <span>GENERATE YEAR POSTER</span> <ArrowUpRight size={13}/>
      </button>}
    </>}
  </main>
}

