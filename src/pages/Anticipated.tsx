import { useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { Brand } from '../components/Brand'
import {
  ANTICIPATED_FALLBACK,
  ANTICIPATED_STATUSES,
  ANTICIPATED_STATUS_LABEL,
  type AnticipatedGame,
  type AnticipatedStatus,
  type AnticipatedYear,
} from '../data/anticipated'
import { anticipatedErrorMessage, loadAnticipated, loginAdmin, saveAnticipated } from '../lib/anticipated-api'
import '../styles/anticipated.css'

function cloneYears(years: AnticipatedYear[]): AnticipatedYear[] {
  return years.map(year => ({ year: year.year, games: year.games.map(game => ({ ...game })) }))
}

function newGameId() {
  return `g-${crypto.randomUUID()}`
}

/** MOST ANTICIPATED / 明年期待：按年份保存的期待清单。登录后可以在页面上直接改状态和内容。 */
export function Anticipated({ onHome }: { onHome: () => void }) {
  const [years, setYears] = useState<AnticipatedYear[]>(ANTICIPATED_FALLBACK)
  const [loaded, setLoaded] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<AnticipatedYear[] | null>(null)
  const [csrfToken, setCsrfToken] = useState('')
  const [loginOpen, setLoginOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let alive = true
    loadAnticipated()
      .then(list => { if (alive) setYears(list) })
      .catch(() => { if (alive) setLoadFailed(true) })
      .finally(() => { if (alive) setLoaded(true) })
    return () => { alive = false }
  }, [])

  const data = editing && draft ? draft : years
  const sortedYears = [...data].sort((left, right) => right.year - left.year)

  const beginEdit = () => {
    setMessage('')
    if (csrfToken) {
      setDraft(cloneYears(years))
      setEditing(true)
    } else {
      setLoginOpen(true)
    }
  }

  const cancelEdit = () => {
    setDraft(null)
    setEditing(false)
    setLoginOpen(false)
    setMessage('')
  }

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!password) return
    setBusy(true)
    setMessage('')
    try {
      const token = await loginAdmin(password)
      setCsrfToken(token)
      setPassword('')
      setLoginOpen(false)
      setDraft(cloneYears(years))
      setEditing(true)
    } catch (error) {
      setMessage(anticipatedErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const updateDraft = (fn: (list: AnticipatedYear[]) => AnticipatedYear[]) => {
    setDraft(previous => fn(previous ?? years))
  }
  const patchGame = (year: number, id: string, patch: Partial<AnticipatedGame>) => {
    updateDraft(list => list.map(entry => entry.year !== year ? entry : {
      ...entry,
      games: entry.games.map(game => game.id === id ? { ...game, ...patch } : game),
    }))
  }
  const addGame = (year: number) => {
    updateDraft(list => list.map(entry => entry.year !== year ? entry : {
      ...entry,
      games: [...entry.games, { id: newGameId(), name: '', image: null, note: '', category: '', status: 'planned' }],
    }))
  }
  const removeGame = (year: number, id: string) => {
    updateDraft(list => list.map(entry => entry.year !== year ? entry : {
      ...entry,
      games: entry.games.filter(game => game.id !== id),
    }))
  }
  const addYear = () => {
    updateDraft(list => {
      const latest = list.reduce((max, entry) => Math.max(max, entry.year), new Date().getFullYear())
      return [{ year: latest + 1, games: [] }, ...list]
    })
  }

  const handleSave = async () => {
    if (!draft) return
    const cleaned = draft.map(year => ({
      year: year.year,
      games: year.games
        .filter(game => game.name.trim())
        .map(game => ({ ...game, name: game.name.trim() })),
    }))
    setBusy(true)
    setMessage('')
    try {
      const saved = await saveAnticipated(cleaned, csrfToken)
      setYears(saved)
      setDraft(null)
      setEditing(false)
      setMessage('已保存')
    } catch (error) {
      setMessage(anticipatedErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return <main className="anticipated-page">
    <header className="anticipated-topbar">
      <Brand onHome={onHome}/>
      <span className="anticipated-topbar__note">LOOKING AHEAD</span>
      <button className="anticipated-back" onClick={onHome}><ArrowLeft size={13}/> ARCHIVE</button>
    </header>

    <section className="anticipated-hero">
      <div className="anticipated-kicker"><span/>BAKA AWARD · MOST ANTICIPATED</div>
      <h1>MOST ANTICIPATED<br/><em>明年期待</em></h1>
      <p className="anticipated-hero__sub">GAMES I CAN'T WAIT TO PLAY</p>
      <p className="anticipated-hero__note">The next adventure is waiting.</p>
      <div className="anticipated-tools">
        {editing
          ? <>
              <button className="anticipated-btn anticipated-btn--primary" onClick={handleSave} disabled={busy}>{busy ? '保存中…' : '保存'}</button>
              <button className="anticipated-btn" onClick={cancelEdit} disabled={busy}>取消</button>
            </>
          : <button className="anticipated-btn" onClick={beginEdit}>编辑名单</button>}
        {message && <span className="anticipated-message">{message}</span>}
      </div>
      {loadFailed && <p className="anticipated-loadnote">暂时连不上清单服务，显示的是内置数据</p>}
    </section>

    {loginOpen && <form className="anticipated-login" onSubmit={handleLogin}>
      <label htmlFor="anticipated-password">管理密码</label>
      <input id="anticipated-password" type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" autoFocus/>
      <button className="anticipated-btn anticipated-btn--primary" type="submit" disabled={busy || !password}>{busy ? '登录中…' : '进入编辑'}</button>
      <button className="anticipated-btn" type="button" onClick={() => setLoginOpen(false)} disabled={busy}>取消</button>
    </form>}

    {!loaded && <section className="anticipated-empty">正在读取期待清单…</section>}

    <div className="anticipated-years">
      {sortedYears.map(year => <section className="anticipated-year" key={year.year}>
        <div className="anticipated-year__head">
          <span className="anticipated-year__num">{year.year}</span>
          <span className="anticipated-year__label">LOOKING AHEAD</span>
          {editing && <button className="anticipated-btn anticipated-btn--small" onClick={() => addGame(year.year)}><Plus size={12}/> 添加游戏</button>}
        </div>
        {year.games.length === 0 && <p className="anticipated-year__empty">这一年还没有条目</p>}
        <div className="anticipated-grid">
          {year.games.map((game, index) => editing
            ? <article className="anticipated-card anticipated-card--edit" key={game.id}>
                <div className="anticipated-edit-row">
                  <span className="anticipated-card__num">{String(index + 1).padStart(2, '0')}</span>
                  <button className="anticipated-remove" onClick={() => removeGame(year.year, game.id)} aria-label="删除条目"><Trash2 size={13}/></button>
                </div>
                <input value={game.name} onChange={event => patchGame(year.year, game.id, { name: event.target.value })} placeholder="游戏名"/>
                <input value={game.category ?? ''} onChange={event => patchGame(year.year, game.id, { category: event.target.value })} placeholder="分类（可选）"/>
                <textarea value={game.note} onChange={event => patchGame(year.year, game.id, { note: event.target.value })} placeholder="一句期待理由（可选）" rows={2}/>
                <select value={game.status} onChange={event => patchGame(year.year, game.id, { status: event.target.value as AnticipatedStatus })}>
                  {ANTICIPATED_STATUSES.map(status => <option key={status} value={status}>{ANTICIPATED_STATUS_LABEL[status]}</option>)}
                </select>
              </article>
            : <article className="anticipated-card" key={game.id}>
                {game.image && <div className="anticipated-card__art"><img src={game.image} alt="" loading="lazy" decoding="async"/></div>}
                <div className="anticipated-card__body">
                  <div className="anticipated-card__head">
                    <span className="anticipated-card__num">{String(index + 1).padStart(2, '0')}</span>
                    <span className={`anticipated-status anticipated-status--${game.status}`}>{ANTICIPATED_STATUS_LABEL[game.status]}</span>
                  </div>
                  <h3>{game.name}</h3>
                  {game.category && <span className="anticipated-card__category">{game.category}</span>}
                  {game.note && <p className="anticipated-card__note">{game.note}</p>}
                </div>
              </article>)}
        </div>
      </section>)}
    </div>

    {editing && <div className="anticipated-add-year">
      <button className="anticipated-btn" onClick={addYear}><Plus size={12}/> 添加下一年</button>
    </div>}

    <footer className="anticipated-footer">
      <p>暂未实现 = 这一年还没买下来。不排名，也不是必须完成的清单。</p>
      <button onClick={onHome}><ArrowLeft size={13}/> 回到 BAKA AWARD</button>
    </footer>
  </main>
}
