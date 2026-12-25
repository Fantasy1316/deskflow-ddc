import { describe, expect, it, vi } from 'vitest'
vi.mock('react', async () => (await import('./helpers/reactHook')).reactMock)
import { renderHook } from './helpers/reactHook'
import { useConfigDraft } from '../src/hooks/useConfigDraft'
import { initializeBridge } from '../src/shared/bridge-state'
import { defaultConfig } from '../src/shared/config'
import type { Snapshot } from '../src/shared/types'

describe('renderer state races', () => {
  it('merges unrelated config updates without replacing edited fields, then accepts a save', () => {
    const initial = defaultConfig('original')
    const { result, rerender, unmount } = renderHook((cfg) => useConfigDraft(cfg), initial)
    try {
      result.current.patch({ shortcut: 'control+alt+F9' })
      rerender({ ...initial, deskflowPath: '/selected/core' })
      expect(result.current.draft.shortcut).toBe('control+alt+F9')
      expect(result.current.draft.deskflowPath).toBe('/selected/core')
      const saved = result.current.value()
      rerender(saved)
      rerender({ ...saved, shortcut: 'control+alt+F10' })
      expect(result.current.draft.shortcut).toBe('control+alt+F10')
    } finally {
      unmount()
    }
  })
  it('ignores a slow bootstrap snapshot after a push, and all updates after disposal', async () => {
    let push!: (value: Snapshot) => void, resolve!: (value: Snapshot) => void
    const apply = vi.fn(),
      unsubscribe = vi.fn()
    const connection = initializeBridge(
      {
        subscribe: (callback) => {
          push = callback
          return unsubscribe
        },
        snapshot: () =>
          new Promise((r) => {
            resolve = r
          }),
      },
      apply,
    )
    const latest = { running: true } as Snapshot,
      stale = { running: false } as Snapshot
    push(latest)
    resolve(stale)
    await connection.ready
    expect(apply).toHaveBeenCalledExactlyOnceWith(latest)
    connection.dispose()
    push(stale)
    expect(apply).toHaveBeenCalledTimes(1)
    expect(unsubscribe).toHaveBeenCalledOnce()
  })
})
