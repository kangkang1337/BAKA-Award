import { appHref } from '../data/app-path'
import type { MouseEvent } from 'react'

type ActiveSection = 'timeline' | 'library' | 'monthly' | 'panorama'

const FOLIO: Record<ActiveSection, string> = { timeline: '01', library: '02', monthly: '03', panorama: '04' }

export function SteamFilmNav({ active, onHome, onNavigate }: {
  active: ActiveSection
  onHome: () => void
  onNavigate: (path: string) => void
}) {
  const baseUrl = import.meta.env.BASE_URL
  const navigate = (event: MouseEvent<HTMLAnchorElement>, path: string) => {
    event.preventDefault()
    onNavigate(path)
  }
  return <header className="steam-section-header">
    <a className="steam-section-brand" href={appHref('/', baseUrl)} onClick={event => { event.preventDefault(); onHome() }} aria-label="返回 BAKA AWARD 首页">
      <span>B.</span><b>BAKA AWARD</b><i>/</i><small>STEAM FILM ARCHIVE</small>
    </a>
    <nav className="steam-section-tabs" aria-label="Steam 个人档案">
      <a href={appHref('/steam-film', baseUrl)} aria-current={active === 'timeline' ? 'page' : undefined} onClick={event => navigate(event, '/steam-film')}>时间轴</a>
      <a href={appHref('/steam-film/me', baseUrl)} aria-current={active === 'library' ? 'page' : undefined} onClick={event => navigate(event, '/steam-film/me')}>我的</a>
      <a href={appHref('/steam-film/monthly', baseUrl)} aria-current={active === 'monthly' ? 'page' : undefined} onClick={event => navigate(event, '/steam-film/monthly')}>月报</a>
      <a href={appHref('/panorama', baseUrl)} aria-current={active === 'panorama' ? 'page' : undefined} onClick={event => navigate(event, '/panorama')}>全景</a>
    </nav>
    <span className="steam-section-folio">PERSONAL GAME ARCHIVE / {FOLIO[active]}</span>
  </header>
}
