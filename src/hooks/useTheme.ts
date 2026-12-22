import { useSyncExternalStore } from 'react'

export type ThemePreference = 'system' | 'light' | 'dark'

const THEME_STORAGE_KEY = 'deskflow-ddc:theme'
const listeners = new Set<() => void>()

function readStoredTheme(): ThemePreference {
  try {
    const raw = globalThis.localStorage?.getItem(THEME_STORAGE_KEY)
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw
  } catch {
    // Ignore storage errors.
  }
  return 'system'
}

function readSystemDark(): boolean {
  try {
    return !!globalThis.window?.matchMedia?.('(prefers-color-scheme: dark)').matches
  } catch {
    return false
  }
}

let themePreference: ThemePreference = readStoredTheme()
let systemDark: boolean = readSystemDark()
let initialized = false

function notify() {
  for (const listener of listeners) listener()
}

function getResolved(): 'light' | 'dark' {
  return themePreference === 'system' ? (systemDark ? 'dark' : 'light') : themePreference
}

function applyDocumentTheme() {
  if (typeof document === 'undefined') return
  const resolved = getResolved()
  document.documentElement.dataset.theme = resolved
  document.documentElement.classList.toggle('dark', resolved === 'dark')
}

export function initTheme() {
  if (initialized) {
    applyDocumentTheme()
    return
  }
  initialized = true
  applyDocumentTheme()
  try {
    const media = globalThis.window?.matchMedia?.('(prefers-color-scheme: dark)')
    media?.addEventListener?.('change', (event) => {
      systemDark = event.matches
      applyDocumentTheme()
      notify()
    })
  } catch {
    // Ignore unsupported matchMedia listeners.
  }
}

export function setThemePreference(next: ThemePreference) {
  themePreference = next
  try {
    globalThis.localStorage?.setItem(THEME_STORAGE_KEY, next)
  } catch {
    // Ignore storage errors.
  }
  applyDocumentTheme()
  notify()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useTheme() {
  initTheme()
  const preference = useSyncExternalStore(
    subscribe,
    () => themePreference,
    () => themePreference,
  )
  const resolved = useSyncExternalStore(subscribe, getResolved, getResolved)
  return {
    themePreference: preference,
    resolvedTheme: resolved,
    setThemePreference,
  }
}
