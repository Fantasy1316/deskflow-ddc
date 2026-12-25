import { afterEach, expect, it, vi } from 'vitest'
const bridge = vi.hoisted(() => ({
  listen: vi.fn(),
}))
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true }))
vi.mock('@tauri-apps/api/event', () => ({ listen: bridge.listen }))
vi.mock('react', async () => (await import('./helpers/reactHook')).reactMock)
import { renderHook } from './helpers/reactHook'
import { useFileDrop } from '../src/hooks/useFileDrop'

type Drag = {
  kind: 'enter' | 'over' | 'drop' | 'leave'
  position?: { x: number; y: number }
  token?: string
  error?: string
}

const cleanups: (() => void)[] = []

function fixture(target?: string) {
  const stop = vi.fn()
  let handle!: (event: { payload: Drag }) => void
  bridge.listen.mockImplementation((_event, callback) => {
    handle = callback
    return Promise.resolve(stop)
  })
  const send = vi.fn()
  const element = {
    getBoundingClientRect: () => ({ left: 10, top: 20, right: 210, bottom: 220 }),
  } as HTMLElement
  const hook = renderHook(
    (disabled: boolean) => useFileDrop(() => element, disabled, send, target),
    false as boolean,
  )
  cleanups.push(hook.unmount)
  return {
    get state() {
      return hook.result.current
    },
    send,
    stop,
    event: (payload: Drag) => handle({ payload }),
    disable: () => hook.rerender(true),
    unmount: hook.unmount,
  }
}

afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn())
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

it('uses normalized logical coordinates without scaling them again on Retina', async () => {
  vi.stubGlobal('devicePixelRatio', 2)
  const f = fixture()
  await Promise.resolve()
  expect(bridge.listen).toHaveBeenCalledWith('file-drag', expect.any(Function), { target: 'main' })
  f.event({ kind: 'enter', position: { x: 40, y: 60 } })
  expect(f.state.dragging).toBe(true)
  f.event({ kind: 'over', position: { x: 220, y: 60 } })
  expect(f.state.dragging).toBe(false)
  f.event({ kind: 'drop', position: { x: 500, y: 60 }, token: 'outside' })
  f.event({ kind: 'drop', token: 'missing-position' })
  expect(f.send).not.toHaveBeenCalled()
  f.event({ kind: 'over', position: { x: 200, y: 200 } })
  expect(f.state.dragging).toBe(true)
  f.event({ kind: 'drop', position: { x: 40, y: 60 }, token: 'native-token' })
  expect(f.send).toHaveBeenCalledExactlyOnceWith('native-token')
  expect(f.state.dragging).toBe(false)
})

it('isolates mini-panel highlighting from the main window and never sends on hover', async () => {
  const f = fixture('file-send')
  await Promise.resolve()
  expect(bridge.listen).toHaveBeenCalledWith('file-drag', expect.any(Function), {
    target: 'file-send',
  })
  f.event({ kind: 'enter', position: { x: 40, y: 60 } })
  expect(f.state.dragging).toBe(true)
  expect(f.send).not.toHaveBeenCalled()
})

it('ignores disabled drops and clears highlighting when the drag leaves', async () => {
  const f = fixture()
  await Promise.resolve()
  f.event({ kind: 'over', position: { x: 20, y: 30 } })
  expect(f.state.dragging).toBe(true)
  f.event({ kind: 'leave' })
  expect(f.state.dragging).toBe(false)
  f.disable()
  f.event({ kind: 'enter', position: { x: 20, y: 30 } })
  f.event({ kind: 'drop', position: { x: 20, y: 30 }, token: 'disabled' })
  expect(f.state.dragging).toBe(false)
  expect(f.send).not.toHaveBeenCalled()
})

it('shows a native validation error without sending files and unsubscribes on disposal', async () => {
  const f = fixture()
  await Promise.resolve()
  f.event({ kind: 'drop', position: { x: 20, y: 30 }, error: '最多拖入 256 个文件或目录' })
  expect(f.state.error).toContain('256')
  expect(f.send).not.toHaveBeenCalled()
  f.unmount()
  expect(f.stop).toHaveBeenCalledOnce()
  f.event({ kind: 'drop', position: { x: 20, y: 30 }, token: 'late' })
  expect(f.send).not.toHaveBeenCalled()
})

it('removes a listener that finishes registration after the page was left', async () => {
  let resolve!: (stop: () => void) => void
  const stop = vi.fn()
  bridge.listen.mockReturnValue(
    new Promise<() => void>((r) => {
      resolve = r
    }),
  )
  const hook = renderHook(() => useFileDrop(() => null, false, vi.fn()))
  hook.unmount()
  resolve(stop)
  await Promise.resolve()
  await Promise.resolve()
  expect(stop).toHaveBeenCalledOnce()
})
