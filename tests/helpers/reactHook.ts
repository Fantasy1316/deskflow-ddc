type EffectSlot = {
  deps?: readonly unknown[]
  cleanup?: (() => void) | void
  pending?: () => (() => void) | void
}

type CallbackSlot = {
  fn: unknown
  deps: readonly unknown[]
}

interface HookInstance {
  cursor: number
  states: unknown[]
  refs: { current: unknown }[]
  effects: EffectSlot[]
  callbacks: CallbackSlot[]
  unmounted: boolean
  rendering: boolean
  dirty: boolean
  render: () => void
}

let active: HookInstance | null = null

function depsChanged(prev?: readonly unknown[], next?: readonly unknown[]): boolean {
  if (!prev || !next || prev.length !== next.length) return true
  for (let i = 0; i < prev.length; i++) {
    if (!Object.is(prev[i], next[i])) return true
  }
  return false
}

export const reactMock = {
  useState<T>(initial: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] {
    const inst = active!
    const idx = inst.cursor++
    if (!(idx in inst.states)) {
      inst.states[idx] = typeof initial === 'function' ? (initial as () => T)() : initial
    }
    const setState = (next: T | ((prev: T) => T)) => {
      if (inst.unmounted) return
      const prev = inst.states[idx] as T
      const value = typeof next === 'function' ? (next as (p: T) => T)(prev) : next
      if (Object.is(prev, value)) return
      inst.states[idx] = value
      if (inst.rendering) {
        inst.dirty = true
      } else {
        inst.render()
      }
    }
    return [inst.states[idx] as T, setState]
  },

  useRef<T>(initial: T): { current: T } {
    const inst = active!
    const idx = inst.cursor++
    if (!(idx in inst.refs)) {
      inst.refs[idx] = { current: initial }
    }
    return inst.refs[idx] as { current: T }
  },

  useCallback<T extends (...args: never[]) => unknown>(fn: T, deps: readonly unknown[]): T {
    const inst = active!
    const idx = inst.cursor++
    const prev = inst.callbacks[idx]
    if (!prev || depsChanged(prev.deps, deps)) {
      inst.callbacks[idx] = { fn, deps }
    }
    return inst.callbacks[idx]!.fn as T
  },

  useEffect(effect: () => (() => void) | void, deps?: readonly unknown[]) {
    const inst = active!
    const idx = inst.cursor++
    const slot = inst.effects[idx]
    if (!slot || deps === undefined || depsChanged(slot.deps, deps)) {
      inst.effects[idx] = {
        deps,
        cleanup: slot?.cleanup,
        pending: effect,
      }
    }
  },
}

export function renderHook<T, P = void>(hook: (props: P) => T, initialProps?: P) {
  let currentProps = initialProps as P
  const result = { current: undefined as unknown as T }

  const inst: HookInstance = {
    cursor: 0,
    states: [],
    refs: [],
    effects: [],
    callbacks: [],
    unmounted: false,
    rendering: false,
    dirty: false,
    render() {
      if (inst.unmounted) return
      let guard = 0
      do {
        inst.dirty = false
        inst.rendering = true
        inst.cursor = 0
        const prev = active
        active = inst
        try {
          result.current = hook(currentProps)
        } finally {
          active = prev
          inst.rendering = false
        }
        // Flush pending effects after render; any setState inside an effect
        // will trigger a follow-up render pass.
        for (const slot of inst.effects) {
          if (slot?.pending) {
            const run = slot.pending
            slot.pending = undefined
            if (typeof slot.cleanup === 'function') {
              slot.cleanup()
              slot.cleanup = undefined
            }
            if (!inst.unmounted) {
              slot.cleanup = run()
            }
          }
        }
      } while (inst.dirty && !inst.unmounted && ++guard < 20)
    },
  }

  inst.render()

  return {
    result,
    rerender(nextProps: P) {
      currentProps = nextProps
      inst.render()
    },
    unmount() {
      if (inst.unmounted) return
      inst.unmounted = true
      for (const slot of inst.effects) {
        if (typeof slot?.cleanup === 'function') {
          slot.cleanup()
          slot.cleanup = undefined
        }
      }
    },
  }
}
