import { afterEach, expect, it, vi } from 'vitest'
const bridge = vi.hoisted(() => ({
  invoke: vi.fn(),
  listen: vi.fn(),
}))
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true, invoke: bridge.invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: bridge.listen }))
vi.mock('react', async () => (await import('./helpers/reactHook')).reactMock)
import { renderHook } from './helpers/reactHook'
import { useFileSendPanel, type FileSendView } from '../src/hooks/useFileSendPanel'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

const ready: FileSendView = {
  revision: 1,
  peerName: 'Windows',
  peerId: 'intended-peer',
  disabledReason: null,
  busy: false,
  message: null,
  error: false,
  dragging: false,
  scannedEntries: null,
  activity: null,
}

const cleanups: (() => void)[] = []

function fixture(options?: {
  listenPromise?: Promise<() => void>
  snapshotPromise?: Promise<FileSendView>
}) {
  const stop = vi.fn()
  let receive!: (event: { payload: FileSendView }) => void
  bridge.listen.mockImplementation((_event, callback) => {
    receive = callback
    return options?.listenPromise ?? Promise.resolve(stop)
  })
  bridge.invoke.mockImplementation(() => options?.snapshotPromise ?? Promise.resolve(ready))
  const hook = renderHook(() => useFileSendPanel())
  cleanups.push(hook.unmount)
  return {
    get panel() {
      return hook.result.current
    },
    stop,
    event: (value: Partial<FileSendView>) => receive({ payload: { ...ready, ...value } }),
    unmount: hook.unmount,
  }
}

async function flush() {
  await Promise.resolve()
  await Promise.resolve()
}

afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn())
  vi.resetAllMocks()
})

it('subscribes before the snapshot and ignores a snapshot older than an event', async () => {
  const snapshot = deferred<FileSendView>()
  const f = fixture({ snapshotPromise: snapshot.promise })
  expect(bridge.invoke).not.toHaveBeenCalled()
  await Promise.resolve()
  expect(bridge.listen).toHaveBeenCalledWith('file-send-state', expect.any(Function), {
    target: 'file-send',
  })
  f.event({ revision: 5, peerName: 'New peer' })
  snapshot.resolve(ready)
  await flush()
  expect(f.panel.state.peerName).toBe('New peer')
  expect(bridge.invoke).toHaveBeenCalledExactlyOnceWith('file_send_snapshot')
})

it('waits for an explicit picker request, binds it to the visible peer and coalesces clicks', async () => {
  const f = fixture()
  await flush()
  expect(bridge.invoke).toHaveBeenCalledTimes(1)
  const picking = deferred<void>()
  bridge.invoke.mockImplementation((_command, args) =>
    args?.action.type === 'chooseFiles' ? picking.promise : Promise.resolve(),
  )
  f.panel.choose()
  f.panel.choose(true)
  expect(f.panel.pending).toBe(true)
  expect(bridge.invoke).toHaveBeenLastCalledWith('file_send_action', {
    action: { type: 'chooseFiles', peerId: 'intended-peer' },
  })
  await f.panel.close()
  await f.panel.showMain()
  // Closing/opening the main window must not clear an in-flight picker lock.
  expect(f.panel.pending).toBe(true)
  f.event({ revision: 2, peerId: 'new-peer', peerName: 'Other computer' })
  expect(
    bridge.invoke.mock.calls.filter(([, args]) => args?.action.type === 'chooseFiles'),
  ).toHaveLength(1)
  picking.resolve()
  await picking.promise
  await flush()
  expect(f.panel.pending).toBe(false)
  f.panel.choose(true)
  expect(bridge.invoke).toHaveBeenLastCalledWith('file_send_action', {
    action: { type: 'chooseFolder', peerId: 'new-peer' },
  })
})

it.each([{ disabledReason: '请先连接电脑' }, { busy: true }, { peerId: null }])(
  'does not start a picker when sending is unavailable: %j',
  async (value) => {
    const f = fixture()
    await flush()
    f.event({ ...value, revision: 2 })
    bridge.invoke.mockClear()
    f.panel.choose()
    f.panel.choose(true)
    expect(bridge.invoke).not.toHaveBeenCalled()
    await f.panel.showMain()
    expect(bridge.invoke).toHaveBeenCalledExactlyOnceWith('file_send_action', {
      action: { type: 'showMain' },
    })
  },
)

it('shows a picker error and clears it when a newer native send updates the panel', async () => {
  const f = fixture()
  await flush()
  const picking = deferred<void>()
  bridge.invoke.mockReturnValue(picking.promise)
  f.panel.choose()
  picking.reject('连接的电脑已更换')
  await picking.promise.catch(() => {})
  await flush()
  expect(f.panel.error).toContain('已更换')
  expect(f.panel.pending).toBe(false)
  f.event({ revision: 2, message: '已提交 1 项' })
  expect(f.panel.error).toBe('')
})

it('unsubscribes and ignores late state or commands after disposal', async () => {
  const f = fixture()
  await flush()
  f.unmount()
  expect(f.stop).toHaveBeenCalledOnce()
  f.event({ revision: 10, peerName: 'late' })
  expect(f.panel.state.peerName).toBe('Windows')
  bridge.invoke.mockClear()
  f.panel.choose()
  await f.panel.close()
  expect(bridge.invoke).not.toHaveBeenCalled()
})

it('removes a listener whose registration finishes after disposal', async () => {
  const registration = deferred<() => void>()
  const f = fixture({ listenPromise: registration.promise })
  f.unmount()
  registration.resolve(f.stop)
  await flush()
  expect(f.stop).toHaveBeenCalledOnce()
  expect(bridge.invoke).not.toHaveBeenCalled()
})

it('does not display an old recipient picker failure after pairing changes', async () => {
  const f = fixture()
  await flush()
  const picking = deferred<void>()
  bridge.invoke.mockReturnValue(picking.promise)
  f.panel.choose()
  f.event({ revision: 2, peerId: 'new-peer', peerName: 'Other computer' })
  picking.reject('旧电脑已断开')
  await picking.promise.catch(() => {})
  await flush()
  expect(f.panel.error).toBe('')
  expect(f.panel.pending).toBe(false)
})

it('retries only the visible paused task for its current recipient and resizes without a send lock', async () => {
  const f = fixture()
  await flush()
  bridge.invoke.mockResolvedValue(undefined)
  f.panel.retry()
  expect(bridge.invoke).toHaveBeenCalledTimes(1)
  f.event({
    revision: 2,
    activity: {
      id: 'paused-task',
      label: 'file.zip',
      status: 'paused',
      items: 1,
      completedBytes: 0,
      totalBytes: 10,
      bytesPerSecond: 0,
      error: '断线',
    },
  })
  f.panel.retry()
  expect(bridge.invoke).toHaveBeenLastCalledWith('file_send_action', {
    action: { type: 'retry', id: 'paused-task', peerId: 'intended-peer' },
  })
  await f.panel.resize(900)
  expect(bridge.invoke).toHaveBeenLastCalledWith('file_send_action', {
    action: { type: 'resize', height: 480 },
  })
  await f.panel.resize(10)
  expect(bridge.invoke).toHaveBeenLastCalledWith('file_send_action', {
    action: { type: 'resize', height: 260 },
  })
})
