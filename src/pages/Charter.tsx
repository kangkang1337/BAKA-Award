import { ArrowLeft } from 'lucide-react'
import { Brand } from '../components/Brand'
import {
  charterAwards,
  charterClosing,
  charterEmphasis,
  charterIntro,
  charterPrinciples,
  charterRelations,
  charterSpecialAwards,
  charterSpecialIntro,
  charterSpecialOutro,
} from '../data/charter'
import '../styles/charter.css'

/**
 * BAKA AWARD 评选章程 —— 独立子页面，完整四节。
 * 首页的 #charter 区块只放摘要，链接到这里。
 */
export function Charter({ onHome }: { onHome: () => void }) {
  return <main className="charter-doc">
    <header className="charter-doc__topbar">
      <Brand onHome={onHome}/>
      <span className="charter-doc__note">THE CHARTER</span>
      <button className="charter-doc__back" onClick={onHome}><ArrowLeft size={13}/> ARCHIVE</button>
    </header>

    <section className="charter-doc__hero">
      <div className="charter-doc__kicker"><span/>BAKA AWARD · THE CHARTER</div>
      <h1>BAKA AWARD<br/><em>评选章程</em></h1>
      <p className="charter-doc__hero-note">HOW BAKA AWARD IS JUDGED</p>
    </section>

    <section className="charter-doc__section" id="principles">
      <div className="charter-doc__head"><span>01</span><h2>评选原则</h2></div>
      {charterIntro.map((paragraph, index) => <p key={index} className="charter-doc__para">{paragraph}</p>)}
      <ol className="charter-doc__list">
        {charterPrinciples.map((item, index) => <li key={index}>{item}</li>)}
      </ol>
    </section>

    <section className="charter-doc__section" id="awards">
      <div className="charter-doc__head"><span>02</span><h2>常设奖项</h2></div>
      <div className="charter-doc__awards">
        {charterAwards.map(award => <article className="charter-award" id={award.id} key={award.id}>
          <div className="charter-award__title"><span>{award.number}</span><h3>{award.title}</h3></div>
          <div className="charter-award__en">{award.english}</div>
          <p>{award.note}</p>
          {award.note2 && <p>{award.note2}</p>}
        </article>)}
      </div>
    </section>

    <section className="charter-doc__section" id="special">
      <div className="charter-doc__head"><span>03</span><h2>当届特别奖 <i>（彩蛋奖项）</i></h2></div>
      <p className="charter-doc__para">{charterSpecialIntro}</p>
      <div className="charter-doc__awards charter-doc__awards--special">
        {charterSpecialAwards.map(award => <article className="charter-award" id={award.id} key={award.id}>
          <div className="charter-award__title">
            {award.resident && <span className="charter-award__badge">常驻</span>}
            <h3>{award.title}</h3>
          </div>
          <div className="charter-award__en">{award.english}</div>
          <p>{award.note}</p>
        </article>)}
      </div>
      <p className="charter-doc__para">{charterSpecialOutro}</p>
    </section>

    <section className="charter-doc__section" id="relations">
      <div className="charter-doc__head"><span>04</span><h2>关于奖项之间的关系</h2></div>
      {charterRelations.map((paragraph, index) => <p key={index} className="charter-doc__para">{paragraph}</p>)}
      <p className="charter-doc__emphasis">{charterEmphasis}</p>
      {charterClosing.map((paragraph, index) => <p key={index} className="charter-doc__para">{paragraph}</p>)}
    </section>

    <footer className="charter-doc__footer">
      <button onClick={onHome}><ArrowLeft size={13}/> 回到 BAKA AWARD</button>
    </footer>
  </main>
}
