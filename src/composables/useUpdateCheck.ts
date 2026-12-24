import { onScopeDispose, readonly, shallowRef } from 'vue'
import { isTauri } from '@tauri-apps/api/core'
import {
  checkForUpdates,
  checkInAppUpdate,
  installInAppUpdate,
  type UpdateProgress,
  type UpdateResult,
} from '../transport/updates'
import { t } from '../i18n'

type UpdateState =
  | { status: 'idle' | 'checking' }
  | { status: 'checked'; result: UpdateResult }
  | { status: 'installing'; result: UpdateResult; progress: UpdateProgress }
  | { status: 'error'; message: string }

export function useUpdateCheck(currentVersion: string) {
  const state = shallowRef<UpdateState>({ status: 'idle' })
  let pending: AbortController | undefined
  let disposed = false

  async function check() {
    if (disposed || state.value.status === 'checking' || state.value.status === 'installing') return
    const request = new AbortController()
    pending = request
    state.value = { status: 'checking' }
    try {
      if (isTauri()) {
        const inApp = await checkInAppUpdate(currentVersion)
        if (request.signal.aborted) return
        if (inApp) {
          state.value = { status: 'checked', result: inApp }
          return
        }
      }
      const result = await checkForUpdates(currentVersion, request.signal)
      if (!request.signal.aborted) state.value = { status: 'checked', result }
    } catch (error) {
      if (!request.signal.aborted) {
        state.value = {
          status: 'error',
          message: error instanceof Error ? error.message : t('检查更新失败，请稍后重试。'),
        }
      }
    } finally {
      if (pending === request) pending = undefined
    }
  }

  async function install() {
    if (disposed || state.value.status !== 'checked' || !state.value.result.canInstall) return
    const result = state.value.result
    state.value = {
      status: 'installing',
      result,
      progress: { phase: 'downloading', downloaded: 0, total: null },
    }
    try {
      await installInAppUpdate((progress) => {
        if (!disposed) state.value = { status: 'installing', result, progress }
      })
    } catch (error) {
      if (!disposed) {
        state.value = {
          status: 'error',
          message:
            error instanceof Error
              ? t('安装更新失败：{error}', { error: error.message })
              : t('安装更新失败，请前往版本页面手动下载。'),
        }
      }
    }
  }

  onScopeDispose(() => {
    disposed = true
    pending?.abort()
  })
  return { state: readonly(state), check, install }
}
