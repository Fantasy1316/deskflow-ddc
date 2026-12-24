import { useCallback, useEffect, useRef, useState } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import {
  checkForUpdates,
  checkInAppUpdate,
  installInAppUpdate,
  type UpdateProgress,
  type UpdateResult,
} from '../transport/updates'
import { t } from '../i18n'

export type UpdateState =
  | { status: 'idle' | 'checking' }
  | { status: 'checked'; result: UpdateResult }
  | { status: 'installing'; result: UpdateResult; progress: UpdateProgress }
  | { status: 'error'; message: string }

export function useUpdateCheck(currentVersion: string) {
  const [state, setState] = useState<UpdateState>({ status: 'idle' })
  const stateRef = useRef(state)
  stateRef.current = state
  const pendingRef = useRef<AbortController | undefined>(undefined)
  const disposedRef = useRef(false)

  const check = useCallback(async () => {
    if (
      disposedRef.current ||
      stateRef.current.status === 'checking' ||
      stateRef.current.status === 'installing'
    ) {
      return
    }
    const request = new AbortController()
    pendingRef.current = request
    setState({ status: 'checking' })
    try {
      if (isTauri()) {
        const inApp = await checkInAppUpdate(currentVersion)
        if (request.signal.aborted) return
        if (inApp) {
          setState({ status: 'checked', result: inApp })
          return
        }
      }
      const result = await checkForUpdates(currentVersion, request.signal)
      if (!request.signal.aborted) setState({ status: 'checked', result })
    } catch (error) {
      if (!request.signal.aborted) {
        setState({
          status: 'error',
          message: error instanceof Error ? error.message : t('检查更新失败，请稍后重试。'),
        })
      }
    } finally {
      if (pendingRef.current === request) pendingRef.current = undefined
    }
  }, [currentVersion])

  const install = useCallback(async () => {
    const current = stateRef.current
    if (disposedRef.current || current.status !== 'checked' || !current.result.canInstall) return
    const result = current.result
    setState({
      status: 'installing',
      result,
      progress: { phase: 'downloading', downloaded: 0, total: null },
    })
    try {
      await installInAppUpdate((progress) => {
        if (!disposedRef.current) setState({ status: 'installing', result, progress })
      })
    } catch (error) {
      if (!disposedRef.current) {
        setState({
          status: 'error',
          message:
            error instanceof Error
              ? t('安装更新失败：{error}', { error: error.message })
              : t('安装更新失败，请前往版本页面手动下载。'),
        })
      }
    }
  }, [])

  useEffect(() => {
    disposedRef.current = false
    return () => {
      disposedRef.current = true
      pendingRef.current?.abort()
    }
  }, [])

  return { state, check, install }
}
