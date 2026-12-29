import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUpRight, BookOpen, CalendarDays, Film, Gamepad2, Heart, Hourglass, LayoutGrid, Medal, MoveRight, Trophy } from 'lucide-react'
import { Brand } from '../components/Brand'
import { charterPrinciples } from '../data/charter'
import { ANTICIPATED_FALLBACK, type AnticipatedYear } from '../data/anticipated'
import { loadAnticipated } from '../lib/anticipated-api'

export function Home({ openCeremony, openMobileEx, openSteamFilm, openHall, openPanorama, openBadges, openYearbook, openLikes, openCharter, openAnticipated, openProfile, openMonthly }: { openCeremony: (year: number) => void; openMobileEx: () => void; openSteamFilm: () => void; openHall: () => void; openPanorama: () => void; openBadges: () => void; openYearbook: () => void; openLikes: () => void; openCharter: () => void; openAnticipated: () => void; openProfile: () => void; openMonthly: () => void }) {
  const [anticipatedYears, setAnticipatedYears] = useState<AnticipatedYear[]>(ANTICIPATED_FALLBACK)
  useEffect(() => {
    let alive = true
    loadAnticipated().then(list => { if (alive) setAnticipatedYears(list) }).catch(() => undefined)
    return () => { alive = false }
  }, [])
  const anticipatedYear = [...anticipatedYears].sort((left, right) => right.year - left.year)[0]
  return <main className="home-page">
    <nav className="topbar"><Brand/><span className="topbar-note"><span className="live-dot"/> INDEPENDENT · PERSONAL · ANNUAL</span><a className="topbar-link" href="#archive">ABOUT THE ARCHIVE <ArrowUpRight size={14}/></a></nav>
    <section className="home-hero">
      <div className="hero-grid" aria-hidden="true"/><div className="hero-vertical">PERSONAL GAME AWARDS / EST. 2025</div>
      <div className="hero-copy"><div className="eyebrow"><span className="live-dot"/> AN ANNUAL ARCHIVE OF PLAY</div><h1>BAKA<br/><span>AWARD</span><sup>®</sup></h1><div className="hero-bottom"><p>一个人玩了一整年游戏之后，<br/>认真给自己办的一场颁奖典礼</p><span className="hero-index">01 — ∞</span></div><div className="home-entry-links"><a className="steam-film-home-link" href="/steam-film" onClick={event => { event.preventDefault(); openSteamFilm() }}><span className="steam-film-home-link__icon"><Film size={15}/></span><span><b>FIRST PLAY TIMELINE</b><small>每段旅程，都有一个开始</small></span><MoveRight size={16}/></a><a className="steam-film-home-link" href="/hall" onClick={event => { event.preventDefault(); openHall() }}><span className="steam-film-home-link__icon"><Trophy size={15}/></span><span><b>HALL OF COMPLETION</b><small>每一款玩到 100% 的游戏</small></span><MoveRight size={16}/></a><a className="steam-film-home-link" href="/panorama" onClick={event => { event.preventDefault(); openPanorama() }}><span className="steam-film-home-link__icon"><LayoutGrid size={15}/></span><span><b>PLAYTIME PANORAMA</b><small>时间都去哪了</small></span><MoveRight size={16}/></a><a className="steam-film-home-link" href="/badges" onClick={event => { event.preventDefault(); openBadges() }}><span className="steam-film-home-link__icon"><Medal size={15}/></span><span><b>BADGE CABINET</b><small>合成的那些徽章</small></span><MoveRight size={16}/></a><a className="steam-film-home-link" href="/yearbook" onClick={event => { event.preventDefault(); openYearbook() }}><span className="steam-film-home-link__icon"><BookOpen size={15}/></span><span><b>YEARBOOK</b><small>历届嘉宾与年度游戏</small></span><MoveRight size={16}/></a><a className="steam-film-home-link" href="/likes" onClick={event => { event.preventDefault(); openLikes() }}><span className="steam-film-home-link__icon"><Heart size={15}/></span><span><b>NO MATTER WHAT, I LIKE IT</b><small>没能拿到奖项，也依然喜欢的游戏</small></span><MoveRight size={16}/></a><a className="steam-film-home-link" href="/steam-film/me" onClick={event => { event.preventDefault(); openProfile() }}><span className="steam-film-home-link__icon"><Gamepad2 size={15}/></span><span><b>CUTEKK'S PROFILE</b><small>我的 Steam 收藏</small></span><MoveRight size={16}/></a><a className="steam-film-home-link" href="/steam-film/monthly" onClick={event => { event.preventDefault(); openMonthly() }}><span className="steam-film-home-link__icon"><CalendarDays size={15}/></span><span><b>MONTHLY REPORT</b><small>每个月都发生了什么</small></span><MoveRight size={16}/></a><span className="steam-film-home-link steam-film-home-link--soon" aria-disabled="true"><span className="steam-film-home-link__icon"><Hourglass size={15}/></span><span><b>YEARLY REPORT</b><small>COMING SOON</small></span></span></div></div>
      <figure className="hero-character" aria-label="琪露诺插画主视觉">
        <div className="hero-character__art"><img src="/images/branding/home-character.webp" alt="琪露诺站在冰晶之间" fetchPriority="high"/></div>
        <figcaption><span>BAKA AWARD / 2026</span><span>YEAR IN PLAY</span></figcaption>
        <span className="hero-character__index" aria-hidden="true">FIG. 01</span>
      </figure>
      <a className="scroll-cue" href="#archive"><span>SCROLL TO EXPLORE</span><ArrowDown size={15}/></a>
      <div className="hero-side-note">NO JURY<br/>NO SCORE<br/>JUST MY YEAR.</div>
    </section>
    <section className="archive-section" id="archive">
      <div className="section-kicker"><span>01 / THE ARCHIVE</span><span>AN OPEN FILE ON PLAY</span></div>
      <div className="archive-intro"><div><div className="eyebrow">CEREMONY ARCHIVE</div><h2>每一年<br/>都值得一场典礼</h2></div><p>不代表任何媒体、组织或行业机构<br/>只是认真记录这一年玩过、记得、喜欢的游戏</p></div>
      <button className="year-card year-card--ready" onClick={() => openCeremony(2025)}>
        <span className="year-card__number">2025</span><span className="year-card__meta"><span className="year-pill"><span className="live-dot"/> FIRST CEREMONY</span><strong>第一届 · 年度颁奖典礼</strong><small>10 AWARDS + BONUS · 2025</small></span><span className="year-card__open"><MoveRight/></span><span className="year-card__ghost">25</span>
      </button>
      <button className="year-card year-card--ready year-card--2026" onClick={() => openCeremony(2026)}>
        <span className="year-card__number">2026</span><span className="year-card__meta"><span className="year-pill"><span className="year-moon"/> SECOND CEREMONY · OPENING</span><strong>第二届 · 在星空下继续同行</strong><small>15 AWARDS + GUEST PICK · 2026</small></span><span className="year-card__open"><MoveRight/></span><span className="year-card__ghost">26</span>
      </button>
      <button className="year-card year-card--ready year-card--2027" onClick={() => openCeremony(2027)}>
        <span className="year-card__number">2027</span><span className="year-card__meta"><span className="year-pill"><span className="year-wave"/> THIRD CEREMONY · LOW FREQUENCY</span><strong>第三届 · 低频共振</strong><small>10 AWARDS · 2027</small></span><span className="year-card__open"><MoveRight/></span><span className="year-card__ghost">27</span>
      </button>
      <button className="mobile-ex-archive-link" onClick={openMobileEx}>
        <span className="mobile-ex-archive-link__mark">EX</span>
        <span className="mobile-ex-archive-link__copy"><span>BAKA AWARD EX / MOBILE · 2026</span><strong>手机里的小日子</strong><small>一份关于今年手机里那些游戏的日常记录</small></span>
        <span className="mobile-ex-archive-link__open"><MoveRight size={20}/></span>
      </button>
    </section>
    <section className="charter-section" id="charter">
      <div className="section-kicker"><span>02 / THE CHARTER</span><span>HOW BAKA AWARD IS JUDGED</span></div>
      <div className="charter-intro">
        <div className="eyebrow">THE RULES, SUCH AS THEY ARE</div>
        <h2>BAKA AWARD<br/><em>评选章程</em></h2>
        <p>BAKA AWARD 是个人年度游戏评选，所有奖项均来自个人实际游玩体验和主观判断。评选不采用统一评分、量化权重或评委投票。</p>
      </div>
      <ol className="charter-principles">
        {charterPrinciples.map((item, index) => <li key={index}>{item}</li>)}
      </ol>
      <a className="charter-more" href="/charter" onClick={event => { event.preventDefault(); openCharter() }}>
        阅读完整章程 <ArrowUpRight size={15}/>
      </a>
    </section>
    <section className="anticipated-section" id="anticipated">
      <div className="section-kicker"><span>03 / LOOKING AHEAD</span><span>THE NEXT ADVENTURE IS WAITING</span></div>
      <div className="anticipated-intro">
        <div className="eyebrow">GAMES I CAN'T WAIT TO PLAY</div>
        <h2>MOST ANTICIPATED<br/><em>明年期待</em></h2>
        <p>The next adventure is waiting — 下一年想玩的游戏，不按发售日，也不是必须完成的清单。</p>
      </div>
      <div className="anticipated-preview">
        <span className="anticipated-preview__year">{anticipatedYear?.year ?? 2027}</span>
        <ul className="anticipated-preview__list">
          {(anticipatedYear?.games ?? []).slice(0, 4).map(game => <li key={game.id}>{game.name}</li>)}
        </ul>
        <a className="anticipated-more" href="/anticipated" onClick={event => { event.preventDefault(); openAnticipated() }}>
          VIEW EXPECTATIONS <ArrowUpRight size={15}/>
        </a>
      </div>
    </section>
    <footer className="site-footer"><Brand/><p>A PERSONAL PROJECT. MADE OF GAMES, TIME & OPINION.</p><span>© BAKA AWARD 2025—2027</span></footer>
  </main>
}

