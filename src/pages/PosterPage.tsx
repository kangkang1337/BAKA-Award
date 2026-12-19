import { useEffect, useState, type CSSProperties } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Brand } from '../components/Brand'
import type { YearData } from '../types'
import { isPosterReady } from '../poster/ready'
import { renderYearPoster, type PosterSegment } from '../poster/render'
import '../styles/poster.css'

interface SegmentView extends PosterSegment {
  url: string
}

/**
 * 年度海报：从典礼结束页进入，自动排版并给出分段 JPG（每段单独下载）。
 * 渲染器在 src/poster/，和典礼页面互不依赖。
 */
export function PosterPage({ data, onHome }: { data: YearData; onHome: () => void }) {
  const ready = isPosterReady(data)
  const [status, setStatus] = useState<'working' | 'done' | 'error'>(ready ? 'working' : 'error')
  const [segments, setSegments] = useState<SegmentView[]>([])
  const [progress, setProgress] = useState({ label: '准备中', current: 0, total: 0 })
  const [message, setMessage] = useState(ready ? '' : '这一届的奖项和文案还没齐，等确定之后再生成海报')

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    const urls: string[] = []
    renderYearPoster(data, (label, current, total) => {
      if (!cancelled) setProgress({ label, current, total })
    })
      .then(list => {
        if (cancelled) return
        const views = list.map(segment => {
          const url = URL.createObjectURL(segment.blob)
          urls.push(url)
          return { ...segment, url }
        })
        setSegments(views)
        setStatus('done')
      })
      .catch(error => {
        if (cancelled) return
        setStatus('error')
        setMessage(error instanceof Error && error.message === 'poster_not_ready'
          ? '这一届的奖项和文案还没齐'
          : '生成失败了，请稍后重试')
      })
    return () => {
      cancelled = true
      urls.forEach(url => URL.revokeObjectURL(url))
    }
  }, [data, ready])

  const themeStyle = {
    '--bg': data.theme.background,
    '--fg': data.theme.foreground,
    '--accent': data.theme.accent,
    '--accent-soft': data.theme.accentSecondary ?? data.theme.accent,
    '--muted': data.theme.secondary,
    '--grid': data.theme.grid,
    '--type': data.theme.typography,
  } as CSSProperties

  return <main className="poster-page" style={themeStyle}>
    <header className="poster-topbar">
      <Brand onHome={onHome}/>
      <span className="poster-topbar__note">YEAR POSTER</span>
      <button className="poster-back" onClick={onHome}><ArrowLeft size={13}/> ARCHIVE</button>
    </header>

    <section className="poster-hero">
      <div className="poster-kicker"><span/>{data.year} · YEAR POSTER</div>
      <h1>{data.year}<br/><em>年度海报</em></h1>
      <p className="poster-hero__sub">BAKA AWARD · GENERATED POSTER</p>
      {status === 'working' && <p className="poster-status">
        正在生成：{progress.label}{progress.total ? `（${progress.current}/${progress.total}）` : ''}
      </p>}
      {status === 'error' && <p className="poster-status poster-status--error">{message}</p>}
    </section>

    {status === 'done' && segments.length > 0 && <section className="poster-segments">
      <p className="poster-hint">每段 {segments[0].width} px 宽 · JPG · 按序号 01 → {String(segments.length).padStart(2, '0')} 用 Photoshop 拼成一张长图</p>
      {segments.map(segment => <article className="poster-segment" key={segment.id}>
        <div className="poster-segment__head">
          <span>{segment.label}</span>
          <span>{segment.width} × {segment.height} px</span>
        </div>
        <a className="poster-segment__thumb" href={segment.url} target="_blank" rel="noreferrer">
          <img src={segment.url} alt={`${data.year} ${segment.label}`} loading="lazy"/>
        </a>
        <a className="poster-segment__download" href={segment.url} download={segment.filename}>
          下载 JPG · {segment.filename}
        </a>
      </article>)}
    </section>}

    <footer className="poster-footer">
      <p>封面 → 奖项（常设 + 特别奖）→ 年度游戏。全部理由与短评保留，截图不裁切。</p>
      <button onClick={onHome}><ArrowLeft size={13}/> 回到 BAKA AWARD</button>
    </footer>
  </main>
}
