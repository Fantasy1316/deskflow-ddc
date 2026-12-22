import { useEffect } from 'react'
import { Loader2 } from 'lucide-react'
import { Button, Card } from './ui/primitives'
import type { Action, Snapshot } from '../shared/types'
import { t } from '../i18n'
import { cn } from '../lib/utils'

export interface DisplaySourcePickerProps {
  state: Snapshot
  busy: boolean
  expanded: boolean
  onExpandedChange: (value: boolean) => void
  onAction: (action: Action) => void
}

export function DisplaySourcePicker({
  state,
  busy,
  expanded,
  onExpandedChange,
  onAction,
}: DisplaySourcePickerProps) {
  const checking = state.displaySource?.kind === 'checking'
  const unknown =
    state.displaySource?.kind === 'unknown' ||
    state.displayStatus !== 'commanded' ||
    !state.displayDeviceId
  const visible =
    state.config.mode === 'sharing' && state.connected && !!state.peer && (checking || unknown || expanded)
  const disabled = busy || state.switching || !!state.emergencyStopping || checking
  const reason = state.displaySource?.kind === 'unknown' ? state.displaySource.reason : ''

  const confirmedKey =
    state.displaySource?.kind === 'ddc' || state.displaySource?.kind === 'manual'
      ? `${state.displaySource.kind}:${state.displaySource.device}`
      : null

  useEffect(() => {
    if (confirmedKey) onExpandedChange(false)
  }, [confirmedKey, onExpandedChange])

  if (!visible) return null

  return (
    <Card
      className={cn(
        'overflow-hidden px-5 py-3.5 text-[12px]',
        reason ? 'flex flex-col gap-3' : 'flex items-center justify-between gap-4',
      )}
    >
      {checking ? (
        <span role="status" className="inline-flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-foreground" />
          <span>{t('正在读取共用显示器当前输入源…')}</span>
        </span>
      ) : (
        <>
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              {unknown && <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />}
              <span>{t('共用显示器现在显示哪台电脑？')}</span>
            </div>
            {reason && <p className="leading-relaxed text-muted-foreground">{reason}</p>}
            <p className={cn('text-muted-foreground', !reason && 'truncate')}>
              {t('按实际画面选择；仅更新来源记录，不切屏、不转移键鼠。')}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              variant="soft"
              size="xs"
              disabled={disabled}
              className="max-w-[160px]"
              title={t('当前显示本机：{name}', { name: state.config.deviceName })}
              onClick={() => onAction({ type: 'confirmDisplaySource', target: 'local' })}
            >
              <span className="truncate">
                {t('本机：{name}', { name: state.config.deviceName })}
              </span>
            </Button>
            <Button
              variant="soft"
              size="xs"
              disabled={disabled}
              className="max-w-[160px]"
              title={t('当前显示另一台：{name}', { name: state.peer!.name })}
              onClick={() => onAction({ type: 'confirmDisplaySource', target: 'peer' })}
            >
              <span className="truncate">
                {t('另一台：{name}', { name: state.peer!.name })}
              </span>
            </Button>
            {state.config.displayMethod !== 'signal' && (
              <Button
                variant="ghost"
                size="xs"
                disabled={disabled}
                onClick={() => onAction({ type: 'detectDisplaySource' })}
              >
                {t('重新检测')}
              </Button>
            )}
            {!unknown && (
              <Button variant="ghost" size="xs" onClick={() => onExpandedChange(false)}>
                {t('取消')}
              </Button>
            )}
          </div>
        </>
      )}
    </Card>
  )
}
