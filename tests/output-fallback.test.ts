import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DisplayPage } from '../src/components/DisplayPage'
import { OutputRecovery } from '../src/components/OutputRecovery'
import { MonitorTopology } from '../src/components/MonitorTopology'
import { configSchema, defaultConfig } from '../src/shared/config'
import { actionSchema } from '../src/shared/actions'
import { displayMappingValid, pictureCommandLabel } from '../src/shared/workspace'
import type { Snapshot } from '../src/shared/types'

const token = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
function makeState(): Snapshot {
  return {
    config: { ...defaultConfig('本机'), displayMethod: 'signal', outputId: 'external' },
    platform: 'darwin',
    deviceId: 'local',
    addresses: [],
    monitors: [],
    cursorDisplays: [],
    sessionLayout: null,
    running: false,
    listening: false,
    connected: false,
    engine: 'stopped',
    switching: false,
    pairingCode: '',
    hasSavedPairing: false,
    dependencies: { deskflow: true, displayControl: true, accessibility: true },
    diagnostics: { directory: '', error: null },
    logs: [],
    lastError: null,
    preview: false,
    peer: {
      id: 'peer',
      name: '目标电脑',
      platform: 'win32',
      fingerprint: '',
      inputConfigured: true,
      modifierMapping: 'original',
    },
    outputDisplays: [
      {
        id: 'external',
        name: '共用屏幕',
        internal: false,
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      },
    ],
    displayDeviceId: null,
    activeDeviceId: null,
    displayStatus: 'uninitialized',
  }
}

describe('experimental output fallback', () => {
  it('preserves DDC defaults and requires manual network sharing for signal fallback', () => {
    const config = defaultConfig('desktop')
    const { displayMethod: _method, outputId: _output, ...legacy } = config
    expect(configSchema.parse(legacy).displayMethod).toBe('ddc')
    expect(configSchema.parse(legacy).outputId).toBe('')
    const signal = makeState().config
    expect(configSchema.safeParse(signal).success).toBe(true)
    expect(configSchema.safeParse({ ...signal, localInput: 0, peerInput: 0 }).success).toBe(true)
    expect(displayMappingValid(signal)).toBe(true)
    for (const change of [
      { mode: 'display-only' },
      { crossScreenVideo: 'follow' },
      { crossScreenVideo: 'keep' },
    ])
      expect(configSchema.safeParse({ ...signal, ...change }).success).toBe(false)
    expect(displayMappingValid({ ...signal, outputId: '' })).toBe(false)
  })

  it('renders Signal Switch mode controls', () => {
    for (const platform of ['darwin', 'win32'] as const) {
      const snapshot = { ...makeState(), platform }
      const html = renderToStaticMarkup(
        createElement(DisplayPage, {
          state: snapshot,
          busy: false,
          execute: async () => true,
          onClearPreset: () => {},
          onAction: () => {},
        }),
      )
      expect(html).toContain('Signal Switch 信号切屏')
      expect(html).toContain('检测输出控制条件')
      expect(html).toContain('允许断开的本机共用显示输出')
    }
  })

  it('shows automatic completion with retry and recovery, without blocking later switches', () => {
    const snapshot = makeState()
    snapshot.connected = true
    snapshot.engine = 'ready'
    snapshot.outputSwitch = { token, target: 'peer' }
    snapshot.displayDeviceId = 'peer'
    snapshot.displayStatus = 'commanded'
    expect(pictureCommandLabel(snapshot)).toBe('最近切换至 目标电脑')
    const html = renderToStaticMarkup(
      createElement(OutputRecovery, { state: snapshot, busy: false, onAction: () => {} }),
    )
    expect(html).toContain('最近切换至 目标电脑')
    expect(html).toContain('重试切换')
    expect(html).toContain('恢复输出')
    expect(html).not.toContain('disabled=""')

    const workspace = renderToStaticMarkup(
      createElement(MonitorTopology, {
        state: snapshot,
        busy: false,
        onSwitch: () => {},
        onLockPeer: () => {},
        onNavigate: () => {},
        onDetectSource: () => {},
        onConfirmSource: () => {},
      }),
    )
    expect(workspace).not.toContain('disabled=""')
    expect(actionSchema.parse({ type: 'restoreOutput', token }).type).toBe('restoreOutput')
    for (const invalid of [{ token: 'bad' }, { token, keep: true }, { token, output: 'other' }])
      expect(actionSchema.safeParse({ type: 'restoreOutput', ...invalid }).success).toBe(false)
  })

  it('retains recovery after a failed restoration and disables actions during switching', () => {
    const snapshot = makeState()
    snapshot.connected = true
    snapshot.outputSwitch = { token, target: 'local' }
    snapshot.displayStatus = 'uncertain'
    let html = renderToStaticMarkup(
      createElement(OutputRecovery, { state: snapshot, busy: false, onAction: () => {} }),
    )
    expect(html).toContain('输出恢复尚未完成')
    expect(html).toContain('恢复输出')
    snapshot.switching = true
    html = renderToStaticMarkup(
      createElement(OutputRecovery, { state: snapshot, busy: false, onAction: () => {} }),
    )
    expect(html.match(/disabled=""/g)).toHaveLength(2)
  })

  it('keeps local recovery enabled after stopping, disconnecting or changing display settings', () => {
    for (const displayMethod of ['signal', 'ddc'] as const) {
      const snapshot: Snapshot = {
        ...makeState(),
        config: { ...makeState().config, displayMethod },
        running: false,
        connected: false,
        engine: 'stopped',
        peer: null,
        outputSwitch: null,
        localOutputRecoveryPending: true,
      }
      let html = renderToStaticMarkup(
        createElement(OutputRecovery, { state: snapshot, busy: false, onAction: () => {} }),
      )
      expect(html).toContain('本机显示输出尚未恢复')
      expect(html).toContain('共享已停止')
      expect(html).toContain('恢复本机显示输出')
      expect(html).not.toContain('disabled=""')
      html = renderToStaticMarkup(
        createElement(OutputRecovery, { state: snapshot, busy: true, onAction: () => {} }),
      )
      expect(html).toContain('disabled=""')
      snapshot.localOutputRecoveryPending = false
      html = renderToStaticMarkup(
        createElement(OutputRecovery, { state: snapshot, busy: false, onAction: () => {} }),
      )
      expect(html).not.toContain('恢复本机显示输出')
    }
  })
})
