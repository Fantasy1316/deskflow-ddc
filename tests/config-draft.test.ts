import { expect, it, vi } from 'vitest'
vi.mock('react', async () => (await import('./helpers/reactHook')).reactMock)
import { renderHook } from './helpers/reactHook'
import { useConfigDraft } from '../src/hooks/useConfigDraft'
import { defaultConfig } from '../src/shared/config'

it('accepts imported IP fallback changes while preserving an unsaved name edit', () => {
  const initial = { ...defaultConfig('before'), fallbackIps: ['192.168.1.2'] }
  const { result, rerender, unmount } = renderHook((cfg) => useConfigDraft(cfg), initial)
  result.current.patch({ deviceName: 'unsaved' })
  rerender({ ...initial, fallbackIps: ['192.168.1.3'], deskflowPath: '/core' })
  expect(result.current.draft.deviceName).toBe('unsaved')
  expect(result.current.value().fallbackIps).toEqual(['192.168.1.3'])
  expect(result.current.draft.deskflowPath).toBe('/core')
  result.current.value().fallbackIps!.push('192.168.1.4')
  expect(result.current.draft.fallbackIps).toEqual(['192.168.1.3'])
  unmount()
})
