import { useSyncExternalStore } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { enMessages } from './en'

export type Locale = 'zh-CN' | 'en'
export type LocalePreference = 'system' | Locale

const STORAGE_KEY = 'deskflow-ddc.locale'
const listeners = new Set<() => void>()

function isTauriRuntime() {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

export function detectSystemLocale(): Locale {
  if (typeof window !== 'undefined' && typeof navigator !== 'undefined') {
    const navLang = navigator.language || navigator.languages?.[0] || ''
    if (navLang) {
      return /^zh\b/i.test(navLang) ? 'zh-CN' : 'en'
    }
  }
  return 'zh-CN'
}

function readStoredPreference(): LocalePreference {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY)
      if (saved === 'zh-CN' || saved === 'en' || saved === 'system') return saved
    } catch {
      // Ignore restricted storage environments.
    }
  }
  return 'system'
}

export function detectInitialLocale(): Locale {
  const pref = readStoredPreference()
  return pref === 'system' ? detectSystemLocale() : pref
}

let currentPreference: LocalePreference = readStoredPreference()
let currentLocale: Locale =
  currentPreference === 'system' ? detectSystemLocale() : currentPreference

function notifyListeners() {
  for (const listener of listeners) listener()
}

export function subscribeLocale(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getLocale(): Locale {
  return currentLocale
}

export function getLocalePreference(): LocalePreference {
  return currentPreference
}

export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale, getLocale)
}

export function useLocalePreference(): LocalePreference {
  return useSyncExternalStore(subscribeLocale, getLocalePreference, getLocalePreference)
}

export const locale = {
  get value(): Locale {
    return currentLocale
  },
  set value(next: Locale) {
    setLocale(next)
  },
}

export const isEnglish = {
  get value(): boolean {
    return currentLocale === 'en'
  },
}

function applyDocumentLang(next: Locale) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next === 'en' ? 'en' : 'zh-Hans'
  }
}

export async function syncBackendLocale(next: Locale = currentLocale) {
  applyDocumentLang(next)
  if (!isTauriRuntime()) return
  try {
    await invoke('set_locale', { locale: next })
  } catch {
    // Non-fatal in preview or older desktop host.
  }
}

export function setLocalePreference(nextPref: LocalePreference) {
  const resolved = nextPref === 'system' ? detectSystemLocale() : nextPref
  const changed = currentPreference !== nextPref || currentLocale !== resolved
  currentPreference = nextPref
  currentLocale = resolved
  if (changed) notifyListeners()
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, nextPref)
    } catch {
      // Ignore storage errors.
    }
  }
  void syncBackendLocale(resolved)
}

export function setLocale(next: Locale) {
  setLocalePreference(next)
}

export function toggleLocale() {
  setLocale(currentLocale === 'en' ? 'zh-CN' : 'en')
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('languagechange', () => {
    if (currentPreference !== 'system') return
    const resolved = detectSystemLocale()
    if (currentLocale !== resolved) {
      currentLocale = resolved
      notifyListeners()
      void syncBackendLocale(resolved)
    }
  })
}

export function t(zhText: string, params?: Record<string, string | number>): string {
  const template = currentLocale === 'en' ? (enMessages[zhText] ?? zhText) : zhText
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in params ? String(params[key]) : `{${key}}`,
  )
}
