import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { defaultConfig } from '../src/shared/config'
import { actionSchema } from '../src/shared/actions'
import { outputChoiceLabel, outputUnavailableReason } from '../src/shared/output-selection'
import type { OutputDisplay, Snapshot } from '../src/shared/types'
import { OutputRecovery } from '../src/components/OutputRecovery'
import { RuntimeError } from '../src/components/RuntimeError'

function makeState(): Snapshot {
  return {
    config: { ...defaultConfig('Mac'), displayMethod: 'signal', outputId: 'external' },
    platform: 'darwin',
    deviceId: 'local',
    addresses: [],
    monitors: [],
    cursorDisplays: [],
    sessionLayout: null,
    peer: {
      id: 'peer',
      name: 'Windows',
      platform: 'win32',
      fingerprint: '',
      inputConfigured: true,
      modifierMapping: 'original',
    },
    connected: true,
    running: true,
    listening: true,
    switching: false,
    engine: 'ready',
    displayStatus: 'commanded',
    displayDeviceId: 'peer',
    activeDeviceId: 'local',
    pairingCode: '',
    hasSavedPairing: true,
    dependencies: { deskflow: true, displayControl: true, accessibility: true },
    diagnostics: { directory: '', error: null },
    logs: [],
    lastError: null,
    preview: false,
    outputSwitch: { token: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', target: 'peer' },
  }
}

const screen: OutputDisplay = {
  id: 'external',
  name: '外接屏',
  internal: false,
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
}

describe('switch feedback and recovery', () => {
  it('shows the settling stage in both modes and keeps emergency recovery enabled', () => {
    for (const method of ['ddc', 'signal'] as const) {
      const snapshot = makeState()
      snapshot.config.displayMethod = method
      snapshot.switching = true
      snapshot.switchProgress = { stage: 'waiting-display' }
      const result = renderToStaticMarkup(
        createElement(OutputRecovery, { state: snapshot, busy: true, onAction: () => {} }),
      )
      expect(result).toContain('等待显示器稳定…')
      expect(result).toContain('aria-current="step"')
      expect(result).toContain('停止共享并恢复输出')
      expect(result).not.toContain('disabled=""')
    }
  })

  it('replaces the success row with real stage progress and keeps emergency stop available while busy', () => {
    const snapshot = makeState()
    snapshot.switching = true
    snapshot.switchProgress = { stage: 'disabling-source' }
    const result = renderToStaticMarkup(
      createElement(OutputRecovery, { state: snapshot, busy: true, onAction: () => {} }),
    )
    expect(result).toContain('停用原输出…')
    expect(result).toContain('恢复目标输出')
    expect(result).toContain('转移键鼠')
    expect(result).toContain('aria-current="step"')
    expect(result).not.toContain('最近切换至')
    expect(result).toContain('停止共享并恢复输出')
    expect(result).not.toContain('disabled=""')

    snapshot.emergencyStopping = true
    const stopping = renderToStaticMarkup(
      createElement(OutputRecovery, { state: snapshot, busy: true, onAction: () => {} }),
    )
    expect(stopping).toContain('正在停止共享并恢复输出')
    expect(stopping).toContain('disabled=""')
  })

  it('puts the failure reason above collapsed details and offers the original target retry', () => {
    const result = renderToStaticMarkup(
      createElement(RuntimeError, {
        failure: {
          action: 'switch',
          message: '恢复目标输出失败：Windows 原生调用超时',
          retry: { type: 'switch', target: 'local' },
        },
        busy: true,
        running: true,
        preview: false,
        onDismiss: () => {},
        onExport: () => {},
        onStop: () => {},
        onNavigate: () => {},
        onAction: () => {},
      }),
    )
    expect(result.indexOf('恢复目标输出失败')).toBeLessThan(result.indexOf('<details'))
    expect(result).toContain('重试此操作')
    expect(result).toContain('检查显示器配置')
    expect(result).not.toMatch(/<button[^>]*disabled=""[^>]*>\s*停止共享并恢复输出/)
  })
})

describe('one-save output selection', () => {
  it('marks internal, retained, mirrored, inactive and driver-rejected outputs as unavailable', () => {
    const snapshot = makeState()
    snapshot.config.retainedDisplayId = 'internal'
    expect(outputUnavailableReason(snapshot, screen)).toBeNull()
    expect(outputChoiceLabel(snapshot, screen)).toContain('已配置共用屏')
    for (const change of [
      { internal: true },
      { cursorId: 'internal' },
      { mirrored: true },
      { active: false },
      { unavailableReason: '仅支持一块活动输出' },
    ]) {
      expect(outputUnavailableReason(snapshot, { ...screen, ...change })).toBeTruthy()
      expect(outputChoiceLabel(snapshot, { ...screen, ...change })).toContain('不可选')
    }
    expect(actionSchema.parse({ type: 'scanDisplays', method: 'signal' }).type).toBe('scanDisplays')
    expect(actionSchema.safeParse({ type: 'scanDisplays', method: 'shell' }).success).toBe(false)
    expect(actionSchema.safeParse({ type: 'emergencyStop', command: 'kill-all' }).success).toBe(
      false,
    )
  })
})
