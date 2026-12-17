import { describe, expect, it } from 'vitest'
import { defaultConfig } from '../src/shared/config'
import {
  PEER_DDC_DISMISSED_KEY,
  canUseAutoSwitch,
  dismissPeerDdcUpgrade,
  findSingleAvailableOutput,
  getDismissedPeerDdcPeers,
  hasPeerDdcInactiveFailure,
  isPeerDdcUpgradeDismissed,
  shouldRecommendPeerDdcUpgrade,
  shouldSuggestDdcFallback,
  switchDisplayMethodAndReconnect,
} from '../src/shared/display-guidance'
import type { Action, DdcDetection, Snapshot } from '../src/shared/types'

function makeSnapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    cursorDisplays: [],
    sessionLayout: null,
    config: {
      ...defaultConfig('My-Mac'),
      displayMethod: 'signal',
      outputId: 'EXT-1',
      crossScreenVideo: 'manual',
    },
    deviceId: 'local-1',
    platform: 'darwin',
    addresses: [],
    monitors: [],
    outputDisplays: [
      {
        id: 'INT-1',
        name: 'Built-in',
        internal: true,
        active: true,
        mirrored: false,
        bounds: { x: 0, y: 0, width: 1512, height: 982 },
      },
      {
        id: 'EXT-1',
        name: 'External 1',
        internal: false,
        active: true,
        mirrored: false,
        bounds: { x: 1512, y: 0, width: 1920, height: 1080 },
      },
    ],
    running: true,
    listening: true,
    connected: true,
    engine: 'ready',
    peer: {
      id: 'peer-win-1',
      name: 'Work-PC',
      platform: 'win32',
      fingerprint: 'a'.repeat(64),
      inputConfigured: true,
      modifierMapping: 'original',
    },
    peerDisplayMethod: 'ddc',
    activeDeviceId: 'local-1',
    displayDeviceId: 'local-1',
    switching: false,
    pairingCode: 'SB1-TEST',
    hasSavedPairing: true,
    dependencies: { deskflow: true, displayControl: true, accessibility: true },
    diagnostics: { directory: '', error: null },
    logs: [],
    lastError: null,
    preview: false,
    ...overrides,
  }
}

function createMemoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
  }
}

describe('display-guidance: config-time DDC fallback', () => {
  const unreadableDetection: DdcDetection = {
    displayId: 'DISP-1',
    identity: null,
    readings: [
      { protocol: 'standard', currentInput: null, error: 'failed' },
      { protocol: 'input-alt', currentInput: null, error: 'failed' },
    ],
    recommended: null,
    savedProfile: null,
    capabilities: null,
  }

  it('suggests fallback in sharing + ddc mode when all readings fail and no usable 0x60 inputs', () => {
    expect(
      shouldSuggestDdcFallback({
        mode: 'sharing',
        displayMethod: 'ddc',
        displayId: 'DISP-1',
        detection: unreadableDetection,
      }),
    ).toBe(true)
  })

  it('does not suggest fallback in display-only mode or when readable or capabilities list 0x60 inputs', () => {
    expect(
      shouldSuggestDdcFallback({
        mode: 'display-only',
        displayMethod: 'ddc',
        displayId: 'DISP-1',
        detection: unreadableDetection,
      }),
    ).toBe(false)

    expect(
      shouldSuggestDdcFallback({
        mode: 'sharing',
        displayMethod: 'ddc',
        displayId: 'DISP-1',
        detection: {
          ...unreadableDetection,
          readings: [{ protocol: 'standard', currentInput: 17, error: null }],
        },
      }),
    ).toBe(false)

    expect(
      shouldSuggestDdcFallback({
        mode: 'sharing',
        displayMethod: 'ddc',
        displayId: 'DISP-1',
        detection: {
          ...unreadableDetection,
          capabilities: {
            model: null,
            declaresInputSelect: true,
            declaresInputAlt: false,
            supportedInputs: [15, 17],
          },
        },
      }),
    ).toBe(false)
  })

  it('checks Signal Switch platform and mode boundaries', () => {
    expect(canUseAutoSwitch('darwin', 'sharing')).toBe(true)
    expect(canUseAutoSwitch('win32', 'sharing')).toBe(true)
    expect(canUseAutoSwitch('linux', 'sharing')).toBe(false)
    expect(canUseAutoSwitch('darwin', 'display-only')).toBe(false)
  })

  it('auto-selects external output only when exactly one external output is available', () => {
    const single = makeSnapshot()
    expect(findSingleAvailableOutput(single)?.id).toBe('EXT-1')

    const twoExternals = makeSnapshot({
      outputDisplays: [
        ...(single.outputDisplays ?? []),
        {
          id: 'EXT-2',
          name: 'External 2',
          internal: false,
          active: true,
          mirrored: false,
          bounds: { x: 3432, y: 0, width: 1920, height: 1080 },
        },
      ],
    })
    expect(findSingleAvailableOutput(twoExternals)).toBeNull()
  })
})

describe('display-guidance: runtime PeerDdc upgrade recommendation and dismissal', () => {
  it('shows upgrade banner only when all runtime conditions are met and peer is not dismissed', () => {
    const state = makeSnapshot()
    expect(shouldRecommendPeerDdcUpgrade(state, [])).toBe(true)

    expect(shouldRecommendPeerDdcUpgrade({ ...state, switching: true }, [])).toBe(false)
    expect(shouldRecommendPeerDdcUpgrade({ ...state, connected: false }, [])).toBe(false)
    expect(shouldRecommendPeerDdcUpgrade({ ...state, peerDisplayMethod: 'signal' }, [])).toBe(false)
    expect(
      shouldRecommendPeerDdcUpgrade(
        { ...state, config: { ...state.config, displayMethod: 'peer-ddc' } },
        [],
      ),
    ).toBe(false)
  })

  it('persists dismissed peer IDs independently per peer', () => {
    const storage = createMemoryStorage()
    expect(getDismissedPeerDdcPeers(storage)).toEqual([])
    expect(isPeerDdcUpgradeDismissed('peer-win-1', storage)).toBe(false)

    const updated = dismissPeerDdcUpgrade('peer-win-1', storage)
    expect(updated).toEqual(['peer-win-1'])
    expect(storage.getItem(PEER_DDC_DISMISSED_KEY)).toBe('["peer-win-1"]')
    expect(isPeerDdcUpgradeDismissed('peer-win-1', storage)).toBe(true)
    expect(isPeerDdcUpgradeDismissed('peer-win-2', storage)).toBe(false)

    const state1 = makeSnapshot()
    expect(shouldRecommendPeerDdcUpgrade(state1, updated)).toBe(false)

    const state2 = makeSnapshot({
      peer: { ...state1.peer!, id: 'peer-win-2', name: 'Other-PC' },
    })
    expect(shouldRecommendPeerDdcUpgrade(state2, updated)).toBe(true)
  })
})

describe('display-guidance: inactive failure detection and safe method switch', () => {
  it('detects bounce-back or inactive-port failures only in current peer-ddc session on supported OS', () => {
    const base = makeSnapshot({
      config: { ...defaultConfig('My-Mac'), displayMethod: 'peer-ddc' },
      logs: [
        {
          id: 2,
          time: '2026-12-16T07:52:46Z',
          level: 'error',
          message:
            '输入源指令已发送，但显示器仍停留在原画面（可能触发了显示器自动选源回弹或目标口暂无信号），已校正当前画面来源',
        },
        {
          id: 1,
          time: '2026-12-16T07:52:35Z',
          level: 'success',
          message: '已与 Work-PC 建立加密连接',
        },
      ],
    })
    expect(hasPeerDdcInactiveFailure(base)).toBe(true)
    expect(hasPeerDdcInactiveFailure({ ...base, platform: 'linux' })).toBe(false)
    expect(
      hasPeerDdcInactiveFailure({
        ...base,
        logs: [
          {
            id: 3,
            time: '2026-12-16T07:55:00Z',
            level: 'success',
            message: '已与 Work-PC 建立加密连接',
          },
          ...base.logs,
        ],
      }),
    ).toBe(false)
  })

  it('orchestrates stop -> save -> start cleanly when upgrading to peer-ddc', async () => {
    let state = makeSnapshot()
    const calls: Action['type'][] = []
    const run = async (action: Action) => {
      calls.push(action.type)
      if (action.type === 'stop') state = { ...state, running: false, connected: false }
      if (action.type === 'save') state = { ...state, config: action.config }
      if (action.type === 'start') state = { ...state, running: true }
      return true
    }

    const res = await switchDisplayMethodAndReconnect(run, () => state, 'peer-ddc')
    expect(res).toEqual({ ok: true })
    expect(calls).toEqual(['stop', 'save', 'start'])
    expect(state.config.displayMethod).toBe('peer-ddc')
  })

  it('stops and requests display setup if reverting to signal without a saved outputId', async () => {
    let state = makeSnapshot({
      config: { ...defaultConfig('My-Mac'), displayMethod: 'peer-ddc', outputId: '' },
    })
    const calls: Action['type'][] = []
    const run = async (action: Action) => {
      calls.push(action.type)
      if (action.type === 'stop') state = { ...state, running: false }
      return true
    }

    const res = await switchDisplayMethodAndReconnect(run, () => state, 'signal')
    expect(res).toEqual({ ok: false, needsDisplaySetup: true })
    expect(calls).toEqual(['stop'])
  })
})
