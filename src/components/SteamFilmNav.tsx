import { appHref } from '../data/app-path'

type ActiveSection = 'timeline' | 'library' | 'monthly' | 'panorama'

const FOLIO: Record<ActiveSection, string> = { timeline: '01', library: '02', monthly: '03', panorama: '04' }

export function SteamFilmNav({ active, onHome, onNavigate }: {
  active: ActiveSection
  onHome: () => void
  onNavigate: (path: string) => void
}) {
  const baseUrl = import.meta.env.BASE_URL
  // 顶部不再放跨页 tab：PROFILE / 月报 / 年报的入口在首页 hero 下面；
  // onNavigate 保留给调用方签名（本组件暂时用不到）。
  void onNavigate
  return <header className="steam-section-header">
    <a className="steam-section-brand" href={appHref('/', baseUrl)} onClick={event => { event.preventDefault(); onHome() }} aria-label="返回 BAKA AWARD 首页">
      <span>B.</span><b>BAKA AWARD</b><i>/</i><small>STEAM FILM ARCHIVE</small>
    </a>
    <span className="steam-section-folio">PERSONAL GAME ARCHIVE / {FOLIO[active]}</span>
  </header>
}
