import { ArrowLeft, Heart } from 'lucide-react'
import type { PersonalLikeEntry } from '../data/personalLikes'
import { personalLikes } from '../data/personalLikes'
import { Brand } from '../components/Brand'
import '../styles/personal-likes.css'

/** 按年度分组：年份倒序，年内的顺序保持数组里的手排顺序（不暗示名次） */
function groupByYear(entries: PersonalLikeEntry[]): Array<[number, PersonalLikeEntry[]]> {
  const map = new Map<number, PersonalLikeEntry[]>()
  for (const entry of entries) {
    const list = map.get(entry.year)
    if (list) list.push(entry)
    else map.set(entry.year, [entry])
  }
  return [...map.entries()].sort((left, right) => right[0] - left[0])
}

/**
 * NO MATTER WHAT, I LIKE IT —— 独立于典礼的个人收藏。
 * 不排名、不评奖、不参与任何评选；这里只负责留下喜欢。
 */
export function PersonalLikes({ onHome }: { onHome: () => void }) {
  const years = groupByYear(personalLikes)

  return <main className="likes-page">
    <header className="likes-topbar">
      <Brand onHome={onHome}/>
      <span className="likes-topbar__note">PERSONAL COLLECTION</span>
      <button className="likes-back" onClick={onHome}><ArrowLeft size={13}/> ARCHIVE</button>
    </header>

    <section className="likes-hero">
      <div className="likes-kicker"><span/><Heart size={11}/> BAKA AWARD · PERSONAL COLLECTION</div>
      <h1>NO MATTER WHAT,<br/><em>I LIKE IT.</em></h1>
      <p className="likes-hero__sub">无论什么，我喜欢</p>
      <p className="likes-hero__desc">有些游戏没能在这一年拿到奖项，但我依然喜欢它们。<br/>这里不排名，不评奖，只记录那些我不想遗漏的作品</p>
      <p className="likes-hero__claim">奖项有名额，但喜欢没有名额</p>
    </section>

    {years.length === 0
      ? <section className="likes-empty">
          <span>NOTHING HERE YET.</span>
          <p>还没有收录任何游戏</p>
        </section>
      : <div className="likes-years">
          {years.map(([year, entries], yearIndex) => <section className="likes-year" key={year}>
            <div className="likes-year__head">
              <span className="likes-year__number">{year}</span>
              <span className="likes-year__label">PERSONAL PICKS</span>
            </div>
            <div className="likes-grid">
              {entries.map((entry, entryIndex) => <article className="likes-card" key={entry.id}>
                <div className="likes-card__art">
                  {entry.image
                    ? <img src={entry.image} alt={`${entry.name} 的游戏画面`} loading={yearIndex === 0 && entryIndex === 0 ? 'eager' : 'lazy'} fetchPriority={yearIndex === 0 && entryIndex === 0 ? 'high' : undefined} decoding="async"/>
                    : <span className="likes-card__placeholder">NO IMAGE</span>}
                </div>
                <div className="likes-card__body">
                  <h3>{entry.name}</h3>
                  <p>{entry.note}</p>
                </div>
              </article>)}
            </div>
          </section>)}
        </div>}

    <footer className="likes-footer">
      <p>NOT EVERY GAME NEEDS TO WIN. I STILL LIKE THEM.</p>
      <button onClick={onHome}><ArrowLeft size={13}/> 回到 BAKA AWARD</button>
    </footer>
  </main>
}
