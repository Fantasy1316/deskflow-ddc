import { useCallback, useEffect, useRef, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { TransferStatus } from '../shared/transfers'
import { t } from '../i18n'

export interface FileSendActivity {
  id: string
  label: string
  status: TransferStatus
  items: number
  totalBytes: number
  completedBytes: number
  bytesPerSecond: number
  error: string | null
}

export interface FileSendView {
  revision: number
  peerName: string
  peerId: string | null
  disabledReason: string | null
  busy: boolean
  message: string | null
  error: boolean
  dragging: boolean
  scannedEntries: number | null
  activity: FileSendActivity | null
}

type SendAction =
  | { type: 'chooseFiles' | 'chooseFolder'; peerId: string }
  | { type: 'showMain' | 'close' }
  | { type: 'retry'; id: string; peerId: string }
  | { type: 'resize'; height: number }

export function useFileSendPanel() {
  const preview = !isTauri()
  const [state, setState] = useState<FileSendView>(() => ({
    revision: -1,
    peerName: '',
    peerId: null,
    disabledReason: preview
      ? t('浏览器预览，发送文件请使用桌面 App')
      : t('正在读取连接状态…'),
    busy: false,
    message: null,
    error: false,
    dragging: false,
    scannedEntries: null,
    activity: null,
  }))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  const stateRef = useRef(state)
  stateRef.current = state
  const pendingRef = useRef(false)
  const disposedRef = useRef(false)

  const disabled = pending || state.busy || !!state.disabledReason || !state.peerId

  const apply = useCallback((value: FileSendView) => {
    if (!disposedRef.current && value.revision > stateRef.current.revision) {
      stateRef.current = value
      setState(value)
      setError('')
    }
  }, [])

  const act = useCallback(
    async (action: SendAction) => {
      if (preview || disposedRef.current) return
      const sends = ['chooseFiles', 'chooseFolder', 'retry'].includes(action.type)
      const isDisabled =
        pendingRef.current ||
        stateRef.current.busy ||
        !!stateRef.current.disabledReason ||
        !stateRef.current.peerId
      if (sends && isDisabled) return
      if (sends) {
        pendingRef.current = true
        setPending(true)
        setError('')
      }
      try {
        await invoke('file_send_action', { action })
      } catch (e) {
        if (
          !disposedRef.current &&
          action.type !== 'resize' &&
          (!('peerId' in action) || action.peerId === stateRef.current.peerId)
        ) {
          setError(String(e))
        }
      } finally {
        if (sends) {
          pendingRef.current = false
          if (!disposedRef.current) setPending(false)
        }
      }
    },
    [preview],
  )

  const choose = useCallback(
    (folder = false) => {
      if (stateRef.current.peerId) {
        void act({
          type: folder ? 'chooseFolder' : 'chooseFiles',
          peerId: stateRef.current.peerId,
        })
      }
    },
    [act],
  )

  const close = useCallback(() => act({ type: 'close' }), [act])
  const showMain = useCallback(() => act({ type: 'showMain' }), [act])
  const retry = useCallback(() => {
    const { activity, peerId } = stateRef.current
    if (activity?.status === 'paused' && peerId) {
      void act({ type: 'retry', id: activity.id, peerId })
    }
  }, [act])
  const resize = useCallback(
    (height: number) =>
      act({ type: 'resize', height: Math.max(260, Math.min(480, Math.ceil(height))) }),
    [act],
  )

  useEffect(() => {
    disposedRef.current = false
    if (preview) return
    let unlisten: (() => void) | undefined
    ;(async () => {
      try {
        const stop = await listen<FileSendView>('file-send-state', ({ payload }) => apply(payload), {
          target: 'file-send',
        })
        if (disposedRef.current) {
          stop()
          return
        }
        unlisten = stop
        apply(await invoke<FileSendView>('file_send_snapshot'))
      } catch (e) {
        if (!disposedRef.current) {
          setError(t('无法读取发送面板状态：{error}', { error: String(e) }))
        }
      }
    })()
    return () => {
      disposedRef.current = true
      unlisten?.()
    }
  }, [preview, apply])

  return { state, pending, error, disabled, choose, close, showMain, retry, resize }
}
