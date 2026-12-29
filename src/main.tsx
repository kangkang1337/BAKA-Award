import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles/global.css'
import './styles/award-layouts.css'
import './styles/theme-2025.css'
import './styles/theme-2026.css'
import './styles/ribbon-burst.css'
import './styles/ceremony-curtain.css'
import './styles/home-character.css'
import './styles/mobile-ex-archive-link.css'
import './styles/responsive-ceremony.css'
import './styles/award-compositions-2026.css'
import './styles/theme-2027.css'
import './styles/steam-film-home-link.css'
import './styles/steam-section-nav.css'

interface BoundaryState {
  error: Error | null
}

/** 渲染出错时把错误直接打到页面上，避免只剩一片黑 */
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, BoundaryState> {
  state: BoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('render-failed', error, info.componentStack)
  }

  render() {
    const error = this.state.error
    if (!error) return this.props.children
    return <main style={{
      minHeight: '100svh',
      display: 'grid',
      placeItems: 'center',
      gap: '14px',
      padding: '40px',
      background: '#101310',
      color: '#f1f0e9',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      textAlign: 'center',
    }}>
      <div>
        <div style={{ color: '#d7ff3f', fontSize: '11px', letterSpacing: '.18em' }}>RENDER FAILED</div>
        <h1 style={{ margin: '14px 0', fontSize: '22px', fontWeight: 400 }}>这个页面渲染时出错了</h1>
        <pre style={{
          maxWidth: '80vw',
          margin: 0,
          padding: '14px 18px',
          border: '1px solid rgba(241,240,233,.16)',
          background: '#171b17',
          color: '#ff9c9c',
          fontSize: '12px',
          lineHeight: 1.6,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          textAlign: 'left',
        }}>{error.name}: {error.message}</pre>
        <p style={{ marginTop: '14px', fontSize: '11px', color: '#9a9e95' }}>
          把上面这行发给 AI，就能定位问题
        </p>
      </div>
    </main>
  }
}

const container = document.getElementById('root')
if (!container) throw new Error('missing #root')

ReactDOM.createRoot(container).render(
  <React.StrictMode><ErrorBoundary><App /></ErrorBoundary></React.StrictMode>,
)
