import { useRef } from 'react'
import { ChevronRight, Clock, ShieldCheck, Upload, X } from 'lucide-react'
import appIcon from '../assets/app-icon.png'
import { useFileSendPanel, type FileSendActivity } from '../hooks/useFileSendPanel'
import { useFileDrop } from '../hooks/useFileDrop'
import { usePanelSize } from '../hooks/usePanelSize'
import { formatBytes } from '../shared/transfers'
import { t, useLocale } from '../i18n'
import { cn } from '../lib/utils'

export function FileSendStatus({
  activity,
  message,
  error,
  disabled,
  onRetry,
  onShowTransfers,
}: {
  activity: FileSendActivity | null
  message: string
  error: boolean
  disabled: boolean
  onRetry: () => void
  onShowTransfers: () => void
}) {
  const progress =
    activity?.status === 'complete'
      ? 100
      : activity?.totalBytes
        ? Math.min(99, Math.floor((activity.completedBytes / activity.totalBytes) * 100))
        : 0

  const title = !activity
    ? ''
    : activity.status === 'complete'
      ? t('{count} 项已发送完成', { count: activity.items })
      : activity.status === 'waiting' || activity.status === 'pending'
        ? t('已添加 {count} 项，等待对方接收', { count: activity.items })
        : activity.status === 'connecting'
          ? t('正在建立传输连接')
          : activity.status === 'transferring'
            ? t('发送与校验中 · {progress}%', { progress })
            : activity.status === 'paused'
              ? t('发送已暂停')
              : activity.status === 'cancelled'
                ? t('发送已取消')
                : activity.status === 'conflict'
                  ? t('等待对方处理同名项目')
                  : ''

  const detail = (message !== title ? message : '') || activity?.error || activity?.label || ''
  const isError = error || !!activity?.error

  if (!activity && !detail) return null

  return (
    <div
      className={cn(
        'my-3 space-y-1.5 text-[11px]',
        isError ? 'text-red-500' : 'text-muted-foreground',
      )}
      aria-live="polite"
    >
      {activity && (
        <>
          <div className="flex items-center justify-between gap-2">
            <strong className={cn('font-semibold', !isError && 'text-foreground')}>{title}</strong>
            {activity.status === 'transferring' && (
              <span className="shrink-0 font-mono tabular-nums">
                {formatBytes(activity.bytesPerSecond)}/s
              </span>
            )}
            {activity.status === 'paused' && (
              <button
                type="button"
                disabled={disabled}
                onClick={onRetry}
                className="font-medium text-foreground hover:underline disabled:opacity-45 cursor-pointer"
              >
                {t('重试')}
              </button>
            )}
          </div>
          {activity.status === 'transferring' && (
            <div
              className="h-1 w-full overflow-hidden rounded-full bg-secondary"
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={t('最近发送进度')}
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          )}
        </>
      )}
      {detail && (
        <p className="max-h-12 overflow-y-auto leading-relaxed break-words" title={detail}>
          {detail}
        </p>
      )}
      {activity?.status === 'conflict' && (
        <button
          type="button"
          onClick={onShowTransfers}
          className="inline-flex items-center gap-0.5 font-medium text-foreground hover:underline cursor-pointer"
        >
          {t('查看传输')}
          <ChevronRight className="h-3 w-3" />
        </button>
      )}
    </div>
  )
}

export function FileSendPanel() {
  useLocale()
  const { state, pending, error, disabled, choose, close, showMain, retry, resize } =
    useFileSendPanel()
  const panelRef = useRef<HTMLElement | null>(null)
  const { dragging: nativeDragging, error: dropError } = useFileDrop(
    () => panelRef.current,
    disabled,
    () => {},
    'file-send',
  )
  usePanelSize(() => panelRef.current, resize)

  const dragging = !disabled && (nativeDragging || state.dragging)
  const busy = pending || state.busy
  const message =
    error ||
    dropError ||
    state.disabledReason ||
    (busy && state.scannedEntries !== null
      ? t('正在整理，已发现 {count} 项文件与目录', { count: state.scannedEntries })
      : '') ||
    state.message ||
    ''
  const failed = !!error || !!dropError || state.error
  const macos =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('platform') === 'macos'

  return (
    <section
      ref={panelRef}
      aria-label={t('迷你文件发送面板')}
      onKeyDown={(e) => {
        if (e.key === 'Escape') void close()
      }}
      className={cn(
        'flex w-full flex-col bg-card px-5 py-4 text-card-foreground',
        macos ? 'pt-7' : 'border border-border',
      )}
    >
      {/* Header */}
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <img src={appIcon} alt="" width={23} height={23} className="rounded-md object-cover" />
          <span className="text-[12px] font-semibold tracking-tight text-foreground">
            Deskflow DDC
          </span>
        </div>
        <button
          type="button"
          title={t('关闭发送面板')}
          aria-label={t('关闭发送面板')}
          onClick={() => void close()}
          className="flex h-6.5 w-6.5 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      {/* Title & Peer */}
      <div className="mt-4 mb-3 flex items-center justify-between gap-3">
        <h1 className="shrink-0 text-[18px] font-bold tracking-tight text-foreground">
          {t('发送文件')}
        </h1>
        <span
          className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground"
          title={state.peerName || t('尚未连接设备')}
        >
          <span
            className={cn(
              'h-1.5 w-1.5 shrink-0 rounded-full',
              !state.disabledReason ? 'bg-emerald-500' : 'bg-input',
            )}
          />
          <span className="truncate">
            {state.peerName
              ? t('发送至 {name}', { name: state.peerName })
              : t('尚未连接设备')}
          </span>
        </span>
      </div>

      {/* Flat Monochrome Dropzone */}
      <button
        type="button"
        disabled={disabled}
        aria-busy={busy}
        onClick={() => choose(false)}
        className={cn(
          'flex h-[132px] w-full flex-col items-center justify-center gap-1.5 rounded-lg border-[1.5px] border-dashed px-4 text-center transition-colors disabled:opacity-55 cursor-pointer disabled:cursor-not-allowed',
          dragging
            ? 'border-foreground bg-secondary/75'
            : 'border-input bg-muted/55 hover:border-foreground hover:bg-secondary/60',
        )}
      >
        {busy ? (
          <Clock className="mb-1 h-6 w-6 text-foreground" />
        ) : (
          <Upload className="mb-1 h-6 w-6 text-foreground" />
        )}
        <strong className="text-[13px] font-semibold text-foreground">
          {busy
            ? t('正在准备文件…')
            : dragging
              ? t('松开即可发送')
              : t('将文件拖到这里')}
        </strong>
        <small className="text-[11px] text-muted-foreground">
          {busy ? t('可关闭面板，任务会在后台继续') : t('或点击选择文件')}
        </small>
      </button>

      {/* Details Row */}
      <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>{t('支持文件、文件夹与多选')}</span>
        <button
          type="button"
          disabled={disabled}
          onClick={() => choose(true)}
          className="font-medium text-foreground hover:underline disabled:opacity-45 cursor-pointer"
        >
          {t('选择文件夹')}
        </button>
      </div>

      <FileSendStatus
        activity={busy ? null : state.activity}
        message={message}
        error={failed}
        disabled={disabled}
        onRetry={retry}
        onShowTransfers={() => void showMain()}
      />

      {/* Footer */}
      <footer className="mt-2 flex items-center justify-between border-t border-border pt-2.5 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5" />
          {t('局域网加密传输')}
        </span>
        <button
          type="button"
          onClick={() => void showMain()}
          className="inline-flex items-center gap-0.5 font-medium text-foreground hover:underline cursor-pointer"
        >
          {state.activity ? t('查看传输') : t('打开主界面')}
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </footer>
    </section>
  )
}
