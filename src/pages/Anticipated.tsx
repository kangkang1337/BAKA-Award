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
import { anticipatedErrorMessage, isAdminSessionError, loadAnticipated, loginAdmin, saveAnticipated } from '../lib/anticipated-api'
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
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<AnticipatedYear[] | null>(null)
  const [csrfToken, setCsrfToken] = useState('')
  const [loginOpen, setLoginOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const reload = async () => {
    setLoading(true)
    try {
      const list = await loadAnticipated()
      setYears(list)
      setLoadFailed(false)
    } catch {
      setLoadFailed(true)
    } finally {
      setLoaded(true)
      setLoading(false)
    }
  }

  useEffect(() => { void reload() }, [])

  // 首次读取成功之前不进入编辑：内置备用数据不是服务器的完整数据，不能整份覆盖
  const canEdit = loaded && !loadFailed && !loading
  const data = editing && draft ? draft : years
  const sortedYears = [...data].sort((left, right) => right.year - left.year)

  const beginEdit = () => {
    if (!canEdit) return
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
    setCsrfToken('')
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
      // 会话过期时保留的草稿优先；没有草稿才从服务器数据复制一份
      setDraft(previous => previous ?? cloneYears(years))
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
    if (!draft || !csrfToken || !canEdit) return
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
      if (isAdminSessionError(error)) {
        // 会话过期 / CSRF 失效：清掉 token，退出编辑但保留草稿，让用户重新登录
        setCsrfToken('')
        setEditing(false)
        setLoginOpen(true)
        setMessage('会话已过期，请重新登录（草稿已保留）')
      } else {
        setMessage(anticipatedErrorMessage(error))
      }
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
              <button className="anticipated-btn anticipated-btn--primary" onClick={handleSave} disabled={busy || !canEdit}>{busy ? '保存中…' : '保存'}</button>
              <button className="anticipated-btn" onClick={cancelEdit} disabled={busy}>取消</button>
            </>
          : <button className="anticipated-btn" onClick={beginEdit} disabled={!canEdit}>编辑名单</button>}
        <button className="anticipated-btn" onClick={reload} disabled={loading || busy || editing}>{loading ? '读取中…' : '重新读取'}</button>
        {message && <span className="anticipated-message">{message}</span>}
      </div>
      {loadFailed && <p className="anticipated-loadnote">暂时连不上清单服务，显示的是内置数据。读取成功之前不能编辑。</p>}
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
      <p>暂未实现 = 这一年原本期待游玩，最终却没能玩到。不排名，也不是必须完成的清单。</p>
      <button onClick={onHome}><ArrowLeft size={13}/> 回到 BAKA AWARD</button>
    </footer>
  </main>
}
