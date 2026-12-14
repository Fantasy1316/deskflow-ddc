import { computed, ref } from 'vue'
import { enMessages } from './en'

export type Locale = 'zh-CN' | 'en'

const STORAGE_KEY = 'deskflow-ddc.locale'

function isTauriRuntime() {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

export function detectInitialLocale(): Locale {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY)
      if (saved === 'zh-CN' || saved === 'en') return saved
    } catch {
      // Ignore restricted storage environments.
    }
    const navLang =
      typeof navigator !== 'undefined'
        ? navigator.language || navigator.languages?.[0] || ''
        : ''
    if (navLang) {
      return /^zh\b/i.test(navLang) ? 'zh-CN' : 'en'
    }
  }
  return 'zh-CN'
}

export const locale = ref<Locale>(detectInitialLocale())
export const isEnglish = computed(() => locale.value === 'en')

function applyDocumentLang(next: Locale) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next === 'en' ? 'en' : 'zh-Hans'
  }
}

export async function syncBackendLocale(next: Locale = locale.value) {
  applyDocumentLang(next)
  if (!isTauriRuntime()) return
  try {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke('set_locale', { locale: next })
  } catch {
    // Non-fatal in preview or older desktop host.
  }
}

export function setLocale(next: Locale) {
  locale.value = next
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Ignore storage errors.
    }
  }
  void syncBackendLocale(next)
}

export function toggleLocale() {
  setLocale(locale.value === 'en' ? 'zh-CN' : 'en')
}

export function t(zhText: string, params?: Record<string, string | number>): string {
  const template = locale.value === 'en' ? (enMessages[zhText] ?? zhText) : zhText
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in params ? String(params[key]) : `{${key}}`,
  )
}
