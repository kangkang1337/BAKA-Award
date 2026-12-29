import { useCallback, useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { AlertCircle, ArrowLeft, ArrowRight, CalendarDays, Clock3, RotateCw, Trophy } from 'lucide-react'
import { SteamFilmNav } from '../components/SteamFilmNav'
import '../styles/steam-monthly.css'

interface DailyTotal { date: string; minutes: number; games: number }

interface CalendarDay {
  date: string
  appId: number | null
  name: string | null
  minutes: number | null
  totalMinutes: number
  games: { appId: number; name: string; minutes: number }[]
  achievements: number | null
}

interface MonthlyReport {
  month: string
  status: 'ready' | 'insufficient' | 'empty'
  coverage: { start: string; end: string; sampledDays: number } | null
  totals: {
    playtimeMinutes: number | null
    comparedGames: number
    addedGames: number
    removedGames: number
    skippedRegressions: number
  }
  active: { appId: number; name: string; minutes: number }[]
  achievements: { unlocked: number | null; comparedGames: number } | null
  daily: DailyTotal[]
  calendar: CalendarDay[]
  milestones: { kind: 'new-game' | 'perfect' | 'achievement'; appId: number; name: string; detail: string }[]
  acquired: { appId: number; name: string }[]
  played: { appId: number; name: string; minutes: number }[]
  activeDays: number
  notes: string[]
}

const BASE_URL = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`
const API_ROOT = new URL(`${BASE_URL}v1/`, window.location.origin)
const coverUrl = (appId: number) => new URL(`cover/${appId}`, API_ROOT).toString()

/** Asia/Shanghai 的当前月份，与采样键保持一致。 */
function currentMonth() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit' })
    .formatToParts(new Date())
  const year = parts.find(part => part.type === 'year')?.value
  const month = parts.find(part => part.type === 'month')?.value
  return `${year}-${month}`
}

function shiftMonth(month: string, delta: number) {
  const [year, raw] = month.split('-').map(Number)
  const total = year! * 12 + (raw! - 1) + delta
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

function monthLabel(month: string) {
  const [year, raw] = month.split('-')
  return `${year} 年 ${Number(raw)} 月`
}

function shortDate(value: string) {
  const [, month, day] = value.split('-')
  return `${Number(month)}/${Number(day)}`
}

function durationLabel(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!hours) return `${rest.toLocaleString('zh-CN')} 分钟`
  return rest ? `${hours.toLocaleString('zh-CN')} 小时 ${rest} 分钟` : `${hours.toLocaleString('zh-CN')} 小时`
}

/**
 * 这个月的每一天：有当日时长增量的格子用玩得最多的那款游戏的封面，
 * 当天没有游玩记录的用休息图，没有采样的日子只留日期数字。
 */
function MonthCalendar({ month, calendar }: { month: string; calendar: CalendarDay[] }) {
  const [year, monthNumber] = month.split('-').map(Number)
  const [selected, setSelected] = useState<CalendarDay | null>(null)
  const byDate = new Map(calendar.map(entry => [entry.date, entry]))
  // 周一作为第一列
  const offset = (new Date(Date.UTC(year!, monthNumber! - 1, 1)).getUTCDay() + 6) % 7
  const total = new Date(Date.UTC(year!, monthNumber!, 0)).getUTCDate()

  const cells: (number | null)[] = []
  for (let index = 0; index < offset; index += 1) cells.push(null)
  for (let day = 1; day <= total; day += 1) cells.push(day)

  const pick = (entry: CalendarDay) =>
    setSelected(current => (current?.date === entry.date ? null : entry))

  return <section className="steam-monthly-calendar">
    <div className="steam-monthly-section-head"><span>PLAY CALENDAR</span><h2>这个月的每一天</h2></div>
    <div className="steam-calendar__weekdays">
      {['一', '二', '三', '四', '五', '六', '日'].map(label => <span key={label}>{label}</span>)}
    </div>
    <div className="steam-calendar__grid">
      {cells.map((day, index) => {
        if (day === null) return <div key={`blank-${index}`} className="steam-calendar__cell is-blank"/>
        const date = `${month}-${String(day).padStart(2, '0')}`
        const entry = byDate.get(date)
        const played = entry?.appId ? entry : null
        const hint = played
          ? `${date} · ${played.name} · ${durationLabel(played.minutes ?? 0)}`
          : entry
            ? `${date} · 缺少前一天的记录，当天增量无法计算`
            : `${date} · 没有记录`
        return <div key={date}
          className={`steam-calendar__cell${played ? ' is-played' : ''}${entry ? ' is-clickable' : ''}${selected?.date === date ? ' is-selected' : ''}`}
          title={hint}
          style={played ? ({ '--cover-image': `url("${coverUrl(played.appId!)}")` } as CSSProperties) : undefined}
          role={entry ? 'button' : undefined}
          tabIndex={entry ? 0 : undefined}
          aria-pressed={entry ? selected?.date === date : undefined}
          onClick={entry ? () => pick(entry) : undefined}
          onKeyDown={entry ? event => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pick(entry) }
          } : undefined}>
          {played
            ? <img src={coverUrl(played.appId!)} alt={played.name ?? '当日最常玩'} loading="lazy" decoding="async"/>
            : entry
              ? <img className="steam-calendar__rest" src={`${BASE_URL}images/branding/calendar-rest.png`} alt="这天没有游玩记录" loading="lazy" decoding="async" onError={event => { event.currentTarget.style.display = 'none' }}/>
              : null}
          <span className="steam-calendar__day">{day}</span>
        </div>
      })}
    </div>

    {selected && <div className="steam-calendar__detail">
      <div className="steam-calendar__detail-head">
        <div>
          <strong>{shortDate(selected.date)}</strong>
          <span>{selected.appId ? '当天游玩记录' : '缺少前一天的记录'}</span>
        </div>
        <button type="button" onClick={() => setSelected(null)}>关闭</button>
      </div>
      {selected.appId ? <>
        <div className="steam-calendar__detail-meta">
          <span>当天 {durationLabel(selected.totalMinutes)}</span>
          <span>{selected.achievements === null ? '成就变化未知' : `新增成就 ${selected.achievements}`}</span>
        </div>
        <ul className="steam-calendar__detail-list">
          {selected.games.map(game => <li key={game.appId}>
            <img src={coverUrl(game.appId)} alt="" loading="lazy" decoding="async"/>
            <span>{game.name}</span>
            <em>{durationLabel(game.minutes)}</em>
          </li>)}
        </ul>
      </> : <p className="steam-calendar__detail-note">
        这天没有前一天的记录可以比较，没法把游玩时间落到具体哪一天。日历不会把它当成「0 游玩」
      </p>}
    </div>}
  </section>
}

/** 和上个月比：只在两个月都是 ready 时渲染，缺一边就整块不出现。 */
function MonthCompare({ current, previous }: { current: MonthlyReport; previous: MonthlyReport }) {
  const playedCount = (report: MonthlyReport) =>
    new Set(report.calendar.flatMap(entry => entry.games.map(game => game.appId))).size
  const percent = (now: number | null, before: number | null) =>
    now === null || before === null || before === 0 ? null : Math.round((now - before) / before * 100)
  const signed = (value: number | null, suffix: string) =>
    value === null ? '—' : `${value > 0 ? '+' : ''}${value}${suffix}`

  const playtime = percent(current.totals.playtimeMinutes, previous.totals.playtimeMinutes)
  const gamesDelta = playedCount(current) - playedCount(previous)
  const achievementNow = current.achievements?.unlocked ?? null
  const achievementBefore = previous.achievements?.unlocked ?? null
  const achievementDelta = achievementNow === null || achievementBefore === null ? null : achievementNow - achievementBefore
  const starNow = current.active[0]?.name
  const starBefore = previous.active[0]?.name

  return <section className="steam-monthly-compare">
    <div className="steam-monthly-section-head"><span>VS LAST MONTH</span><h2>和上个月比</h2></div>
    <dl>
      <div><dt>游玩时长</dt><dd>{signed(playtime, '%')}</dd></div>
      <div><dt>游玩游戏数</dt><dd>{signed(gamesDelta, ' 款')}</dd></div>
      <div><dt>新增成就</dt><dd>{signed(achievementDelta, ' 个')}</dd></div>
      <div className="is-notes"><dt>最常玩的</dt><dd>{starNow && starBefore && starNow !== starBefore ? `${starBefore} → ${starNow}` : starBefore ? '还是同一款' : '—'}</dd></div>
    </dl>
  </section>
}

export function SteamMonthly({ onHome, onNavigate }: { onHome: () => void; onNavigate: (path: string) => void }) {
  const latest = currentMonth()
  const [month, setMonth] = useState(latest)
  const [report, setReport] = useState<MonthlyReport | null>(null)
  const [previous, setPrevious] = useState<MonthlyReport | null>(null)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading')

  const load = useCallback(async (target: string, signal?: AbortSignal) => {
    setLoadState('loading')
    try {
      // 同时拉上月：对比块只在两边都有可比数据时才出现，拉不到就当没有
      const [response, previousResponse] = await Promise.all([
        fetch(new URL(`monthly?month=${target}`, API_ROOT), {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal,
        }),
        fetch(new URL(`monthly?month=${shiftMonth(target, -1)}`, API_ROOT), {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal,
        }).catch(() => null),
      ])
      if (!response.ok) throw new Error(`status:${response.status}`)
      const payload = await response.json() as MonthlyReport
      const previousPayload = previousResponse?.ok ? await previousResponse.json() as MonthlyReport : null
      // 快速切月时，上一次的慢响应不能覆盖这一次的结果
      if (signal?.aborted) return
      setReport(payload)
      setPrevious(previousPayload)
      setLoadState('ready')
    } catch {
      if (signal?.aborted) return
      setReport(null)
      setPrevious(null)
      setLoadState('error')
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void load(month, controller.signal)
    return () => controller.abort()
  }, [month, load])

  // 月度主角：这段时间时长增长最多的那款，以及它占总量比例
  const star = report?.status === 'ready' ? report.active[0] : undefined
  const starShare = star && report?.totals.playtimeMinutes
    ? Math.round(star.minutes / report.totals.playtimeMinutes * 100)
    : null
  // 只有覆盖了整月（1 号到月末）才敢说「本月」，否则说「这段期间」
  const daysInMonth = (() => {
    const [year, monthNumber] = month.split('-').map(Number)
    return new Date(Date.UTC(year!, monthNumber!, 0)).getUTCDate()
  })()
  const monthEnd = `${month}-${String(daysInMonth).padStart(2, '0')}`
  const fullMonth = report?.coverage?.start === `${month}-01` && report.coverage?.end === monthEnd
  const periodLabel = fullMonth ? '本月' : '这段时间'
  // 每日柱状图用「当天新增」而不是累计总量，否则两天几乎一样高
  const dailyPeak = report?.calendar.reduce((max, entry) => Math.max(max, entry.totalMinutes), 0) ?? 0

  return <main className="steam-monthly-page">
    <SteamFilmNav active="monthly" onHome={onHome} onNavigate={onNavigate}/>

    <section className="steam-monthly-intro">
      <div className="steam-monthly-kicker"><CalendarDays size={13}/> BAKA AWARD — MONTHLY REEL</div>
      <h1>{monthLabel(month)}</h1>
      <p>{report?.coverage
        ? `${shortDate(report.coverage.start)} – ${shortDate(report.coverage.end)}`
        : '按天记录游玩时长，只统计实际记录到的范围'}</p>
      <div className="steam-monthly-switch">
        <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="上一个月"><ArrowLeft size={15}/></button>
        <span>{monthLabel(month)}</span>
        <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="下一个月" disabled={month >= latest}><ArrowRight size={15}/></button>
      </div>
    </section>

    {loadState === 'error' && <div className="steam-monthly-message" role="status"><AlertCircle size={16}/><p>暂时读不到月报数据</p><button type="button" onClick={() => void load(month)}><RotateCw size={12}/> 重试</button></div>}

    {loadState === 'loading' && <div className="steam-monthly-message" role="status"><p>正在读取这个月的记录…</p></div>}

    {loadState === 'ready' && report && report.status === 'empty' && <div className="steam-monthly-message" role="status">
      <AlertCircle size={16}/><p>这个月还没有记录</p><small>从有了月报功能那天起，每天会自动记下一次</small>
    </div>}

    {loadState === 'ready' && report && report.status === 'insufficient' && <div className="steam-monthly-message" role="status">
      <AlertCircle size={16}/><p>记录还太少，暂时算不出这一个月的变化</p>
      <small>{report.notes.join(' · ')}</small>
    </div>}

    {loadState === 'ready' && report && report.status === 'ready' && <>
      {star && starShare !== null && <section className="steam-monthly-star">
        <img className="steam-monthly-star__cover" src={coverUrl(star.appId)} alt={star.name} loading="eager"/>
        <div className="steam-monthly-star__body">
          <span className="steam-monthly-kicker">GAME OF THE MONTH</span>
          <h2>{star.name}</h2>
          <p>{durationLabel(star.minutes)}<i>·</i>占{periodLabel}游玩时间的 {starShare}%</p>
          <small>{periodLabel}最常陪伴你的游戏</small>
        </div>
      </section>}

      <section className="steam-monthly-stats" aria-label={fullMonth ? '本月概览' : '这段期间概览'}>
        <article>
          <div><Clock3 size={15}/><span>{fullMonth ? '本月游玩' : `${shortDate(report.coverage!.start)} – ${shortDate(report.coverage!.end)} 游玩`}</span></div>
          <strong>{report.totals.playtimeMinutes === null ? '—' : durationLabel(report.totals.playtimeMinutes)}</strong>
          <small>{report.totals.comparedGames} 款游戏的累计时长变化</small>
        </article>
        <article>
          <div><CalendarDays size={15}/><span>活跃天数</span></div>
          <strong>{report.activeDays} 天</strong>
          <small>有记录、而且时长涨了的日期</small>
        </article>
        <article>
          <div><Trophy size={15}/><span>新增成就</span></div>
          <strong>{report.achievements?.unlocked === null || !report.achievements ? '—' : `+${report.achievements.unlocked}`}</strong>
          <small>{report.achievements ? `${report.achievements.comparedGames} 款游戏计入了成就变化（月内新买的从 0 起算）` : '月初月末都能对上成就数据的才算'}</small>
        </article>
        <article>
          <div><span className="steam-monthly-dot"/><span>库变化</span></div>
          <strong>{report.totals.addedGames} / {report.totals.removedGames}</strong>
          <small>月初到月末的新增 / 移出</small>
        </article>
      </section>

      {report.calendar.length > 0 && <MonthCalendar month={month} calendar={report.calendar}/>}

      {report.active.length > 0 && <section className="steam-monthly-rank">
        <div className="steam-monthly-section-head"><span>TOP PLAYED</span><h2>{periodLabel}玩得最多</h2></div>
        <ol>
          {report.active.map((game, index) => <li key={game.appId}>
            <span className="steam-monthly-rank__index">{String(index + 1).padStart(2, '0')}</span>
            <span className="steam-monthly-rank__name">{game.name}</span>
            <span className="steam-monthly-rank__bar"><i style={{ width: `${Math.max(4, Math.round(game.minutes / report.active[0]!.minutes * 100))}%` }}/></span>
            <span className="steam-monthly-rank__value">{durationLabel(game.minutes)}</span>
          </li>)}
        </ol>
      </section>}

      {report.played.length > 0 && <section className="steam-monthly-collection">
        <div className="steam-monthly-section-head"><span>PLAYED</span><h2>{periodLabel}玩过的游戏</h2></div>
        <ul className="steam-monthly-collection__grid">
          {report.played.map(game => <li key={game.appId}>
            <img src={coverUrl(game.appId)} alt="" loading="lazy" decoding="async"/>
            <span>{game.name}</span>
            <em>{durationLabel(game.minutes)}</em>
          </li>)}
        </ul>
      </section>}

      {report.acquired.length > 0 && <section className="steam-monthly-collection">
        <div className="steam-monthly-section-head"><span>NEW IN LIBRARY</span><h2>{periodLabel}入手的游戏</h2></div>
        <ul className="steam-monthly-collection__grid">
          {report.acquired.map(game => <li key={game.appId}>
            <img src={coverUrl(game.appId)} alt="" loading="lazy" decoding="async"/>
            <span>{game.name}</span>
            <em>新入手</em>
          </li>)}
        </ul>
      </section>}

      {report.milestones.length > 0 && <section className="steam-monthly-milestones">
        <div className="steam-monthly-section-head"><span>MILESTONES</span><h2>{periodLabel}值得记下的</h2></div>
        <ul>
          {report.milestones.map(item => <li key={`${item.kind}-${item.appId}`}>
            <img src={coverUrl(item.appId)} alt="" loading="lazy" decoding="async"/>
            <div><strong>{item.name}</strong><span>{item.detail}</span></div>
          </li>)}
        </ul>
      </section>}

      {report.calendar.length > 1 && <section className="steam-monthly-daily">
        <div className="steam-monthly-section-head"><span>DAILY PLAY</span><h2>每天的游玩时间</h2></div>
        <div className="steam-monthly-daily__bars">
          {report.calendar.map(entry => <div key={entry.date} className="steam-monthly-daily__bar"
            title={`${entry.date} · ${entry.totalMinutes > 0 ? durationLabel(entry.totalMinutes) : '没有游玩记录'}`}>
            <i style={{ height: `${dailyPeak ? Math.max(3, Math.round(entry.totalMinutes / dailyPeak * 84)) : 3}px` }}/>
            <span>{shortDate(entry.date)}</span>
          </div>)}
        </div>
      </section>}

      {previous?.status === 'ready' && report.status === 'ready' && <MonthCompare current={report} previous={previous}/>}

      {report.notes.length > 0 && <ul className="steam-monthly-notes">
        {report.notes.map(note => <li key={note}>{note}</li>)}
      </ul>}
    </>}

    <section className="steam-monthly-source">
      <span>DATA / METHOD</span>
      <p>每天自动记录一次累计游玩时长。这里的数字是月初和月末两次记录之间的差值，不用 Steam 的两周滚动数据来推算；月内新入库的游戏从 0 起算，移出的不计入时长排名；记录缺失的日子不会补零</p>
    </section>

    <footer className="first-play-footer"><a href="/" onClick={event => { event.preventDefault(); onHome() }}><ArrowLeft size={13}/>回到 BAKA AWARD 年度档案</a><span>ONE MONTH AT A TIME</span></footer>
  </main>
}
