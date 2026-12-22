import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SettingsPage } from '../src/components/SettingsPage'
import { defaultConfig } from '../src/shared/config'
import { platformLabel } from '../src/shared/workspace'
import type { Snapshot } from '../src/shared/types'

function renderSettings(state: Snapshot) {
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

describe('Ubuntu compatibility', () => {
  it('labels Linux separately from Windows and browser preview', () => {
    expect(platformLabel('linux')).toBe('Ubuntu / Linux')
    expect(platformLabel('win32')).toBe('Windows')
    expect(platformLabel('browser')).toBe('浏览器预览')
  })

  it('shows X11 session status on Linux', () => {
    const state = {
      config: defaultConfig('ubuntu'),
      platform: 'linux',
      dependencies: { deskflow: true, accessibility: false, displayControl: true },
      cursorDisplays: [],
      diagnostics: { directory: '', error: null },
      logs: [],
      running: false,
      connected: false,
      preview: false,
    } as unknown as Snapshot
    const html = renderSettings(state)
    expect(html).toContain('X11 键鼠控制')
    expect(html).toContain('当前会话或输入桥不可用')
    expect(html).toContain('Linux ddcutil')
  })

  it('does not show Linux X11 instructions on macOS', () => {
    const state = {
      config: defaultConfig('mac'),
      platform: 'darwin',
      dependencies: { deskflow: true, accessibility: true, displayControl: true },
      cursorDisplays: [],
      diagnostics: { directory: '', error: null },
      logs: [],
      running: false,
      connected: false,
      preview: false,
    } as unknown as Snapshot
    const html = renderSettings(state)
    expect(html).not.toContain('X11 键鼠控制')
  })
})
