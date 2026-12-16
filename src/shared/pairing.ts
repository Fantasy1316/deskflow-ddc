import type { Snapshot } from './types'

export function normalizeShortPin(input: string): string | null {
  const digits = input.replace(/[\s-]+/g, '')
  return /^\d{6}$/.test(digits) ? digits : null
}

export function formatShortPin(code?: string | null): string {
  const digits = normalizeShortPin(code ?? '')
  return digits ? `${digits.slice(0, 3)} ${digits.slice(3)}` : '--- ---'
}

export function canStartSharing(
  state: Pick<Snapshot, 'config' | 'hasSavedPairing' | 'pairingCode'>,
  enteredCode: string,
): boolean {
  if (state.config.role === 'host') return true
  const code = enteredCode.trim()
  const reuse = state.hasSavedPairing && (!code || code === state.pairingCode)
  const address = !!state.config.peerAddress.trim() || !!state.config.fallbackIps?.length
  return (reuse || !!code) && (reuse || address)
}
