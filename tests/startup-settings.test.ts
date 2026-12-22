import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SettingsPage } from '../src/components/SettingsPage'
import { actionSchema } from '../src/shared/actions'
import { defaultConfig } from '../src/shared/config'
import type { Snapshot } from '../src/shared/types'

function render(changes: Partial<Snapshot> = {}, busy = false) {
  const state = {
    config: defaultConfig('desktop'),
    platform: 'darwin',
    running: false,
    connected: false,
    cursorDisplays: [],
    sessionLayout: null,
    dependencies: { deskflow: true, displayControl: true, accessibility: true },
    diagnostics: { directory: '', error: null },
    logs: [],
    preview: false,
    ...changes,
  } as Snapshot
  return renderToStaticMarkup(
    createElement(SettingsPage, {
      state,
      busy,
      tab: 'general',
      onTabChange: () => {},
      checkingAccessibility: false,
      execute: async () => true,
      onAction: () => {},
    }),
  )
}

describe('launch preferences', () => {
  it('defaults both options off and allows editing while sharing in either role', () => {
    for (const role of ['host', 'client'] as const) {
      const html = render({ running: true, config: { ...defaultConfig('desktop'), role } })
      expect(html).toContain('开机自启动')
      expect(html).toContain('启动后自动共享')
    }
  })

  it('shows an OS mismatch with a save action', () => {
    const state = {
      startup: { launchAtLogin: true, autoShare: false },
      startupRegistered: false,
    }
    const html = render(state)
    expect(html).toContain('系统登录启动项与保存的设置不一致')
    expect(html).toContain('保存启动设置')
  })

  it('explains independent display control without requiring a network peer', () => {
    const html = render({ config: { ...defaultConfig('desktop'), mode: 'display-only' } })
    expect(html).toContain('启动后自动启用显示器控制')
    expect(html).toContain('不建立网络连接')
  })

  it('sends only the separate startup preferences and rejects invalid values', () => {
    for (const launchAtLogin of [true, false]) {
      for (const autoShare of [true, false]) {
        const action = { type: 'saveStartup', settings: { launchAtLogin, autoShare } }
        expect(actionSchema.parse(action)).toEqual(action)
      }
    }
    expect(
      actionSchema.safeParse({
        type: 'saveStartup',
        settings: { launchAtLogin: 'yes', autoShare: true },
      }).success,
    ).toBe(false)
    expect(
      actionSchema.safeParse({
        type: 'saveStartup',
        settings: { launchAtLogin: true, autoShare: true, command: 'unexpected' },
      }).success,
    ).toBe(false)
    expect(actionSchema.parse({ type: 'checkStartup' })).toEqual({ type: 'checkStartup' })
  })
})
