import { useCallback } from 'react'
import type { Config, InputProtocol, Snapshot } from '../shared/types'
import { effectiveProtocol, inputPresets, savedDdcProfile } from '../shared/ddc'

export function useDdcSetup(
  state: Snapshot,
  draft: Config,
  patch: (partial: Partial<Config>) => void,
) {
  const protocol = effectiveProtocol(draft)
  const selected = state.monitors.find((m) => m.id === draft.displayId)
  const saved = savedDdcProfile(state, selected)

  const protocolChanged = useCallback(
    (previous: InputProtocol, next: InputProtocol) => {
      if (next === previous) return
      const translate = (value: number | null) => {
        const port = inputPresets(previous).find((p) => p.value === value)?.port
        return inputPresets(next).find((p) => p.port === port)?.value ?? null
      }
      patch({
        localInput: translate(draft.localInput),
        peerInput: translate(draft.peerInput),
      })
    },
    [draft.localInput, draft.peerInput, patch],
  )

  const restoreSaved = useCallback(
    (profileOverride = saved) => {
      const profile = profileOverride
      if (!profile) return false
      patch({
        ddcProtocol: 'auto',
        ddcAutoProtocol: profile.protocol,
        localInput: profile.localInput,
        peerInput: profile.peerInput,
      })
      return true
    },
    [saved, patch],
  )

  const selectDisplay = useCallback(
    (nextDisplayId: string) => {
      if (nextDisplayId === state.config.displayId) {
        const c = state.config
        patch({
          displayId: nextDisplayId,
          ddcProtocol: c.ddcProtocol,
          ddcAutoProtocol: c.ddcAutoProtocol,
          localInput: c.localInput,
          peerInput: c.peerInput,
        })
        return
      }
      const nextMonitor = state.monitors.find((m) => m.id === nextDisplayId)
      const nextSaved = savedDdcProfile(state, nextMonitor)
      if (nextSaved) {
        patch({
          displayId: nextDisplayId,
          ddcProtocol: 'auto',
          ddcAutoProtocol: nextSaved.protocol,
          localInput: nextSaved.localInput,
          peerInput: nextSaved.peerInput,
        })
      } else {
        patch({
          displayId: nextDisplayId,
          ddcProtocol: 'auto',
          ddcAutoProtocol: 'standard',
          localInput: null,
          peerInput: null,
        })
      }
    },
    [state, patch],
  )

  const applyRecommendation = useCallback(
    (_protocol: InputProtocol) => {
      const detection = state.ddcDetection
      if (detection?.displayId === draft.displayId && detection.savedProfile) {
        restoreSaved(detection.savedProfile)
      }
    },
    [state.ddcDetection, draft.displayId, restoreSaved],
  )

  return { protocol, saved, restoreSaved, applyRecommendation, protocolChanged, selectDisplay }
}
