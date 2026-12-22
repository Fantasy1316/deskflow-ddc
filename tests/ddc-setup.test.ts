import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { defaultConfig, configSchema } from '../src/shared/config'
import { actionSchema } from '../src/shared/actions'
import { effectiveProtocol, inputPresets, savedDdcProfile } from '../src/shared/ddc'
import { DisplayPage } from '../src/components/DisplayPage'
import type { DdcProfile, Snapshot } from '../src/shared/types'

const profile: DdcProfile = {
  identity: 'stable-lg',
  name: 'LG',
  platform: 'darwin',
  protocol: 'input-alt',
  localInput: 208,
  peerInput: 144,
}

function makeState(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    config: { ...defaultConfig('Mac'), displayId: 'standard', localInput: 15, peerInput: 17 },
    deviceId: 'mac',
    platform: 'darwin',
    addresses: [],
    ddcProfiles: [profile],
    monitors: [
      { id: 'lg', identity: 'stable-lg', name: 'LG', readable: false },
      { id: 'dell', identity: 'id-dell', name: 'DELL U2723QE', readable: true, currentInput: 17 },
      { id: 'no60', identity: null, name: 'No60', readable: false },
    ],
    cursorDisplays: [],
    sessionLayout: null,
    running: false,
    listening: false,
    connected: false,
    engine: 'stopped',
    peer: null,
    activeDeviceId: null,
    displayDeviceId: null,
    switching: false,
    pairingCode: '',
    hasSavedPairing: false,
    dependencies: { deskflow: true, displayControl: true, accessibility: true },
    diagnostics: { directory: '', error: null },
    logs: [],
    lastError: null,
    preview: false,
    ...overrides,
  }
}

function renderDisplay(state: Snapshot) {
  return renderToStaticMarkup(
    createElement(DisplayPage, {
      state,
      busy: false,
      execute: async () => true,
      onClearPreset: () => {},
      onAction: () => {},
    }),
  )
}

it('migrates legacy settings to standard behavior and never guesses protocol from 208', () => {
  const raw = { ...defaultConfig('Mac') } as Record<string, unknown>
  delete raw.ddcProtocol
  delete raw.ddcAutoProtocol
  const config = configSchema.parse({ ...raw, localInput: 208 })
  expect(effectiveProtocol(config)).toBe('standard')
  expect(inputPresets('input-alt').find((p) => p.name === 'DisplayPort 1')?.value).toBe(208)
  expect(inputPresets('standard').find((p) => p.name === 'DisplayPort 1')?.value).toBe(15)
  expect(
    actionSchema.safeParse({ type: 'detectDdc', displayId: 'id', command: 'set input-alt 208' })
      .success,
  ).toBe(false)
})

it('matches saved DDC profile only on the same platform and stable identity', () => {
  const state = makeState()
  expect(savedDdcProfile(state, state.monitors[0])).toEqual(profile)
  expect(savedDdcProfile({ ...state, platform: 'win32' }, state.monitors[0])).toBeUndefined()
  expect(savedDdcProfile(state, { id: 'lg', name: 'LG', readable: false })).toBeUndefined()
})

it('scopes DDC detection readings to the currently selected display', () => {
  const detection = {
    displayId: 'lg',
    identity: 'stable-lg',
    readings: [{ protocol: 'input-alt' as const, currentInput: 208, error: null }],
    recommended: 'input-alt' as const,
    savedProfile: null,
  }
  const matching = renderDisplay(
    makeState({
      config: { ...defaultConfig('Mac'), displayId: 'lg', localInput: 208, peerInput: 144 },
      ddcDetection: detection,
    }),
  )
  expect(matching).toContain('当前输入值 208')

  const different = renderDisplay(
    makeState({
      config: { ...defaultConfig('Mac'), displayId: 'dell', localInput: 15, peerInput: 17 },
      ddcDetection: detection,
    }),
  )
  expect(different).not.toContain('当前输入值 208')
})

it('renders firmware-declared DDC capabilities inputs and missing 0x60 warning', () => {
  const withInputs = renderDisplay(
    makeState({
      platform: 'win32',
      config: { ...defaultConfig('PC'), displayId: 'dell', localInput: 15, peerInput: 17 },
      ddcDetection: {
        displayId: 'dell',
        identity: 'id-dell',
        readings: [{ protocol: 'standard', currentInput: 17, error: null }],
        recommended: 'standard',
        savedProfile: null,
        capabilities: {
          declaresInputSelect: true,
          declaresInputAlt: false,
          supportedInputs: [15, 17, 27],
          model: 'DELL U2723QE',
        },
      },
    }),
  )
  expect(withInputs).toContain('DisplayPort 1 (15)')
  expect(withInputs).toContain('HDMI 1 (17)')
  expect(withInputs).toContain('USB-C (27)')
  expect(withInputs).toContain('设为本机')
  expect(withInputs).toContain('设为对端')

  const missing60 = renderDisplay(
    makeState({
      platform: 'win32',
      config: { ...defaultConfig('PC'), displayId: 'no60', localInput: null, peerInput: null },
      ddcDetection: {
        displayId: 'no60',
        identity: null,
        readings: [{ protocol: 'standard', currentInput: null, error: 'failed' }],
        recommended: null,
        savedProfile: null,
        capabilities: {
          declaresInputSelect: false,
          declaresInputAlt: false,
          supportedInputs: [],
          model: null,
        },
      },
    }),
  )
  expect(missing60).toContain('该显示器固件未声明标准输入切换（VCP 0x60）')
})
