import { useCallback, useEffect, useRef, useState } from 'react'
import type { Config } from '../shared/types'

function cloneConfig(config: Config): Config {
  return {
    ...config,
    ...(config.fallbackIps ? { fallbackIps: [...config.fallbackIps] } : {}),
  }
}

export function useConfigDraft(source: Config) {
  const [draft, setDraft] = useState<Config>(() => cloneConfig(source))
  const baselineRef = useRef<Config>(cloneConfig(source))
  const draftRef = useRef<Config>(draft)
  draftRef.current = draft

  useEffect(() => {
    const incoming = cloneConfig(source)
    const baseline = baselineRef.current
    setDraft((prev) => {
      let changed = false
      const next: Config = cloneConfig(prev)
      for (const key of Object.keys(incoming) as (keyof Config)[]) {
        if (JSON.stringify(prev[key]) === JSON.stringify(baseline[key])) {
          if (JSON.stringify(next[key]) !== JSON.stringify(incoming[key])) {
            ;(next as unknown as Record<string, unknown>)[key] = incoming[key]
            changed = true
          }
        }
      }
      return changed ? next : prev
    })
    baselineRef.current = incoming
  }, [source])

  const patch = useCallback((partial: Partial<Config> | ((prev: Config) => Partial<Config>)) => {
    setDraft((prev) => {
      const updates = typeof partial === 'function' ? partial(prev) : partial
      const next = cloneConfig({ ...prev, ...updates })
      draftRef.current = next
      return next
    })
  }, [])

  const value = useCallback(() => cloneConfig(draftRef.current), [])

  const reset = useCallback(() => {
    const fresh = cloneConfig(source)
    draftRef.current = fresh
    baselineRef.current = fresh
    setDraft(fresh)
  }, [source])

  const dirty = JSON.stringify(cloneConfig(draft)) !== JSON.stringify(cloneConfig(source))

  return { draft, patch, value, reset, dirty }
}
