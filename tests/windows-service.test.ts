import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { SettingsPage } from '../src/components/SettingsPage'
import { configSchema, defaultConfig } from '../src/shared/config'
import { actionSchema } from '../src/shared/actions'
import type { Snapshot } from '../src/shared/types'

function render(
  platform: string,
  installed: boolean,
  current: boolean,
  running = false,
  enabled = false,
) {
  const state = {
    config: { ...defaultConfig('desktop'), windowsSecureInput: enabled },
    platform,
    running,
    connected: false,
    windowsService: { installed, current },
    cursorDisplays: [],
    sessionLayout: null,
    dependencies: { deskflow: true, displayControl: true, accessibility: true },
    diagnostics: { directory: '', error: null },
    logs: [],
    preview: false,
  } as unknown as Snapshot
  return renderToStaticMarkup(
    createElement(SettingsPage, {
      state,
      busy: false,
      tab: 'general',
      onTabChange: () => {},
      checkingAccessibility: false,
      execute: async () => true,
      onAction: () => {},
    }),
  )
}

it('keeps secure desktop opt-in disabled for legacy and new configurations', () => {
  const { windowsSecureInput: _, ...legacy } = defaultConfig('desktop')
  expect(configSchema.parse(legacy).windowsSecureInput).toBe(false)
  expect(configSchema.parse({ ...legacy, windowsSecureInput: true }).windowsSecureInput).toBe(true)
  expect(configSchema.safeParse({ ...legacy, windowsSecureInput: 'yes' }).success).toBe(false)
})

it('offers Windows installation and shows service status', () => {
  for (const installed of [false, true]) {
    const html = render('win32', installed, false)
    expect(html).toContain(installed ? '需要更新' : '未安装')
  }
  expect(render('darwin', false, false)).not.toContain('安装服务')
  expect(render('win32', true, true)).toContain('服务就绪')
})

it('exposes only explicit lock and service actions without command execution arguments', () => {
  for (const type of [
    'lockPeer',
    'installWindowsService',
    'removeWindowsService',
    'checkWindowsService',
  ]) {
    expect(actionSchema.parse({ type })).toEqual({ type })
    expect(actionSchema.safeParse({ type, command: 'arbitrary' }).success).toBe(false)
  }
})
