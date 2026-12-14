import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import type { CSSProperties } from 'react'
import type { YearData } from '../types'
import { Brand } from '../components/Brand'
import '../styles/ceremony-lineup.css'

export function CeremonyLineup({ data, onHome, onNavigate }: {
  data: YearData
  onHome: () => void
  onNavigate: (path: string) => void
}) {
  const allAwards = [...data.awards, ...(data.specialAward ? [data.specialAward] : [])]

  return <main className="lineup-page" style={{
    '--bg': data.theme.background,
    '--fg': data.theme.foreground,
    '--accent': data.theme.accent,
    '--muted': data.theme.secondary,
    '--grid': data.theme.grid,
  } as CSSProperties}>
    <header className="lineup-topbar">
      <Brand onHome={onHome}/>
      <span className="lineup-edition">BAKA AWARD / {data.year} · PROGRAM</span>
      <button className="lineup-back" onClick={() => onNavigate(`/${data.year}`)}>
        <ArrowLeft size={14}/> 回到典礼
      </button>
    </header>

    <section className="lineup-intro">
      <div className="lineup-kicker"><span/>THE PROGRAMME · {data.year}</div>
      <h1>{data.year} <em>获奖名单</em></h1>
      <p>一份节目单，也是一份结果。点击任意一行，直接跳进那一幕颁奖。</p>
    </section>

    <section className="lineup-table" role="table" aria-label={`${data.year} 年获奖名单`}>
      <div className="lineup-row lineup-row--head" role="row">
        <span>分类</span>
        <span>获奖者</span>
        <span/>
      </div>
      {allAwards.map(award => <button
        key={award.id}
        className="lineup-row"
        role="row"
        onClick={() => onNavigate(`/${data.year}#${award.id}`)}
      >
        <span className="lineup-row__title">
          <b>{award.number}</b>
          <span>
            <strong>{award.title}</strong>
            <small>{award.english}</small>
          </span>
        </span>
        <span className="lineup-row__winner">{award.winner?.name ?? '待揭晓'}</span>
        <span className="lineup-row__go"><ArrowUpRight size={15}/></span>
      </button>)}
    </section>

    <footer className="lineup-footer">
      <a href="/" onClick={event => { event.preventDefault(); onHome() }}><ArrowLeft size={13}/> 回到 BAKA AWARD</a>
      <span>CEREMONY MODE AT /{data.year}</span>
    </footer>
  </main>
}
