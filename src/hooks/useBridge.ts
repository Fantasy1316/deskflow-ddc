import { useCallback, useEffect, useRef, useState } from 'react'
import type { Action, Config, Snapshot } from '../shared/types'
import { defaultConfig } from '../shared/config'
import { initializeBridge } from '../shared/bridge-state'
import { displayMappingValid, saveThenStart, type ActionFailure } from '../shared/workspace'
import {
  switchDisplayMethodAndReconnect,
  type SwitchDisplayMethodResult,
} from '../shared/display-guidance'
import { t } from '../i18n'

export function previewSnapshot(): Snapshot {
  return {
    cursorDisplays: [],
    sessionLayout: null,
    config: defaultConfig(t('我的电脑')),
    deviceId: 'preview',
    platform: 'preview',
    addresses: [],
    monitors: [],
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
    dependencies: { deskflow: false, displayControl: false, accessibility: false },
    logs: [],
    lastError: null,
    preview: true,
    diagnostics: { directory: '', error: null },
  }
}

export function useBridge() {
  const [state, setState] = useState<Snapshot>(previewSnapshot)
  const stateRef = useRef(state)
  stateRef.current = state

  const [loading, setLoading] = useState(true)
  const [active, setActive] = useState(false)
  const [recovering, setRecovering] = useState(false)
  const [pendingAction, setPendingAction] = useState<Action['type'] | null>(null)
  const [notice, setNotice] = useState('')
  const [noticeError, setNoticeError] = useState(false)
  const [actionFailure, setActionFailure] = useState<ActionFailure | null>(null)
  const [dismissedRuntimeError, setDismissedRuntimeError] = useState<string | null>(null)
  const [switchingDisplayMethod, setSwitchingDisplayMethod] = useState(false)

  const activeRef = useRef(false)
  const recoveringRef = useRef(false)
  const switchingMethodRef = useRef(false)
  const actionFailureRef = useRef<ActionFailure | null>(null)
  const generationRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const wasReadyRef = useRef(false)

  const busy = active || recovering || !!state.emergencyStopping
  const emergencyBusy = recovering || !!state.emergencyStopping

  const failure: ActionFailure | null =
    actionFailure ??
    (state.lastError && state.lastError !== dismissedRuntimeError
      ? { action: 'runtime', message: state.lastError }
      : null)

  useEffect(() => {
    setDismissedRuntimeError(null)
  }, [state.lastError])

  const dismissFailure = useCallback(() => {
    actionFailureRef.current = null
    setActionFailure(null)
    setDismissedRuntimeError(stateRef.current.lastError)
  }, [])

  // Auto-dismiss stale disconnect/runtime errors once the connection and engine recover.
  useEffect(() => {
    const isReady = state.connected && state.engine === 'ready'
    if (isReady && !wasReadyRef.current) {
      dismissFailure()
    }
    wasReadyRef.current = isReady
  }, [state.connected, state.engine, dismissFailure])

  const notify = useCallback((message: string, error = false) => {
    clearTimeout(timerRef.current)
    setNotice(message)
    setNoticeError(error)
    timerRef.current = setTimeout(() => {
      setNotice('')
    }, 7000)
  }, [])

  const clearNotice = useCallback(() => {
    clearTimeout(timerRef.current)
    setNotice('')
  }, [])

  const perform = useCallback(
    async (action: Action, ticket = generationRef.current) => {
      const previousFailure = actionFailureRef.current
      setPendingAction(action.type)
      try {
        if (!window.screenbridge) {
          if (action.type === 'save') {
            setState((prev) => ({ ...prev, config: structuredClone(action.config) }))
            notify(t('已更新预览配置。硬件功能请在桌面 App 中使用。'))
          } else {
            throw new Error(t('当前为浏览器预览，请打开桌面 App 执行此操作。'))
          }
        } else {
          await window.screenbridge.act(action)
          if (ticket !== generationRef.current) return false
          if (action.type === 'stop') {
            actionFailureRef.current = null
            setActionFailure(null)
            setDismissedRuntimeError(stateRef.current.lastError)
          }
          if (action.type === 'emergencyStop') {
            actionFailureRef.current = null
            setActionFailure(null)
            setDismissedRuntimeError(stateRef.current.lastError)
            notify(t('共享已停止，已请求恢复输出'))
          }
          if (action.type === 'save') notify(t('设置已保存'))
          if (action.type === 'saveStartup') notify(t('启动设置已保存，下次启动应用时生效'))
          if (action.type === 'checkStartup') notify(t('登录启动项检测已完成'))
          if (action.type === 'copyPairing') notify(t('配对码已复制'))
          if (action.type === 'copyShortPairing') notify(t('6 位配对码已复制'))
          if (action.type === 'refreshShortPairing') notify(t('已生成新的 6 位配对码'))
          if (action.type === 'checkAccessibility') notify(t('权限检测已完成'))
          if (action.type === 'installWindowsService')
            notify(t('后台服务已安装，请启用安全桌面控制并保存设置'))
          if (action.type === 'removeWindowsService') notify(t('后台服务已移除，已恢复普通共享模式'))
          if (action.type === 'checkWindowsService') notify(t('后台服务检测已完成'))
          if (action.type === 'lockPeer') notify(t('Windows 已接受锁屏请求'))
        }
        if (
          previousFailure?.action === action.type &&
          actionFailureRef.current === previousFailure
        ) {
          actionFailureRef.current = null
          setActionFailure(null)
          if (stateRef.current.lastError === previousFailure.message) {
            setDismissedRuntimeError(stateRef.current.lastError)
          }
        }
        return true
      } catch (error) {
        if (ticket !== generationRef.current) return false
        const message = String(error instanceof Error ? error.message : error).replace(
          /^Error invoking remote method '[^']+': Error: /,
          '',
        )
        const nextFailure: ActionFailure = {
          action: action.type,
          message: message || t('未收到错误详情，请导出诊断日志。'),
          ...([
            'switch',
            'emergencyStop',
            'restoreOutput',
            'stop',
            'scanDisplays',
            'scan',
            'checkOutput',
            'checkAccessibility',
          ].includes(action.type)
            ? { retry: action }
            : {}),
        }
        actionFailureRef.current = nextFailure
        setActionFailure(nextFailure)
        clearTimeout(timerRef.current)
        setNotice('')
        return false
      }
    },
    [notify],
  )

  const runExclusive = useCallback(async (operation: (ticket: number) => Promise<boolean>) => {
    if (activeRef.current || recoveringRef.current || stateRef.current.emergencyStopping) {
      return false
    }
    const ticket = ++generationRef.current
    activeRef.current = true
    setActive(true)
    try {
      return await operation(ticket)
    } finally {
      activeRef.current = false
      setActive(false)
      if (ticket === generationRef.current) setPendingAction(null)
    }
  }, [])

  const emergencyStop = useCallback(async () => {
    if (recoveringRef.current || stateRef.current.emergencyStopping) return false
    const ticket = ++generationRef.current
    recoveringRef.current = true
    setRecovering(true)
    try {
      return await perform({ type: 'emergencyStop' }, ticket)
    } finally {
      recoveringRef.current = false
      setRecovering(false)
      if (ticket === generationRef.current) setPendingAction(null)
    }
  }, [perform])

  const act = useCallback(
    (action: Action) => {
      if (action.type === 'emergencyStop') {
        return emergencyStop()
      }
      // Lightweight live audio adjustments must not toggle global `busy`
      // (which would dim/flicker all buttons while dragging the volume slider).
      if (action.type === 'audioSetVolume' || action.type === 'audioSetMuted') {
        setState((prev) =>
          prev.audio
            ? {
                ...prev,
                audio: {
                  ...prev.audio,
                  ...(action.type === 'audioSetVolume'
                    ? { volume: action.volume }
                    : { muted: action.muted }),
                },
              }
            : prev,
        )
        if (!window.screenbridge) return Promise.resolve(true)
        return window.screenbridge
          .act(action)
          .then(() => true)
          .catch(() => false)
      }
      return runExclusive((ticket) => perform(action, ticket))
    },
    [emergencyStop, runExclusive, perform],
  )

  const saveAndStart = useCallback(
    (config: Config, pairingCode?: string) =>
      runExclusive((ticket) =>
        saveThenStart((action) => perform(action, ticket), config, pairingCode),
      ),
    [runExclusive, perform],
  )

  const switchDisplayMethod = useCallback(
    async (targetMethod: 'peer-ddc' | 'signal'): Promise<SwitchDisplayMethodResult> => {
      if (
        activeRef.current ||
        recoveringRef.current ||
        stateRef.current.emergencyStopping ||
        switchingMethodRef.current
      ) {
        return { ok: false }
      }
      let outcome: SwitchDisplayMethodResult = { ok: false }
      switchingMethodRef.current = true
      setSwitchingDisplayMethod(true)
      try {
        await runExclusive(async (ticket) => {
          outcome = await switchDisplayMethodAndReconnect(
            (action) => perform(action, ticket),
            () => stateRef.current,
            targetMethod,
          )
          return outcome.ok
        })
        if (outcome.ok) {
          notify(
            targetMethod === 'peer-ddc'
              ? t('已切换为「由对端代理 DDC 切屏」并正在重新连接')
              : t('已改回「Signal Switch 信号切屏」并正在重新连接'),
          )
        }
        return outcome
      } finally {
        switchingMethodRef.current = false
        setSwitchingDisplayMethod(false)
      }
    },
    [runExclusive, perform, notify],
  )

  const displayConfigured = displayMappingValid(state.config)

  useEffect(() => {
    let dispose: (() => void) | undefined
    let activeMount = true
    ;(async () => {
      try {
        if (window.screenbridge) {
          const connection = initializeBridge(window.screenbridge, (value) => {
            if (!activeMount) return
            stateRef.current = value
            setState(value)
          })
          dispose = connection.dispose
          await connection.ready
        }
      } catch (error) {
        if (!activeMount) return
        const nextFailure: ActionFailure = { action: 'snapshot', message: String(error) }
        actionFailureRef.current = nextFailure
        setActionFailure(nextFailure)
        notify(String(error), true)
      } finally {
        if (activeMount) setLoading(false)
      }
    })()
    return () => {
      activeMount = false
      dispose?.()
      clearTimeout(timerRef.current)
    }
  }, [notify])

  return {
    state,
    loading,
    busy,
    emergencyBusy,
    pendingAction,
    notice,
    noticeError,
    clearNotice,
    displayConfigured,
    failure,
    dismissFailure,
    act,
    saveAndStart,
    switchDisplayMethod,
    switchingDisplayMethod,
  }
}
