export type Role = 'host' | 'client'
export type ScreenSide = 'left' | 'right' | 'top' | 'bottom'
export type ModifierMapping = 'original' | 'common'
export type OperationMode = 'sharing' | 'display-only'
export type InputProtocol = 'standard' | 'input-alt'
export type ProtocolChoice = 'auto' | InputProtocol
export interface DdcProfile {
  identity: string
  name: string
  platform: string
  protocol: InputProtocol
  localInput: number
  peerInput: number
}
export interface DdcCapabilities {
  declaresInputSelect: boolean
  declaresInputAlt: boolean
  supportedInputs: number[]
  model: string | null
}
export interface DdcDetection {
  displayId: string
  identity: string | null
  readings: { protocol: InputProtocol; currentInput: number | null; error: string | null }[]
  recommended: InputProtocol | null
  savedProfile: DdcProfile | null
  capabilities?: DdcCapabilities | null
}
export interface StartupPreferences {
  launchAtLogin: boolean
  autoShare: boolean
}
export type DisplayMethod = 'ddc' | 'signal' | 'peer-ddc'
export interface Config {
  displayMethod: DisplayMethod
  outputId: string
  mode: OperationMode
  deviceName: string
  role: Role
  peerAddress: string
  fallbackIps?: string[]
  controlPort: number
  deskflowPort: number
  deskflowPath: string
  displayId: string
  displayIdentity: string
  ddcProtocol: ProtocolChoice
  ddcAutoProtocol: InputProtocol
  localInput: number | null
  peerInput: number | null
  shortcut: string
  modifierMapping: ModifierMapping
  windowsSecureInput: boolean
  clipboard: boolean
  clipboardMegabytes: number
  layoutSide: 'off' | ScreenSide
  crossScreenVideo: 'manual' | 'follow' | 'keep'
  retainedDisplayId: string
}
export interface CursorDisplay {
  id: string
  name: string
  internal: boolean
  bounds: { x: number; y: number; width: number; height: number }
}
export interface SessionLayout {
  hostSide: Config['layoutSide']
  video: Config['crossScreenVideo']
}
export interface Monitor {
  id: string
  identity?: string | null
  name: string
  currentInput?: number
  readable: boolean
}
export interface Peer {
  fileTransfer?: boolean
  lockControl?: boolean
  id: string
  name: string
  platform: string
  fingerprint: string
  inputConfigured: boolean
  retainedDisplay?: boolean
  modifierMapping: ModifierMapping
}
export interface LogEntry {
  id: number
  time: string
  level: 'info' | 'success' | 'error'
  message: string
}
export interface DiscoveredDevice {
  id: string
  name: string
  hostname: string
  addresses: string[]
  port: number
}
export type SwitchStage =
  | 'restoring-target'
  | 'transferring-input'
  | 'disabling-source'
  | 'committing'
  | 'writing-input'
  | 'waiting-display'
  | 'restoring-outputs'
export interface OutputDisplay extends CursorDisplay {
  cursorId?: string
  active?: boolean
  mirrored?: boolean
  unavailableReason?: string | null
}
export interface AudioStatus {
  mode: 'off' | 'sending' | 'receiving'
  muted: boolean
  volume: number
  captureSupported: boolean
  playbackSupported: boolean
  peerSupported: boolean
  peerCaptureSupported: boolean
  error?: string | null
}
export interface ClipboardSyncNotice {
  kind: 'syncing' | 'ready' | 'tooLarge' | 'failed'
  label: string
  bytes: number
  percent?: number | null
  message: string
}
export interface Snapshot {
  startup?: StartupPreferences
  startupRegistered?: boolean | null
  revision?: number
  hostname?: string
  windowsService?: { installed: boolean; current: boolean }
  engineSource?: 'bundled' | 'external'
  discoveredDevices?: DiscoveredDevice[]
  discovering?: boolean
  connection?: { address: string; source: string; authenticated: boolean } | null
  cursorDisplays: CursorDisplay[]
  sessionLayout: SessionLayout | null
  config: Config
  deviceId: string
  platform: string
  addresses: string[]
  monitors: Monitor[]
  ddcProfiles?: DdcProfile[]
  ddcDetection?: DdcDetection | null
  running: boolean
  listening: boolean
  connected: boolean
  engine: 'stopped' | 'starting' | 'ready' | 'error'
  peer: Peer | null
  peerDisplayMethod?: DisplayMethod | null
  activeDeviceId: string | null
  outputSwitch?: { token: string; target: string } | null
  localOutputRecoveryPending?: boolean
  outputDisplays?: OutputDisplay[]
  outputCheck?: { id: string; available: boolean; detail: string } | null
  displayTarget?: 'local' | 'peer' | null
  displayDeviceId: string | null
  switchProgress?: { stage: SwitchStage } | null
  emergencyStopping?: boolean
  switching: boolean
  pairingCode: string
  shortPairingCode?: string | null
  shortPairingExpiresAt?: number | null
  hasSavedPairing: boolean
  displayStatus?: 'uninitialized' | 'commanded' | 'uncertain'
  displaySource?:
    | { kind: 'checking' }
    | { kind: 'unknown'; reason: string }
    | { kind: 'ddc' | 'manual'; device: string }
    | null
  lastDisplayDeviceId?: string | null
  dependencies: { deskflow: boolean; displayControl: boolean; accessibility: boolean }
  diagnostics: { directory: string; error: string | null }
  logs: LogEntry[]
  lastError: string | null
  preview: boolean
  controlRttMs?: number | null
  clipboardSync?: ClipboardSyncNotice | null
  audio?: AudioStatus
}
export type { Action } from './actions.js'
import type { Action } from './actions.js'
export interface RendererError {
  source: 'window.error' | 'window.unhandledrejection' | 'vue'
  message: string
  stack?: string
}
export interface BridgeAPI {
  snapshot(): Promise<Snapshot>
  act(action: Action): Promise<void>
  reportError(error: RendererError): Promise<void>
  subscribe(listener: (state: Snapshot) => void): () => void
}
declare global {
  interface Window {
    screenbridge?: BridgeAPI
  }
}
