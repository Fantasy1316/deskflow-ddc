import { createPortal } from 'react-dom'
import { AlertTriangle, X } from 'lucide-react'
import { Button } from './ui/primitives'
import { actionLabels, type ActionFailure } from '../shared/workspace'
import { errorGuidance } from '../shared/error-guidance'
import { t } from '../i18n'
import { translateRuntimeMessage } from '../i18n/runtime-messages'
import type { Action } from '../shared/types'

export interface RuntimeErrorProps {
  failure: ActionFailure
  busy: boolean
  running: boolean
  preview: boolean
  displayOnly?: boolean
  emergencyBusy?: boolean
  restoreToken?: string
  onDismiss: () => void
  onExport: () => void
  onStop: () => void
  onNavigate: (page: string) => void
  onAction: (action: Action) => void
}

export function RuntimeError({
  failure,
  busy,
  running,
  preview,
  displayOnly,
  emergencyBusy,
  restoreToken,
  onDismiss,
  onExport,
  onStop,
  onNavigate,
  onAction,
}: RuntimeErrorProps) {
  const stage = displayOnly
    ? failure.action === 'start'
      ? t('启用显示器切换')
      : failure.action === 'switch'
        ? t('切换显示器输入')
        : t(actionLabels[failure.action] || '运行显示器切换')
    : t(actionLabels[failure.action] || '运行共享功能')

  const guidance = errorGuidance(failure)
  const destination =
    displayOnly && guidance.destination === 'pairing' ? 'display' : guidance.destination

  const content = (
    <div className="fixed top-4 right-4 z-[90] w-[min(456px,calc(100vw-32px))] max-h-[calc(100dvh-32px)] overflow-y-auto">
      <section
        className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-500/40 dark:bg-[#231c0f] dark:text-amber-50"
        aria-labelledby="error-title"
        role="alert"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800 dark:text-amber-300" />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h2
                id="error-title"
                className="truncate text-[14px] font-semibold text-amber-900 dark:text-amber-200"
              >
                {t('{stage}遇到问题', { stage })}
              </h2>
              <button
                type="button"
                aria-label={t('关闭错误提示')}
                onClick={onDismiss}
                className="-mt-1 -mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-amber-900/60 hover:bg-amber-900/10 hover:text-amber-950 dark:text-amber-200/65 dark:hover:bg-amber-200/10 dark:hover:text-amber-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="copyable-text mt-1 text-[13px] font-medium text-neutral-800 dark:text-amber-50/95">
              {guidance.summary}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-neutral-600 dark:text-amber-100/70">
              {guidance.advice}
            </p>

            <details className="mt-2.5 text-[12px]">
              <summary className="cursor-pointer font-medium text-amber-900/75 hover:text-amber-950 dark:text-amber-200/75 dark:hover:text-amber-100">
                {t('查看错误详情')}
              </summary>
              <pre className="copyable-text mt-2 max-h-36 overflow-auto rounded-lg border border-amber-200/80 bg-white/75 p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-all text-neutral-800 dark:border-amber-500/25 dark:bg-black/30 dark:text-amber-50/90">
                {translateRuntimeMessage(failure.message)}
              </pre>
            </details>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {failure.retry && (
                <Button
                  size="xs"
                  disabled={busy || preview}
                  onClick={() => onAction(failure.retry!)}
                >
                  {t('重试此操作')}
                </Button>
              )}
              {restoreToken && failure.action !== 'restoreOutput' && (
                <Button
                  variant="outline"
                  size="xs"
                  disabled={busy || preview}
                  className="border-amber-300/90 bg-white/80 text-amber-950 hover:bg-white dark:border-amber-500/35 dark:bg-amber-950/60 dark:text-amber-100 dark:hover:bg-amber-900/50"
                  onClick={() => onAction({ type: 'restoreOutput', token: restoreToken })}
                >
                  {t('恢复输出')}
                </Button>
              )}
              <Button
                variant="outline"
                size="xs"
                disabled={busy || preview}
                className="border-amber-300/90 bg-white/80 text-amber-950 hover:bg-white dark:border-amber-500/35 dark:bg-amber-950/60 dark:text-amber-100 dark:hover:bg-amber-900/50"
                onClick={onExport}
              >
                {t('导出诊断日志')}
              </Button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-amber-200/90 pt-2.5 text-[12px] dark:border-amber-500/25">
              <button
                type="button"
                onClick={() => onNavigate(destination)}
                className="font-medium text-amber-950 hover:underline dark:text-amber-200 cursor-pointer"
              >
                {displayOnly && guidance.destination === 'pairing'
                  ? t('检查显示器配置')
                  : guidance.label}
              </button>
              {running && (
                <button
                  type="button"
                  disabled={emergencyBusy}
                  onClick={onStop}
                  className="font-medium text-amber-900/75 hover:text-amber-950 disabled:opacity-45 dark:text-amber-200/75 dark:hover:text-amber-100 cursor-pointer"
                >
                  {emergencyBusy
                    ? t('正在恢复…')
                    : displayOnly
                      ? t('停用显示器切换')
                      : t('停止共享并恢复输出')}
                </button>
              )}
              {destination !== 'activity' && (
                <button
                  type="button"
                  onClick={() => onNavigate('activity')}
                  className="font-medium text-amber-900/75 hover:text-amber-950 dark:text-amber-200/75 dark:hover:text-amber-100 cursor-pointer"
                >
                  {t('查看活动记录')}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  )

  if (typeof document === 'undefined') return content
  return createPortal(content, document.body)
}
