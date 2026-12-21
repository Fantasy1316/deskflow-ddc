import { createApp } from 'vue'
import App from './App.vue'
import './style.css'
import './styles/redesign.css'
import type { RendererError } from './shared/types'
import { installTauriBridge } from './transport/tauri'
import { syncBackendLocale, t } from './i18n'
import { initTheme } from './composables/useTheme'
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
async function bootstrap() {
  const panel = new URLSearchParams(window.location.search).get('panel')
  if (panel !== 'file-send') await installTauriBridge()
  void syncBackendLocale()
  const component =
    panel === 'file-send' ? (await import('./components/FileSendPanel.vue')).default : App
  const app = createApp(component)
  app.config.errorHandler = (error) => reportError(error, 'vue')
  app.mount('#app')
}
void bootstrap().catch((error) => {
  const root = document.getElementById('app')
  if (root) {
    root.classList.add('copyable-text')
    root.textContent = t('无法连接应用后端：{error}', { error: String(error) })
  }
})
