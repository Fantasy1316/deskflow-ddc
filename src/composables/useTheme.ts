import { computed, ref } from 'vue'

export type ThemePreference = 'system' | 'light' | 'dark'

const THEME_STORAGE_KEY = 'deskflow-ddc:theme'

function readStoredTheme(): ThemePreference {
  try {
    const raw = globalThis.localStorage?.getItem(THEME_STORAGE_KEY)
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw
  } catch {
    // Ignore storage errors in private / SSR environments.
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

const themePreference = ref<ThemePreference>(readStoredTheme())
const systemDark = ref<boolean>(readSystemDark())
let initialized = false

function applyDocumentTheme() {
  if (typeof document === 'undefined') return
  const resolved =
    themePreference.value === 'system' ? (systemDark.value ? 'dark' : 'light') : themePreference.value
  document.documentElement.dataset.theme = resolved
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
      systemDark.value = event.matches
      applyDocumentTheme()
    })
  } catch {
    // Ignore unsupported matchMedia listeners.
  }
}

export function setThemePreference(next: ThemePreference) {
  themePreference.value = next
  try {
    globalThis.localStorage?.setItem(THEME_STORAGE_KEY, next)
  } catch {
    // Ignore storage errors.
  }
  applyDocumentTheme()
}

export function useTheme() {
  initTheme()
  const resolvedTheme = computed<'light' | 'dark'>(() =>
    themePreference.value === 'system'
      ? systemDark.value
        ? 'dark'
        : 'light'
      : themePreference.value,
  )
  return {
    themePreference,
    resolvedTheme,
    setThemePreference,
  }
}
