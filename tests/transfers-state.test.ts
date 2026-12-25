import { afterEach, expect, it, vi } from 'vitest'
import type { FileTransfer } from '../src/shared/transfers'
const bridge = vi.hoisted(() => ({
  invoke: vi.fn(),
}))
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke, isTauri: () => true }))
vi.mock('react', async () => (await import('./helpers/reactHook')).reactMock)
import { renderHook } from './helpers/reactHook'
import { useTransfers } from '../src/hooks/useTransfers'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

const cleanups: (() => void)[] = []

function mountTransfers() {
  const hook = renderHook(() => useTransfers())
  cleanups.push(hook.unmount)
  return hook
}

afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn())
  vi.resetAllMocks()
})

it('does not let a slow polling response overwrite a newer post-action snapshot', async () => {
  const old = deferred<{ transfers: FileTransfer[]; warnings: string[] }>()
  const latest = [{ id: 'job', status: 'complete', completedBytes: 12 }] as FileTransfer[]
  bridge.invoke.mockImplementation((command: string) => {
    if (command === 'file_action') return Promise.resolve()
    if (bridge.invoke.mock.calls.filter(([name]) => name === 'file_snapshot').length === 1)
      return old.promise
    return Promise.resolve({ transfers: latest, warnings: ['record retained'] })
  })
  const hook = mountTransfers()
  await hook.result.current.act({ type: 'pause', id: 'job' })
  expect(hook.result.current.transfers).toEqual(latest)
  old.resolve({
    transfers: [{ id: 'job', status: 'transferring' }] as FileTransfer[],
    warnings: [],
  })
  await Promise.resolve()
  await Promise.resolve()
  expect(hook.result.current.transfers).toEqual(latest)
  expect(hook.result.current.warnings).toEqual(['record retained'])
})

it('clears busy state and presents a native error after an unsuccessful action', async () => {
  bridge.invoke.mockRejectedValue('接收磁盘空间不足')
  const hook = mountTransfers()
  await hook.result.current.act({ type: 'accept', id: 'job' })
  expect(hook.result.current.busy).toBe(false)
  expect(hook.result.current.error).toContain('空间不足')
})

it('discards a snapshot that arrives after the component is disposed', async () => {
  const response = deferred<{ transfers: FileTransfer[]; warnings: string[] }>()
  bridge.invoke.mockReturnValue(response.promise)
  const hook = mountTransfers()
  hook.unmount()
  response.resolve({ transfers: [{ id: 'late' }] as FileTransfer[], warnings: [] })
  await Promise.resolve()
  await Promise.resolve()
  expect(hook.result.current.transfers).toEqual([])
})

it('sends each explicit conflict decision with its task and prompt token', async () => {
  bridge.invoke.mockImplementation((command: string) =>
    Promise.resolve(command === 'file_snapshot' ? { transfers: [], warnings: [] } : undefined),
  )
  const hook = mountTransfers()
  for (const decision of ['replace', 'keepBoth', 'stop'] as const) {
    const action = {
      type: 'resolveConflict',
      id: 'job',
      token: 'current-choice',
      decision,
    } as const
    await hook.result.current.act(action)
    expect(bridge.invoke).toHaveBeenCalledWith('file_action', { action })
    expect(hook.result.current.error).toBe('')
  }
})
