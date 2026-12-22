import { useRef } from 'react'
import { CheckCircle2, Folder, FolderOpen, Upload } from 'lucide-react'
import { Badge, Button, Card } from './ui/primitives'
import { useFileDrop } from '../hooks/useFileDrop'
import {
  formatBytes,
  transferActive,
  transferLabels,
  transferProgress,
  type FileAction,
  type FileTransfer,
  type FileTransferNetwork,
} from '../shared/transfers'
import { t } from '../i18n'
import { cn } from '../lib/utils'

function formatDestinationPath(path: string): string {
  if (path.startsWith('\\\\?\\UNC\\')) return `\\\\${path.slice(8)}`
  if (path.startsWith('\\\\?\\')) return path.slice(4)
  return path
}

export interface FileTransferPageProps {
  transfers: FileTransfer[]
  busy: boolean
  error: string
  warnings: string[]
  speeds: Record<string, number>
  connected: boolean
  supported: boolean
  preview: boolean
  network?: FileTransferNetwork | null
  onAction: (action: FileAction) => void
  onClearFinished: () => void
}

function TransferTaskRow({
  job,
  busy,
  speed,
  connected,
  onAction,
}: {
  job: FileTransfer
  busy: boolean
  speed: number
  connected: boolean
  onAction: (action: FileAction) => void
}) {
  const active = transferActive(job)
  const finished = ['complete', 'cancelled'].includes(job.status)
  const progress = transferProgress(job)
  const showProgress = !['pending', 'complete', 'cancelled'].includes(job.status)

  function conflictAction(decision: 'replace' | 'keepBoth' | 'stop'): FileAction {
    return { type: 'resolveConflict', id: job.id, token: job.conflict!.token, decision }
  }

  return (
    <div className="space-y-2.5 px-5 py-3.5">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {job.status === 'complete' && (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
            )}
            <span className="truncate text-[14px] font-medium text-foreground">{job.label}</span>
            <Badge>{formatBytes(job.totalBytes)}</Badge>
            <Badge variant="outline">{t(transferLabels[job.status])}</Badge>
          </div>
          <div className="mt-1 text-[12px] text-muted-foreground">
            {job.direction === 'send' ? t('发送至') : t('来自')} {job.peerName} ·{' '}
            {t('{count} 项', { count: job.entries })}
          </div>
          {showProgress && (
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <div className="flex items-center gap-2">
            {job.direction === 'receive' && job.status === 'complete' && (
              <Button
                variant="soft"
                size="xs"
                disabled={busy}
                onClick={() => onAction({ type: 'open', id: job.id })}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                {t('打开接收目录')}
              </Button>
            )}
            {finished && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onAction({ type: 'remove', id: job.id })}
                className="text-[12px] text-muted-foreground hover:text-foreground disabled:opacity-45 cursor-pointer"
              >
                {t('移除记录')}
              </button>
            )}
          </div>
          {showProgress && (
            <span className="font-mono text-[12px] leading-none text-muted-foreground tabular-nums">
              {progress}%{speed > 0 ? ` · ${formatBytes(Math.round(speed))}/s` : ''}
            </span>
          )}
        </div>
      </div>

      {job.currentFile && active && (
        <p className="copyable-text truncate text-[12px] text-muted-foreground">{job.currentFile}</p>
      )}
      {job.destination && (
        <p className="copyable-text truncate text-[12px] text-muted-foreground">
          {t('保存位置：{destination}', { destination: formatDestinationPath(job.destination) })}
        </p>
      )}
      {job.error && (
        <p className="copyable-text text-[12px] text-red-500" role="status">
          {job.error}
        </p>
      )}

      {job.status === 'conflict' && job.conflict && (
        <div
          role="alertdialog"
          aria-labelledby={`conflict-${job.id}`}
          className="rounded-lg border border-input bg-muted/60 p-3.5 text-[12px] space-y-2"
        >
          <div id={`conflict-${job.id}`} className="font-semibold text-foreground">
            {job.conflict.existingDirectory
              ? t('目标位置已有同名目录')
              : t('目标位置已有同名文件')}
          </div>
          <p className="copyable-text font-mono text-foreground">{job.conflict.name}</p>
          <p className="text-muted-foreground">
            {job.conflict.existingDirectory
              ? t('替换将移除原目录及其全部内容，使用收到的项目替代，不会合并目录。')
              : t('替换将使用收到的项目覆盖原文件。')}
            {t('保留两者会为收到的项目添加编号。')}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              size="xs"
              disabled={busy}
              onClick={() => onAction(conflictAction('keepBoth'))}
            >
              {t('保留两者')}
            </Button>
            <Button
              variant="soft"
              size="xs"
              disabled={busy}
              onClick={() => onAction(conflictAction('replace'))}
            >
              {t('替换')}
            </Button>
            <Button
              variant="ghost"
              size="xs"
              disabled={busy}
              onClick={() => onAction(conflictAction('stop'))}
            >
              {t('停止操作')}
            </Button>
          </div>
        </div>
      )}

      {!finished && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {job.direction === 'receive' && ['pending', 'paused'].includes(job.status) && (
            <Button
              size="xs"
              disabled={busy}
              onClick={() => onAction({ type: 'accept', id: job.id })}
            >
              {job.completedBytes ? t('继续接收') : t('接收并保存')}
            </Button>
          )}
          {job.direction === 'send' && ['paused', 'waiting'].includes(job.status) && (
            <Button
              size="xs"
              disabled={busy || !connected}
              onClick={() => onAction({ type: 'resume', id: job.id })}
            >
              {t('重新发送此任务')}
            </Button>
          )}
          {active && (
            <Button
              variant="soft"
              size="xs"
              disabled={busy}
              onClick={() => onAction({ type: 'pause', id: job.id })}
            >
              {t('暂停')}
            </Button>
          )}
          <Button
            variant="ghost"
            size="xs"
            disabled={busy}
            onClick={() => onAction({ type: 'cancel', id: job.id })}
          >
            {job.direction === 'receive' && job.status === 'pending'
              ? t('拒绝接收')
              : t('取消任务')}
          </Button>
        </div>
      )}
    </div>
  )
}

export function FileTransferPage({
  transfers,
  busy,
  error,
  warnings,
  speeds,
  connected,
  supported,
  preview,
  network,
  onAction,
  onClearFinished,
}: FileTransferPageProps) {
  const zoneRef = useRef<HTMLButtonElement | null>(null)
  const dropDisabled = busy || !connected || !supported || preview
  const { dragging, error: dropError } = useFileDrop(
    () => zoneRef.current,
    dropDisabled,
    (token) => onAction({ type: 'sendDropped', token }),
  )

  const finishedCount = transfers.filter((job) =>
    ['complete', 'cancelled'].includes(job.status),
  ).length

  const protectingInput =
    network?.sendLimitBytesPerSecond != null &&
    transfers.some((job) => job.direction === 'send' && job.status === 'transferring')

  return (
    <div className="space-y-4">
      <button
        ref={zoneRef}
        type="button"
        disabled={dropDisabled}
        aria-busy={busy}
        onClick={() => onAction({ type: 'sendFiles' })}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => e.preventDefault()}
        className={cn(
          'flex min-h-[196px] w-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed px-6 py-7 text-center transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
          dragging && !dropDisabled
            ? 'border-foreground bg-secondary/70'
            : 'border-input bg-card hover:border-foreground hover:bg-muted/40',
        )}
      >
        <Upload className="h-8 w-8 text-foreground" />
        <span className="text-[15px] font-semibold text-foreground">
          {busy
            ? t('正在处理，请稍候…')
            : dragging && !dropDisabled
              ? t('松开即可发送')
              : t('点击或将文件、目录拖到此处')}
        </span>
        <span className="text-[12px] leading-relaxed text-muted-foreground">
          {preview
            ? t('请在桌面应用中使用文件传输。')
            : !connected
              ? t('请先在“设备与配对”中连接另一台电脑。')
              : !supported
                ? t('对端尚不支持文件传输，请更新两端应用。')
                : t('点击选择文件，支持多选；文件夹可直接拖入，保留完整目录结构。')}
        </span>
      </button>

      {protectingInput && (
        <Card className="px-4 py-3 text-[12px] text-muted-foreground" role="status">
          {t('键鼠优先：检测到连接延迟升高，正在降低文件发送速率；延迟恢复后将逐步提速。')}
        </Card>
      )}

      {(error || dropError) && (
        <Card className="copyable-text border-red-500/30 bg-red-500/5 px-4 py-3 text-[12px] text-red-500" role="alert">
          {error || dropError}
        </Card>
      )}

      {warnings.map((w) => (
        <Card
          key={w}
          className="copyable-text flex items-center gap-2 px-4 py-3 text-[12px] text-foreground"
          role="alert"
        >
          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
          <span>{w}</span>
        </Card>
      ))}

      <Card>
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <span className="text-[14px] font-semibold text-foreground">{t('传输记录')}</span>
          {finishedCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={onClearFinished}
              className="text-[12px] text-muted-foreground hover:text-foreground disabled:opacity-45 cursor-pointer"
            >
              {t('全部清除')}
            </button>
          )}
        </div>
        {transfers.length > 0 ? (
          <div className="divide-y divide-border">
            {transfers.map((job) => (
              <TransferTaskRow
                key={job.id}
                job={job}
                busy={busy}
                speed={speeds[job.id] || 0}
                connected={connected}
                onAction={onAction}
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-muted-foreground">
            <Folder className="h-7 w-7 opacity-50" />
            <div className="text-[13px] font-medium text-foreground">{t('还没有文件传输任务')}</div>
            <div className="text-[12px]">
              {t('选择要发送的文件或目录，接收端将在这里看到邀请。')}
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}
