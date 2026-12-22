import { useSyncExternalStore } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { enMessages } from './en'

export type Locale = 'zh-CN' | 'en'

const STORAGE_KEY = 'deskflow-ddc.locale'
const listeners = new Set<() => void>()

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

let currentLocale: Locale = detectInitialLocale()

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

export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale, getLocale)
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

export function setLocale(next: Locale) {
  if (currentLocale !== next) {
    currentLocale = next
    notifyListeners()
  }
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
  setLocale(currentLocale === 'en' ? 'zh-CN' : 'en')
}

export function t(zhText: string, params?: Record<string, string | number>): string {
  const template = currentLocale === 'en' ? (enMessages[zhText] ?? zhText) : zhText
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in params ? String(params[key]) : `{${key}}`,
  )
}
