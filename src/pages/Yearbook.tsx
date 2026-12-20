import type { CSSProperties } from 'react'
import type { YearData } from '../types'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { Brand } from '../components/Brand'
import '../styles/yearbook.css'

/**
 * 年度印记：每届的嘉宾和年度游戏，逐年累积的纪念册。
 * 数据直接从 YearData 取（guest + goty 奖项），不另外维护一份名单。
 */
export function Yearbook({ years, onHome, onNavigate }: {
  years: YearData[]
  onHome: () => void
  onNavigate: (path: string) => void
}) {
  const sorted = [...years].sort((left, right) => right.year - left.year)

  return <main className="yearbook-page">
    <header className="yearbook-topbar">
      <Brand onHome={onHome}/>
      <span className="yearbook-note">GUESTS &amp; GAME OF THE YEAR</span>
      <button className="yearbook-back" onClick={onHome}><ArrowLeft size={13}/> ARCHIVE</button>
    </header>

    <section className="yearbook-intro">
      <div className="yearbook-kicker"><span/>BAKA AWARD · YEARBOOK</div>
      <h1>年度<br/><em>印记</em></h1>
      <p>THE GUESTS AND THE GAMES THAT STAYED.</p>
    </section>

    <section className="yearbook-list">
      {sorted.map((year, index) => {
        const goty = year.awards.find(award => award.id === 'goty')
        const gotyImage = goty?.winner?.cover ?? goty?.winner?.screenshots?.[0]
        const style = {
          '--year-bg': year.theme.background,
          '--year-fg': year.theme.foreground,
          '--year-accent': year.theme.accent,
          '--year-grid': year.theme.grid,
        } as CSSProperties

        return <article className="yearbook-year" key={year.year} style={style}>
          <div className="yearbook-year__index">
            <span>{year.year}</span>
            <i>{year.edition}</i>
          </div>
          <div className="yearbook-year__grid">
            <figure className="yearbook-slot yearbook-slot--guest">
              <div className="yearbook-slot__art">
                {year.guest.image
                  ? <img src={year.guest.image} alt="" loading={index === 0 ? 'eager' : 'lazy'} fetchPriority={index === 0 ? 'high' : undefined} decoding="async"
                      onError={event => { event.currentTarget.hidden = true }}/>
                  : null}
              </div>
              <figcaption>
                <span>{year.year} · GUEST</span>
                <b>{year.guest.displayName}</b>
                {year.guest.quote && <p className="yearbook-slot__quote">「{year.guest.quote}」</p>}
              </figcaption>
            </figure>
            <figure className="yearbook-slot yearbook-slot--goty">
              <div className="yearbook-slot__art">
                {gotyImage
                  ? <img src={gotyImage} alt="" loading={index === 0 ? 'eager' : 'lazy'} fetchPriority={index === 0 ? 'high' : undefined} decoding="async"
                      onError={event => { event.currentTarget.hidden = true }}/>
                  : null}
              </div>
              <figcaption>
                <span>{year.year} · GAME OF THE YEAR</span>
                <b>{goty?.winner?.name ?? '待揭晓'}</b>
              </figcaption>
            </figure>
          </div>
          <div className="yearbook-year__links">
            <button onClick={() => onNavigate(`/${year.year}`)}>
              WATCH CEREMONY <ArrowUpRight size={14}/>
            </button>
            <button onClick={() => onNavigate(`/${year.year}#goty`)}>
              VIEW WINNER <ArrowUpRight size={14}/>
            </button>
          </div>
        </article>
      })}
    </section>

    <footer className="yearbook-footer">
      <a href="/" onClick={event => { event.preventDefault(); onHome() }}><ArrowLeft size={13}/> 回到 BAKA AWARD</a>
      <span>ONE EDITION PER YEAR</span>
    </footer>
  </main>
}
