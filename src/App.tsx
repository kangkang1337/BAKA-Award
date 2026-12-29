import { Suspense, lazy, useEffect, useState } from 'react'
import { Home } from './pages/Home'
import { Ceremony } from './pages/Ceremony'
import { CeremonyLineup } from './pages/CeremonyLineup'
import { Yearbook } from './pages/Yearbook'
import { PersonalLikes } from './pages/PersonalLikes'
import { Charter } from './pages/Charter'
import { Anticipated } from './pages/Anticipated'
import { PosterPage } from './pages/PosterPage'
import { year2025 } from './data/2025'
import { year2026 } from './data/2026'
import { year2027 } from './data/2027'
import { appHref, appPathFromLocation } from './data/app-path'

const MobileEx2026 = lazy(() => import('./pages/MobileEx2026').then(module => ({ default: module.MobileEx2026 })))
const SteamFilmArchive = lazy(() => import('./pages/SteamFilmArchive').then(module => ({ default: module.SteamFilmArchive })))
const SteamLibrary = lazy(() => import('./pages/SteamLibrary').then(module => ({ default: module.SteamLibrary })))
const SteamMonthly = lazy(() => import('./pages/SteamMonthly').then(module => ({ default: module.SteamMonthly })))
const SteamHall = lazy(() => import('./pages/SteamHall').then(module => ({ default: module.SteamHall })))
const SteamPanorama = lazy(() => import('./pages/SteamPanorama').then(module => ({ default: module.SteamPanorama })))
const SteamBadges = lazy(() => import('./pages/SteamBadges').then(module => ({ default: module.SteamBadges })))

export default function App() {
  const baseUrl = import.meta.env.BASE_URL
  const readRoute = () => ({
    path: appPathFromLocation(window.location.pathname, baseUrl),
    hash: window.location.hash.replace(/^#/, ''),
  })
  const [route, setRoute] = useState(readRoute)
  // 每次渲染直接写 window.onpopstate 会覆盖别的监听、也不会清理；改到 effect 里注册
  useEffect(() => {
    const onPopState = () => setRoute(readRoute())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseUrl])
  const path = route.path
  // 允许带 hash 跳转（/2026#narrative）：hash 保留在地址里，也进 state，同路径换 hash 时能重新挂载典礼
  const go = (next: string) => {
    const [pathname, hash] = next.split('#')
    const url = appHref(pathname, baseUrl) + (hash ? `#${hash}` : '')
    window.history.pushState({}, '', url)
    setRoute({ path: pathname, hash: hash ?? '' })
    window.scrollTo(0, 0)
  }
  if (path === '/2026/ex/mobile' || path === '/2026/ex/mobile/') return <Suspense fallback={<main style={{ minHeight: '100svh', display: 'grid', placeItems: 'center', color: '#626c6d', background: '#f5f2e9' }}>打开手机里的小日子…</main>}><MobileEx2026 onHome={() => go('/')}/></Suspense>
  if (path === '/steam-film/monthly' || path === '/steam-film/monthly/') return <Suspense fallback={<main style={{ minHeight: '100svh', display: 'grid', placeItems: 'center', color: '#d9d1c3', background: '#101217' }}>正在整理这个月的记录…</main>}><SteamMonthly onHome={() => go('/')} onNavigate={go}/></Suspense>
  if (path === '/steam-film/me' || path === '/steam-film/me/') return <Suspense fallback={<main style={{ minHeight: '100svh', display: 'grid', placeItems: 'center', color: '#d9d1c3', background: '#101217' }}>正在读取 Steam 收藏…</main>}><SteamLibrary onHome={() => go('/')} onNavigate={go}/></Suspense>
  if (path === '/steam-film' || path === '/steam-film/') return <Suspense fallback={<main style={{ minHeight: '100svh', display: 'grid', placeItems: 'center', color: '#d9d1c3', background: '#101217' }}>正在展开首次游玩时间轴…</main>}><SteamFilmArchive onHome={() => go('/')} onNavigate={go}/></Suspense>
  if (path === '/panorama' || path === '/panorama/') return <Suspense fallback={<main style={{ minHeight: '100svh', display: 'grid', placeItems: 'center', color: '#d9d1c3', background: '#101310' }}>正在铺开时长全景…</main>}><SteamPanorama onHome={() => go('/')} onNavigate={go}/></Suspense>
  if (path === '/badges' || path === '/badges/') return <Suspense fallback={<main style={{ minHeight: '100svh', display: 'grid', placeItems: 'center', color: '#d9d1c3', background: '#101310' }}>正在打开徽章陈列…</main>}><SteamBadges onHome={() => go('/')}/></Suspense>
  if (path === '/hall' || path === '/hall/') return <Suspense fallback={<main style={{ minHeight: '100svh', display: 'grid', placeItems: 'center', color: '#d9d1c3', background: '#101310' }}>正在打开全成就长廊…</main>}><SteamHall onHome={() => go('/')} onNavigate={go}/></Suspense>
  if (path === '/yearbook' || path === '/yearbook/') return <Yearbook years={[year2025, year2026]} onHome={() => go('/')} onNavigate={go}/>
  if (path === '/likes' || path === '/likes/') return <PersonalLikes onHome={() => go('/')}/>
  if (path === '/charter' || path === '/charter/') return <Charter onHome={() => go('/')}/>
  if (path === '/anticipated' || path === '/anticipated/') return <Anticipated onHome={() => go('/')}/>
  if (path === '/2025/poster' || path === '/2025/poster/') return <PosterPage data={year2025} onHome={() => go('/')}/>
  if (path === '/2026/poster' || path === '/2026/poster/') return <PosterPage data={year2026} onHome={() => go('/')}/>
  if (path === '/2027/poster' || path === '/2027/poster/') return <PosterPage data={year2027} onHome={() => go('/')}/>
  if (path === '/2025/lineup' || path === '/2025/lineup/') return <CeremonyLineup data={year2025} onHome={() => go('/')} onNavigate={go}/>
  if (path === '/2026/lineup' || path === '/2026/lineup/') return <CeremonyLineup data={year2026} onHome={() => go('/')} onNavigate={go}/>
  if (path === '/2027/lineup' || path === '/2027/lineup/') return <CeremonyLineup data={year2027} onHome={() => go('/')} onNavigate={go}/>
  if (path === '/2025' || path === '/2025/') return <Ceremony key={`2025#${route.hash}`} data={year2025} onHome={() => go('/')} openLineup={() => go('/2025/lineup')} openYearbook={() => go('/yearbook')} openPoster={() => go('/2025/poster')}/>
  if (path === '/2026' || path === '/2026/') return <Ceremony key={`2026#${route.hash}`} data={year2026} onHome={() => go('/')} openLineup={() => go('/2026/lineup')} openYearbook={() => go('/yearbook')} openPoster={() => go('/2026/poster')}/>
  if (path === '/2027' || path === '/2027/') return <Ceremony key={`2027#${route.hash}`} data={year2027} onHome={() => go('/')} openLineup={() => go('/2027/lineup')} openYearbook={() => go('/yearbook')} openPoster={() => go('/2027/poster')}/>
  return <Home openCeremony={year => go(`/${year}`)} openMobileEx={() => go('/2026/ex/mobile')} openSteamFilm={() => go('/steam-film')} openHall={() => go('/hall')} openPanorama={() => go('/panorama')} openBadges={() => go('/badges')} openYearbook={() => go('/yearbook')} openLikes={() => go('/likes')} openCharter={() => go('/charter')} openAnticipated={() => go('/anticipated')} openProfile={() => go('/steam-film/me')} openMonthly={() => go('/steam-film/monthly')}/>
}

