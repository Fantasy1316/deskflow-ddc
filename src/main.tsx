import React from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import type { RendererError } from './shared/types'
import { installTauriBridge } from './transport/tauri'
import { syncBackendLocale, t } from './i18n'
import { initTheme } from './hooks/useTheme'

initTheme()

window.addEventListener('contextmenu', (event) => event.preventDefault(), { capture: true })
window.addEventListener(
  'keydown',
  (event) => {
    if (event.key === 'Tab') document.documentElement.classList.add('keyboard-nav')
  },
  { capture: true },
)
window.addEventListener(
  'pointerdown',
  () => document.documentElement.classList.remove('keyboard-nav'),
  { capture: true },
)

function reportError(error: unknown, source: RendererError['source']) {
  const detail =
    error instanceof Error
      ? { message: error.message.slice(0, 8192), stack: error.stack?.slice(0, 16384) }
      : { message: '发生非 Error 类型的界面异常（未收集原始内容）' }
  void window.screenbridge?.reportError({ source, ...detail }).catch(() => {
    /* Avoid recursive reporting. */
  })
}

window.addEventListener('error', (event) =>
  reportError(event.error ?? new Error(event.message), 'window.error'),
)
window.addEventListener('unhandledrejection', (event) =>
  reportError(event.reason, 'window.unhandledrejection'),
)

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error) {
    reportError(error, 'vue')
  }

  render() {
    if (this.state.error) {
      return (
        <div className="copyable-text p-6 text-[13px] text-foreground">
          {t('界面渲染出现异常：{error}', { error: this.state.error.message })}
        </div>
      )
    }
    return this.props.children
  }
}

async function bootstrap() {
  const panel = new URLSearchParams(window.location.search).get('panel')
  if (panel !== 'file-send') await installTauriBridge()
  void syncBackendLocale()
  const rootEl = document.getElementById('app')
  if (!rootEl) return

  if (panel === 'file-send') {
    const { FileSendPanel } = await import('./components/FileSendPanel')
    createRoot(rootEl).render(
      <React.StrictMode>
        <AppErrorBoundary>
          <FileSendPanel />
        </AppErrorBoundary>
      </React.StrictMode>,
    )
  } else {
    const { App } = await import('./App')
    createRoot(rootEl).render(
      <React.StrictMode>
        <AppErrorBoundary>
          <App />
        </AppErrorBoundary>
      </React.StrictMode>,
    )
  }
}

void bootstrap().catch((error) => {
  const root = document.getElementById('app')
  if (root) {
    root.classList.add('copyable-text')
    root.textContent = t('无法连接应用后端：{error}', { error: String(error) })
  }
})
