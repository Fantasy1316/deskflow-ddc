import { outputUnavailableReason } from './output-selection'
import type {
  Action,
  Config,
  DdcDetection,
  DisplayMethod,
  OperationMode,
  OutputDisplay,
  Snapshot,
} from './types'
import type { ActionRunner } from './workspace'

export const PEER_DDC_DISMISSED_KEY = 'deskflow-ddc:peer-ddc-upgrade-dismissed'

const PEER_DDC_FAILURE_MARKERS = [
  '非活动输入口代理切屏失败',
  '不支持从非活动口接收 DDC',
  '仍停留在原画面',
  'Peer DDC proxy switch from inactive input failed',
  'remained on the previous input',
] as const

export function canUseAutoSwitch(platform: string, mode: OperationMode): boolean {
  return mode === 'sharing' && (platform === 'darwin' || platform === 'win32')
}

export function shouldSuggestDdcFallback(params: {
  mode: OperationMode
  displayMethod: DisplayMethod
  displayId: string
  detection?: DdcDetection | null
}): boolean {
  const { mode, displayMethod, displayId, detection } = params
  if (mode !== 'sharing' || displayMethod !== 'ddc') return false
  if (!displayId || !detection || detection.displayId !== displayId) return false
  if (!detection.readings.length) return false
  const allUnreadable = detection.readings.every((reading) => reading.currentInput === null)
  if (!allUnreadable) return false
  const hasUsableDeclaredInputs =
    !!detection.capabilities?.declaresInputSelect &&
    detection.capabilities.supportedInputs.length > 0
  return !hasUsableDeclaredInputs
}

export function findSingleAvailableOutput(state: Snapshot): OutputDisplay | null {
  const outputs = state.outputDisplays ?? []
  const available = outputs.filter(
    (screen) => !screen.internal && !outputUnavailableReason(state, screen),
  )
  return available.length === 1 ? available[0] : null
}

function defaultStorage(): Storage | null {
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null
  } catch {
    return null
  }
}

export function getDismissedPeerDdcPeers(storage?: Pick<Storage, 'getItem'> | null): string[] {
  const target = storage === undefined ? defaultStorage() : storage
  if (!target) return []
  try {
    const raw = target.getItem(PEER_DDC_DISMISSED_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0)
  } catch {
    return []
  }
}

export function isPeerDdcUpgradeDismissed(
  peerId: string,
  storage?: Pick<Storage, 'getItem'> | null,
): boolean {
  return !!peerId && getDismissedPeerDdcPeers(storage).includes(peerId)
}

export function dismissPeerDdcUpgrade(
  peerId: string,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
): string[] {
  const current = getDismissedPeerDdcPeers(storage)
  if (!peerId) return current
  if (current.includes(peerId)) return current
  const next = [...current, peerId]
  const target = storage === undefined ? defaultStorage() : storage
  try {
    target?.setItem(PEER_DDC_DISMISSED_KEY, JSON.stringify(next))
  } catch {
    // Ignore quota or privacy-mode storage errors.
  }
  return next
}

export function shouldRecommendPeerDdcUpgrade(
  state: Snapshot,
  dismissedPeerIds: readonly string[],
): boolean {
  if (!state.running || !state.connected || state.config.mode !== 'sharing') return false
  if (state.config.displayMethod !== 'signal') return false
  if (state.peerDisplayMethod !== 'ddc' || !state.peer?.inputConfigured) return false
  if (state.switching) return false
  const peerId = state.peer?.id
  if (!peerId || dismissedPeerIds.includes(peerId)) return false
  return true
}

function matchesInactiveOrBounceFailure(message: string | null | undefined): boolean {
  if (!message) return false
  return PEER_DDC_FAILURE_MARKERS.some((marker) => message.includes(marker))
}

export function hasPeerDdcInactiveFailure(
  state: Snapshot,
  failureMessage?: string | null,
): boolean {
  if (state.config.mode !== 'sharing' || state.config.displayMethod !== 'peer-ddc') return false
  if (!canUseAutoSwitch(state.platform, state.config.mode)) return false
  if (matchesInactiveOrBounceFailure(failureMessage) || matchesInactiveOrBounceFailure(state.lastError))
    return true
  // Inspect logs from the current connected session only (logs are newest-first).
  for (const entry of state.logs) {
    if (entry.level === 'success' && entry.message.startsWith('已与 ')) break
    if (entry.level === 'error' && matchesInactiveOrBounceFailure(entry.message)) return true
  }
  return false
}

export interface SwitchDisplayMethodResult {
  ok: boolean
  needsDisplaySetup?: boolean
}

export async function switchDisplayMethodAndReconnect(
  run: ActionRunner,
  getState: () => Snapshot,
  targetMethod: 'peer-ddc' | 'signal',
): Promise<SwitchDisplayMethodResult> {
  const before = getState()
  if (targetMethod === 'signal' && !before.config.outputId.trim()) {
    if (before.running) {
      await run({ type: 'stop' } satisfies Action)
    }
    return { ok: false, needsDisplaySetup: true }
  }
  if (before.running) {
    if (!(await run({ type: 'stop' } satisfies Action))) {
      return { ok: false }
    }
  }
  const latest = getState()
  const nextConfig: Config = {
    ...structuredClone(latest.config),
    displayMethod: targetMethod,
    ...(targetMethod === 'signal' ? { crossScreenVideo: 'manual' as const } : {}),
  }
  if (targetMethod === 'signal' && !nextConfig.outputId.trim()) {
    return { ok: false, needsDisplaySetup: true }
  }
  if (!(await run({ type: 'save', config: nextConfig } satisfies Action))) {
    return { ok: false }
  }
  if (!(await run({ type: 'start' } satisfies Action))) {
    return { ok: false }
  }
  return { ok: true }
}
