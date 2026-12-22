import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { configSchema, defaultConfig } from '../src/shared/config'
import type { Action, Snapshot } from '../src/shared/types'
import { displayMappingValid, pictureCommandLabel, saveThenStart } from '../src/shared/workspace'
import { DashboardPage } from '../src/components/DashboardPage'
import { DisplayPage } from '../src/components/DisplayPage'
import { PairingPage } from '../src/components/PairingPage'
import { RuntimeError } from '../src/components/RuntimeError'
import { DisplaySourcePicker } from '../src/components/DisplaySourcePicker'
import { actionSchema } from '../src/shared/actions'

function snapshot(): Snapshot {
  return {
    config: {
      ...defaultConfig('MacBook'),
      displayId: 'monitor-unique-id',
      localInput: 15,
      peerInput: 17,
    },
    deviceId: 'mac',
    platform: 'darwin',
    addresses: [],
    monitors: [{ id: 'monitor-unique-id', name: 'DELL U2723', readable: false }],
    cursorDisplays: [],
    sessionLayout: null,
    running: false,
    listening: false,
    connected: false,
    engine: 'stopped',
    peer: {
      id: 'win',
      name: '工作电脑',
      platform: 'win32',
      fingerprint: '',
      inputConfigured: true,
      modifierMapping: 'original',
    },
    activeDeviceId: 'mac',
    displayDeviceId: 'win',
    displayStatus: 'commanded',
    switching: false,
    pairingCode: '',
    hasSavedPairing: false,
    dependencies: { deskflow: true, displayControl: true, accessibility: true },
    diagnostics: { directory: '', error: null },
    logs: [],
    lastError: null,
    preview: false,
  }
}

describe('truthful workspace state', () => {
  it('distinguishes observed/user-confirmed sources from sent commands', () => {
    const state = snapshot()
    state.displaySource = { kind: 'ddc', device: 'win' }
    expect(pictureCommandLabel(state)).toBe('当前来源：工作电脑（DDC 读取）')
    state.displaySource = { kind: 'manual', device: 'win' }
    expect(pictureCommandLabel(state)).toBe('当前来源：工作电脑（用户确认）')
    state.displayDeviceId = 'mac'
    expect(pictureCommandLabel(state)).toBe('最近指令切到 MacBook')
    state.displaySource = { kind: 'checking' }
    expect(pictureCommandLabel(state)).toBe('正在识别当前输入源…')
    state.displaySource = { kind: 'unknown', reason: '两端读取不一致' }
    expect(pictureCommandLabel(state)).toBe('请选择当前画面来源')
  })

  it('offers non-switching source confirmation and only DDC mode offers detection', () => {
    const state = snapshot()
    state.connected = true
    state.displayStatus = 'uncertain'
    state.displayDeviceId = null
    state.displaySource = { kind: 'unknown', reason: '输入源未能匹配配置' }
    for (const method of ['ddc', 'signal'] as const) {
      state.config.displayMethod = method
      const html = renderToStaticMarkup(
        createElement(DisplaySourcePicker, {
          state,
          busy: false,
          expanded: false,
          onExpandedChange: () => {},
          onAction: () => {},
        }),
      )
      expect(html).toContain('共用显示器现在显示哪台电脑？')
      expect(html).toContain('本机：MacBook')
      expect(html).toContain('另一台：工作电脑')
      expect(html).toContain('仅更新来源记录，不切屏、不转移键鼠')
      expect(html.includes('重新检测')).toBe(method === 'ddc')
    }
    state.displaySource = { kind: 'checking' }
    const reading = renderToStaticMarkup(
      createElement(DisplaySourcePicker, {
        state,
        busy: false,
        expanded: false,
        onExpandedChange: () => {},
        onAction: () => {},
      }),
    )
    expect(reading).toContain('正在读取共用显示器当前输入源')
    expect(reading).not.toContain('<button')
    state.connected = false
    expect(
      renderToStaticMarkup(
        createElement(DisplaySourcePicker, {
          state,
          busy: false,
          expanded: false,
          onExpandedChange: () => {},
          onAction: () => {},
        }),
      ),
    ).not.toContain('共用显示器')
    expect(actionSchema.parse({ type: 'confirmDisplaySource', target: 'peer' })).toEqual({
      type: 'confirmDisplaySource',
      target: 'peer',
    })
  })

  it('keeps picture command history independent of keyboard ownership and physical verification', () => {
    const state = snapshot()
    expect(pictureCommandLabel(state)).toBe('最近指令切到 工作电脑')
    const html = renderToStaticMarkup(
      createElement(DashboardPage, {
        state,
        busy: false,
        displayConfigured: true,
        onAction: () => {},
        onNavigate: () => {},
        onOpenDisplayPreset: () => {},
        onSwitch: () => {},
        onLockPeer: () => {},
      }),
    )
    expect(html).toContain('切到本机')
    expect(html).toContain('切到对端')
    expect(html).toContain('切到 MacBook')
    expect(html).toContain('切到 工作电脑')
    expect(pictureCommandLabel({ ...state, displayStatus: 'uncertain' })).toBe('画面来源待确认')
    expect(pictureCommandLabel({ ...state, displayStatus: 'uninitialized' })).toBe(
      '尚无已记录的画面指令',
    )
  })

  it('does not count identical, missing or invalid input values as configured', () => {
    const config = snapshot().config
    expect(displayMappingValid(config)).toBe(true)
    expect(displayMappingValid({ ...config, peerInput: 15 })).toBe(false)
    expect(displayMappingValid({ ...config, localInput: null })).toBe(false)
    expect(displayMappingValid({ ...config, peerInput: 65536 })).toBe(false)
    expect(displayMappingValid({ ...config, peerInput: 1.5 })).toBe(false)
  })

  it('renders DisplayPage without exposing raw monitor id as select text', () => {
    const html = renderToStaticMarkup(
      createElement(DisplayPage, {
        state: snapshot(),
        busy: false,
        execute: async () => true,
        onClearPreset: () => {},
        onAction: () => {},
      }),
    )
    expect(html).toContain('当前输入值未读到')
    expect(html).toContain('测试并确认实际画面')
  })
})

describe('pairing actions and recovery', () => {
  it('never starts a connection after save failure, and otherwise awaits saving first', async () => {
    const run = vi.fn(async (action: Action) => action.type !== 'save')
    expect(await saveThenStart(run, snapshot().config, 'code')).toBe(false)
    expect(run.mock.calls.map(([action]) => action.type)).toEqual(['save'])
    let resolve!: (value: boolean) => void
    const actions: string[] = []
    const promise = saveThenStart(
      async (action) => {
        actions.push(action.type)
        return action.type === 'save'
          ? new Promise((r) => {
              resolve = r
            })
          : true
      },
      snapshot().config,
      'code',
    )
    expect(actions).toEqual(['save'])
    resolve(true)
    expect(await promise).toBe(true)
    expect(actions).toEqual(['save', 'start'])
  })

  it('allows a saved receiver pairing to start without a new code', () => {
    const state = snapshot()
    state.config.role = 'client'
    state.hasSavedPairing = true
    const html = renderToStaticMarkup(
      createElement(PairingPage, {
        state,
        busy: false,
        connect: async () => true,
        onAction: () => {},
      }),
    )
    expect(html).toContain('已保存配对，留空复用')
    expect(html).toContain('开始共享')
  })

  it('renders copyable error alert with recovery actions', () => {
    const html = renderToStaticMarkup(
      createElement(RuntimeError, {
        failure: { action: 'switch', message: 'native write failed' },
        busy: false,
        running: true,
        preview: false,
        onDismiss: () => {},
        onExport: () => {},
        onStop: () => {},
        onNavigate: () => {},
        onAction: () => {},
      }),
    )
    expect(html).toContain('切换画面与键鼠遇到问题')
    expect(html).toContain('copyable-text')
    expect(html).toContain('native write failed')
    expect(html).toContain('停止共享')
    expect(html).toContain('导出诊断日志')
    expect(html).toContain('关闭错误提示')
  })
})

describe('standalone display mode', () => {
  it('keeps legacy profiles in sharing mode and rejects unknown modes', () => {
    const legacy = { ...snapshot().config } as Record<string, unknown>
    delete legacy.mode
    expect(configSchema.parse(legacy).mode).toBe('sharing')
    expect(configSchema.safeParse({ ...legacy, mode: 'display-only' }).success).toBe(true)
    expect(configSchema.safeParse({ ...legacy, mode: 'unknown' }).success).toBe(false)
  })

  it('enables display buttons without a peer or engine and hides keyboard transfer language', () => {
    const state = snapshot()
    state.config.mode = 'display-only'
    state.config.role = 'client'
    state.peer = null
    state.running = true
    state.displayDeviceId = null
    state.displayTarget = 'peer'
    const html = renderToStaticMarkup(
      createElement(DashboardPage, {
        state,
        busy: false,
        displayConfigured: true,
        onAction: () => {},
        onNavigate: () => {},
        onOpenDisplayPreset: () => {},
        onSwitch: () => {},
        onLockPeer: () => {},
      }),
    )
    expect(html).toContain('切到本机输入')
    expect(html).toContain('切到另一输入')
    expect(html).toContain('无需运行对端应用')
    expect(html).toContain('单机 DDC 切屏 · 不启动键鼠共享')
    expect(html).not.toContain('配对设备')
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>[^<]*切到本机输入/)
    expect(pictureCommandLabel(state)).toBe('最近指令切到另一输入（17）')
  })

  it('offers activation only after valid mapping and keeps configuration available offline', () => {
    const state = snapshot()
    state.config.mode = 'display-only'
    state.config.displayId = ''
    state.peer = null
    const html = renderToStaticMarkup(
      createElement(DashboardPage, {
        state,
        busy: false,
        displayConfigured: false,
        onAction: () => {},
        onNavigate: () => {},
        onOpenDisplayPreset: () => {},
        onSwitch: () => {},
        onLockPeer: () => {},
      }),
    )
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>启用显示器切换/)
    expect(html).toContain('配置显示器')
  })
})

describe('workspace RTT signal and clipboard sync progress', () => {
  it('renders live LAN RTT value and dynamic signal bars when sharing is connected', () => {
    for (const [rtt, colorClass] of [
      [4, 'bg-emerald-500'],
      [60, 'bg-amber-500'],
      [180, 'bg-red-500'],
    ] as const) {
      const state = snapshot()
      state.running = true
      state.connected = true
      state.engine = 'ready'
      state.controlRttMs = rtt
      const html = renderToStaticMarkup(
        createElement(DashboardPage, {
          state,
          busy: false,
          displayConfigured: true,
          onAction: () => {},
          onNavigate: () => {},
          onOpenDisplayPreset: () => {},
          onSwitch: () => {},
          onLockPeer: () => {},
        }),
      )
      expect(html).toContain(colorClass)
      expect(html).toContain(`<span>${rtt}</span>`)
    }
  })

  it('renders live clipboard sync progress bar and percentage while syncing', () => {
    const state = snapshot()
    state.running = true
    state.connected = true
    state.engine = 'ready'
    state.clipboardSync = {
      kind: 'syncing',
      label: 'photos',
      bytes: 10 * 1024 * 1024,
      percent: 42,
      message: '正在同步剪贴板文件「photos」（42% · 10.0 MB）',
    }
    const html = renderToStaticMarkup(
      createElement(DashboardPage, {
        state,
        busy: false,
        displayConfigured: true,
        onAction: () => {},
        onNavigate: () => {},
        onOpenDisplayPreset: () => {},
        onSwitch: () => {},
        onLockPeer: () => {},
      }),
    )
    expect(html).toContain('正在同步剪贴板文件「photos」（42% · 10.0 MB）')
    expect(html).toContain('42%')
    expect(html).toContain('width:42%')
  })
})
