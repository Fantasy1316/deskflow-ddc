import { CheckCircle2 } from 'lucide-react'
import { Button, Card } from './ui/primitives'
import { deviceName } from '../shared/workspace'
import { progressSteps, stageLabels } from '../shared/switch-progress'
import { t } from '../i18n'
import type { Action, Snapshot } from '../shared/types'
import { cn } from '../lib/utils'

export interface OutputRecoveryProps {
  state: Snapshot
  busy: boolean
  emergencyBusy?: boolean
  onAction: (action: Action) => void
}

export function OutputRecovery({
  state,
  busy,
  emergencyBusy,
  onAction,
}: OutputRecoveryProps) {
  const completed = state.outputSwitch
  const recovering = !!(emergencyBusy || state.emergencyStopping)
  const stage = recovering ? 'restoring-outputs' : state.switchProgress?.stage
  const steps = stage
    ? progressSteps(
        stage,
        state.config.displayMethod === 'signal' || state.peerDisplayMethod === 'signal',
      )
    : []
  const disabled = busy || state.switching || !state.connected || state.engine !== 'ready'
  const target = completed?.target === state.deviceId ? 'local' : 'peer'
  const failed = !!completed && state.displayStatus === 'uncertain'

  if (stage) {
    const activeIndex = steps.indexOf(stage)
    return (
      <Card className="p-4" role="status" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="text-[14px] font-semibold text-foreground">
            {recovering
              ? t('正在停止共享并恢复输出…')
              : t('{stage}…', { stage: t(stageLabels[stage]) })}
          </strong>
          {(state.running || state.switching || recovering) && (
            <Button
              variant="soft"
              size="xs"
              disabled={recovering}
              onClick={() => onAction({ type: 'emergencyStop' })}
            >
              {recovering ? t('正在恢复…') : t('停止共享并恢复输出')}
            </Button>
          )}
        </div>
        {!recovering ? (
          <ol className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[12px]" aria-label={t('切换进度')}>
            {steps.map((step, index) => {
              const current = step === stage
              const done = index < activeIndex
              return (
                <li
                  key={step}
                  aria-current={current ? 'step' : undefined}
                  className={cn(
                    'flex items-center gap-1.5',
                    current
                      ? 'font-semibold text-foreground'
                      : done
                        ? 'text-foreground'
                        : 'text-muted-foreground',
                  )}
                >
                  <span
                    className={cn(
                      'inline-flex h-5 w-5 items-center justify-center rounded-full border text-[11px]',
                      current
                        ? 'border-foreground bg-primary text-primary-foreground'
                        : done
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                          : 'border-border',
                    )}
                  >
                    {done ? '✓' : index + 1}
                  </span>
                  {t(stageLabels[step])}
                </li>
              )
            })}
          </ol>
        ) : (
          <p className="mt-2 text-[12px] text-muted-foreground">
            {t('正在停止共享并恢复输出，请稍候；当前系统显示操作结束后会继续恢复。')}
          </p>
        )}
      </Card>
    )
  }

  if (state.localOutputRecoveryPending) {
    return (
      <Card className="p-4 space-y-2" role="status" aria-live="polite">
        <div className="flex items-center gap-2 text-[14px] font-semibold text-foreground">
          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
          <span>{t('本机显示输出尚未恢复')}</span>
        </div>
        <p className="text-[12px] leading-relaxed text-muted-foreground">
          {state.running
            ? t('将停止共享并重试恢复本机输出。')
            : t('共享已停止，仍可重试恢复本机输出。')}
          {t('无需连接另一台电脑；若画面仍未显示，请使用显示器实体按键检查输入。')}
        </p>
        <Button
          variant="soft"
          size="xs"
          disabled={busy || state.switching || recovering}
          onClick={() => onAction({ type: 'stop' })}
        >
          {t('恢复本机显示输出')}
        </Button>
      </Card>
    )
  }

  if (completed) {
    return (
      <Card
        className={cn('px-4 py-3 text-[12px]', failed && 'space-y-2 py-4')}
        role="status"
      >
        {failed && (
          <div>
            <div className="flex items-center gap-2 text-[14px] font-semibold text-foreground">
              <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
              <span>{t('输出恢复尚未完成')}</span>
            </div>
            <p className="mt-1 text-muted-foreground">
              {t('部分输出未能恢复，请重试恢复输出，或使用显示器实体按键检查画面。')}
            </p>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {!failed && (
            <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              <span className="truncate" title={deviceName(state, completed.target)}>
                {t('最近切换至 {name}', { name: deviceName(state, completed.target) })}
              </span>
            </span>
          )}
          <div className="flex items-center gap-2">
            <Button
              variant="soft"
              size="xs"
              disabled={disabled}
              onClick={() => onAction({ type: 'switch', target })}
            >
              {t('重试切换')}
            </Button>
            <Button
              variant="ghost"
              size="xs"
              disabled={busy || state.switching || !state.connected}
              onClick={() => onAction({ type: 'restoreOutput', token: completed.token })}
            >
              {t('恢复输出')}
            </Button>
          </div>
        </div>
      </Card>
    )
  }

  return null
}
