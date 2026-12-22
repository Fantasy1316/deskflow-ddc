import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SettingsPage } from '../src/components/SettingsPage'
import { defaultConfig } from '../src/shared/config'
import type { ModifierMapping, Snapshot } from '../src/shared/types'

function renderPointer(opts: {
  mapping: ModifierMapping
  isHost: boolean
  running: boolean
  connected: boolean
  hostMapping?: ModifierMapping
}) {
  const state = {
    config: {
      ...defaultConfig('desktop'),
      role: opts.isHost ? 'host' : 'client',
      modifierMapping: opts.mapping,
    },
    platform: 'darwin',
    running: opts.running,
    connected: opts.connected,
    peer: opts.hostMapping
      ? { id: 'p', name: 'Host', platform: 'darwin', fingerprint: '', inputConfigured: true, modifierMapping: opts.hostMapping }
      : null,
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
      tab: 'pointer',
      onTabChange: () => {},
      checkingAccessibility: false,
      execute: async () => true,
      onAction: () => {},
    }),
  )
}

describe('cross-system modifier settings', () => {
  it('shows an editable provider mode', () => {
    const html = renderPointer({ mapping: 'common', isHost: true, running: false, connected: false })
    expect(html).toContain('修饰键映射模式')
    expect(html).not.toContain('此设置由键鼠提供端管理')
  })

  it('shows the provider mode read-only on the receiver', () => {
    const html = renderPointer({
      mapping: 'original',
      hostMapping: 'common',
      isHost: false,
      running: false,
      connected: true,
    })
    expect(html).toContain('此设置由键鼠提供端管理')
    expect(html).toContain('下方显示提供端的设置')
  })

  it('locks changes during sharing', () => {
    const html = renderPointer({
      mapping: 'original',
      isHost: true,
      running: true,
      connected: true,
    })
    expect(html).toContain('disabled=""')
  })
})
