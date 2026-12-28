import { useState } from 'react'
import {
  Check,
  ChevronRight,
  Clipboard,
  Keyboard,
  MousePointer2,
  RefreshCw,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { Badge, Button, Card, HelpTip, Kbd, Slider } from './ui/primitives'
import { MonitorTopology } from './MonitorTopology'
import { DisplaySourcePicker } from './DisplaySourcePicker'
import type { Action, Snapshot } from '../shared/types'
import { shortDeviceName } from '../shared/workspace'
import { translateRuntimeMessage } from '../i18n/runtime-messages'
import {
  dismissPeerDdcUpgrade,
  getDismissedPeerDdcPeers,
  hasPeerDdcInactiveFailure,
  shouldRecommendPeerDdcUpgrade,
  type SwitchDisplayMethodResult,
} from '../shared/display-guidance'
import { t } from '../i18n'
import { cn } from '../lib/utils'

export interface DashboardPageProps {
  state: Snapshot
  busy: boolean
  switchingMethod?: boolean
  displayConfigured: boolean
  failureMessage?: string | null
  switchDisplayMethod?: (target: 'peer-ddc' | 'signal') => Promise<SwitchDisplayMethodResult>
  onAction: (action: Action) => void
  onNavigate: (page: string) => void
  onOpenDisplayPreset: (method: 'signal' | 'peer-ddc') => void
  onSwitch: (target: 'local' | 'peer') => void
  onLockPeer: () => void
}

function getLatencySignal(connected: boolean, ms: number | null | undefined) {
  if (!connected || ms == null || ms <= 0) {
    return { level: 0, barClass: 'bg-secondary', label: t('未连接') }
  }
  if (ms <= 15) return { level: 5, barClass: 'bg-emerald-500', label: t('极佳') }
  if (ms <= 40) return { level: 4, barClass: 'bg-emerald-500', label: t('良好') }
  if (ms <= 80) return { level: 3, barClass: 'bg-amber-500', label: t('一般') }
  if (ms <= 150) return { level: 2, barClass: 'bg-amber-500', label: t('偏高') }
  return { level: 1, barClass: 'bg-red-500', label: t('较差') }
}

function formatLogTime(value: string) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(value))
  } catch {
    return ''
  }
}

export function DashboardPage({
  state,
  busy,
  switchingMethod,
  displayConfigured,
  failureMessage,
  switchDisplayMethod,
  onAction,
  onNavigate,
  onOpenDisplayPreset,
  onSwitch,
  onLockPeer,
}: DashboardPageProps) {
  const [dismissedPeers, setDismissedPeers] = useState<string[]>(() => getDismissedPeerDdcPeers())
  const [sourcePickerOpen, setSourcePickerOpen] = useState(false)
  const [volumeDraft, setVolumeDraft] = useState<number | null>(null)

  const showPeerDdcUpgrade = shouldRecommendPeerDdcUpgrade(state, dismissedPeers)
  const showPeerDdcRevert = hasPeerDdcInactiveFailure(state, failureMessage)
  const peerLabel = shortDeviceName(state.peer?.name) || t('另一台电脑')
  const displayOnly = state.config.mode === 'display-only'
  const ready = displayOnly ? state.running : state.engine === 'ready' && state.connected

  function ignoreUpgrade() {
    const peerId = state.peer?.id
    if (!peerId) return
    setDismissedPeers(dismissPeerDdcUpgrade(peerId))
  }

  async function upgradeToPeerDdc() {
    if (!switchDisplayMethod) return
    await switchDisplayMethod('peer-ddc')
  }

  async function revertToAutoSwitch() {
    const peerId = state.peer?.id
    if (peerId) setDismissedPeers(dismissPeerDdcUpgrade(peerId))
    if (!switchDisplayMethod) {
      onOpenDisplayPreset('signal')
      return
    }
    const result = await switchDisplayMethod('signal')
    if (result.needsDisplaySetup) onOpenDisplayPreset('signal')
  }

  const steps = displayOnly
    ? [
        {
          title: t('配置显示器'),
          text: t('保存两个输入源，测试往返切换'),
          done: displayConfigured,
          page: 'display',
        },
        {
          title: t('设置切换快捷键'),
          text: t('配置本机快捷键，无需配对'),
          done: false,
          page: 'sharing',
        },
      ]
    : [
        {
          title: t('配置显示器'),
          text: t('选择外接屏，测试两台电脑的输入源'),
          done: displayConfigured,
          page: 'display',
        },
        {
          title: t('配对设备'),
          text: t('指定键鼠提供端，建立局域网连接'),
          done: state.connected,
          page: 'pairing',
        },
        {
          title: t('检查共享设置'),
          text: t('查看快捷键与鼠标跨屏方式'),
          done: ready,
          page: 'sharing',
        },
      ]

  const shortcut = state.config.shortcut
    .replace('control', 'Ctrl')
    .replace('alt', 'Alt')
    .replace('shift', 'Shift')
    .split('+')

  const recentLogs = state.logs.slice(0, 3)

  const methodLabel =
    state.config.displayMethod === 'peer-ddc'
      ? t('对端代理 DDC')
      : state.config.displayMethod === 'signal'
        ? 'Signal Switch'
        : 'DDC/CI'

  const side =
    state.config.role === 'host'
      ? state.config.layoutSide
      : (state.sessionLayout?.hostSide ?? 'off')
  const layoutSummary =
    side === 'off'
      ? t('仅快捷键切换')
      : t('{side}边缘跨屏', {
          side:
            side === 'left'
              ? t('左侧')
              : side === 'right'
                ? t('右侧')
                : side === 'top'
                  ? t('上方')
                  : t('下方'),
        })

  const modMap =
    state.config.role === 'host'
      ? state.config.modifierMapping
      : (state.peer?.modifierMapping ?? 'original')
  const modifierSummary = modMap === 'common' ? 'Cmd ↔ Ctrl' : t('保持原始按键')

  const rttMs = state.connected && state.controlRttMs != null && state.controlRttMs > 0 ? state.controlRttMs : null
  const latencySignal = getLatencySignal(state.connected, rttMs)
  const peerAddress = state.connection?.address || state.config.peerAddress || ''

  return (
    <div className="space-y-4">
      {displayOnly && (
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <div className="text-[15px] font-semibold text-foreground">{t('仅切换显示器')}</div>
            <p className="mt-1 text-[12px] text-muted-foreground">
              {t('无需局域网，无需配对；只切换画面，键鼠保持原样。请先验证两个方向都能切换。')}
            </p>
          </div>
          {!state.running ? (
            <Button
              size="sm"
              disabled={busy || !displayConfigured || state.preview}
              onClick={() => onAction({ type: 'start' })}
            >
              {t('启用显示器切换')}
            </Button>
          ) : (
            <Button
              variant="soft"
              size="sm"
              disabled={busy}
              onClick={() => onAction({ type: 'stop' })}
            >
              {t('停用显示器切换')}
            </Button>
          )}
        </Card>
      )}

      {state.config.displayMethod === 'ddc' &&
        Boolean(state.config.displayId) &&
        state.monitors.length > 0 &&
        (() => {
          const bound = state.monitors.find((m) => m.id === state.config.displayId)
          return (
            !bound ||
            (Boolean(state.config.displayIdentity) &&
              Boolean(bound.identity) &&
              bound.identity !== state.config.displayIdentity)
          )
        })() && (
          <Card className="flex flex-wrap items-center justify-between gap-4 p-4" role="alert">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
                <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                <span>{t('已保存的显示器未在当前设备中检测到')}</span>
              </div>
              <p className="text-[12px] leading-relaxed text-muted-foreground">
                {t('换线、换扩展坞或更换接口后显示器标识可能变化，请重新绑定显示器或改用对端代理 DDC。')}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button size="xs" onClick={() => onNavigate('display')}>
                {t('重新绑定显示器')}
              </Button>
              {!displayOnly && state.connected && state.peerDisplayMethod === 'ddc' && (
                <Button
                  variant="soft"
                  size="xs"
                  disabled={busy || switchingMethod}
                  onClick={upgradeToPeerDdc}
                >
                  {t('改用对端代理 DDC')}
                </Button>
              )}
            </div>
          </Card>
        )}

      {showPeerDdcUpgrade && (
        <Card className="flex flex-wrap items-center justify-between gap-4 p-4" role="status">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-[13px] font-semibold text-foreground">
              {t('可升级为「由对端代理 DDC 切屏」')}
            </div>
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              {t(
                '检测到对端（{peerName}）已启用 DDC/CI 切屏。改为「由对端代理 DDC 切屏」可缩短切屏黑屏时间并避免窗口重排。',
                { peerName: peerLabel },
              )}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              size="xs"
              disabled={busy || switchingMethod}
              onClick={upgradeToPeerDdc}
            >
              {switchingMethod ? t('正在切换并重连…') : t('一键切换并重连')}
            </Button>
            <Button
              variant="soft"
              size="xs"
              disabled={busy || switchingMethod}
              onClick={ignoreUpgrade}
            >
              {t('暂不切换')}
            </Button>
          </div>
        </Card>
      )}

      {!showPeerDdcUpgrade && showPeerDdcRevert && (
        <Card
          className="flex flex-wrap items-center justify-between gap-4 p-4"
          role="alert"
        >
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
              <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
              <span>{t('代理 DDC 切屏未生效？可一键改回 Signal Switch')}</span>
            </div>
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              {t(
                '检测到代理 DDC 从非活动口切屏失败或显示器回弹到原画面，当前显示器可能不支持非活动口 DDC。你可以直接改回「Signal Switch 信号切屏」。',
              )}
            </p>
          </div>
          <Button
            size="xs"
            disabled={busy || switchingMethod}
            onClick={revertToAutoSwitch}
          >
            {switchingMethod ? t('正在切换并重连…') : t('改回 Signal Switch 信号切屏')}
          </Button>
        </Card>
      )}

      <MonitorTopology
        state={state}
        busy={busy}
        onSwitch={onSwitch}
        onLockPeer={onLockPeer}
        onNavigate={onNavigate}
        onDetectSource={() => onAction({ type: 'detectDisplaySource' })}
        onConfirmSource={() => setSourcePickerOpen((v) => !v)}
      />

      <DisplaySourcePicker
        state={state}
        busy={busy}
        expanded={sourcePickerOpen}
        onExpandedChange={setSourcePickerOpen}
        onAction={onAction}
      />

      {!ready && (
        <Card className="p-5" aria-labelledby="setup-title">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="setup-title" className="text-[15px] font-semibold text-foreground">
              {state.running ? t('连接准备') : t('开始使用')}
            </h2>
            <span className="text-[12px] text-muted-foreground">
              {displayOnly
                ? t('完成配置后，点击上方启用显示器切换')
                : t('完成配置后，在设备页开始共享')}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            {steps.map((step, index) => (
              <button
                key={step.page}
                type="button"
                onClick={() => onNavigate(step.page)}
                className="flex items-center gap-3 rounded-lg border border-border bg-muted/45 px-3.5 py-3 text-left transition-colors hover:border-input hover:bg-card cursor-pointer"
              >
                <span
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold',
                    step.done
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-secondary text-foreground',
                  )}
                >
                  {step.done ? <Check className="h-3.5 w-3.5" /> : index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold text-foreground">
                    {step.title}
                  </div>
                  <div className="mt-0.5 truncate text-[12px] text-muted-foreground">
                    {step.done
                      ? step.page === 'display'
                        ? t('映射已保存 · 画面需实测')
                        : t('已就绪')
                      : t('前往配置')}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* 2-Column Bento: Left 2x2 Quick Controls + Right LAN Link & Logs */}
      {!displayOnly && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          {/* Left: 2x2 Quick Controls */}
          <Card className="min-w-0 overflow-hidden p-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[15px] font-semibold text-foreground">{t('快捷控制')}</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('sharing')}
                className={cn(
                  'flex items-center justify-between rounded-lg border px-3.5 py-3 text-left transition-colors cursor-pointer',
                  state.config.clipboard
                    ? 'border-border bg-card hover:border-input'
                    : 'border-border bg-muted/45 hover:border-input hover:bg-card',
                )}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[14px] font-medium text-foreground">
                    {state.config.clipboard && (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                    )}
                    <span className="truncate">{t('跨端剪贴板')}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[12px] text-muted-foreground">
                    {state.config.clipboard ? t('含文件复制粘贴') : t('已关闭')}
                  </div>
                </div>
                <Clipboard className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('pointer')}
                className={cn(
                  'flex items-center justify-between rounded-lg border px-3.5 py-3 text-left transition-colors cursor-pointer',
                  side !== 'off'
                    ? 'border-border bg-card hover:border-input'
                    : 'border-border bg-muted/45 hover:border-input hover:bg-card',
                )}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[14px] font-medium text-foreground">
                    {side !== 'off' && (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                    )}
                    <span className="truncate">{t('边缘鼠标跨屏')}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[12px] text-muted-foreground">
                    {layoutSummary}
                  </div>
                </div>
                <MousePointer2 className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('pointer')}
                className={cn(
                  'flex items-center justify-between rounded-lg border px-3.5 py-3 text-left transition-colors cursor-pointer',
                  modMap === 'common'
                    ? 'border-border bg-card hover:border-input'
                    : 'border-border bg-muted/45 hover:border-input hover:bg-card',
                )}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[14px] font-medium text-foreground">
                    {modMap === 'common' && (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                    )}
                    <span className="truncate">{t('修饰键映射')}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[12px] text-muted-foreground">
                    {modifierSummary}
                  </div>
                </div>
                <Keyboard className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>

              <button
                type="button"
                onClick={() => setSourcePickerOpen((v) => !v)}
                className="flex items-center justify-between rounded-lg border border-border bg-muted/45 px-3.5 py-3 text-left transition-colors hover:border-input hover:bg-card cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-medium text-foreground">
                    {t('校正画面来源')}
                  </div>
                  <div className="mt-0.5 truncate text-[12px] text-muted-foreground">
                    {methodLabel}
                  </div>
                </div>
                <RefreshCw className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            </div>
          </Card>

          {/* Right: Live LAN Link Telemetry & Recent Logs */}
          <Card className="flex min-w-0 flex-col justify-between overflow-hidden p-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[15px] font-semibold text-foreground">{t('局域网链路')}</span>
              <button
                type="button"
                onClick={() => onNavigate('logs')}
                className="text-[12px] font-medium text-muted-foreground hover:text-foreground cursor-pointer"
              >
                {t('诊断日志')}
              </button>
            </div>

            <div className="flex items-end justify-between gap-3 pb-3.5">
              <div className="min-w-0">
                <div className="flex items-baseline gap-1 font-mono text-[24px] font-semibold leading-none tracking-tight text-foreground tabular-nums">
                  <span>{rttMs != null ? rttMs : '--'}</span>
                  <span className="text-[12px] font-medium text-muted-foreground">ms</span>
                </div>
                <div className="mt-1.5 truncate text-[12px] text-muted-foreground">
                  {state.connected
                    ? `${peerLabel}${peerAddress ? ` · ${peerAddress}` : ''} · TLS 1.3`
                    : t('等待与对端建立加密连接')}
                </div>
              </div>
              <div
                className="mb-[3px] flex h-6 shrink-0 items-end gap-1"
                title={rttMs != null ? `${latencySignal.label} · ${rttMs} ms` : latencySignal.label}
                aria-label={latencySignal.label}
              >
                {[28, 46, 64, 82, 100].map((h, i) => (
                  <span
                    key={i}
                    className={cn(
                      'w-1.5 rounded-sm transition-colors duration-300',
                      i < latencySignal.level ? latencySignal.barClass : 'bg-secondary',
                    )}
                    style={{ height: `${h}%` }}
                  />
                ))}
              </div>
            </div>

            <div className="min-w-0 space-y-2 border-t border-border pt-3 text-[12px]">
              {recentLogs.length > 0 ? (
                recentLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex min-w-0 items-center justify-between gap-3 text-muted-foreground"
                  >
                    <span className="min-w-0 flex-1 truncate" title={translateRuntimeMessage(log.message)}>
                      {translateRuntimeMessage(log.message)}
                    </span>
                    <time className="shrink-0 font-mono" dateTime={log.time}>
                      {formatLogTime(log.time)}
                    </time>
                  </div>
                ))
              ) : (
                <div className="text-muted-foreground">{t('暂无运行记录')}</div>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Cross-Device Audio Forwarding Bar */}
      {!displayOnly && (
        <Card className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors',
                state.audio?.mode && state.audio.mode !== 'off'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-secondary text-foreground',
              )}
            >
              {state.audio?.muted ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[14px] font-medium text-foreground">
                <span>{t('跨设备音频转发')}</span>
                {state.audio?.mode === 'receiving' && (
                  <Badge>
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    {t('接收中 · 48 kHz')}
                  </Badge>
                )}
                {state.audio?.mode === 'sending' && (
                  <Badge>
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    {t('发送中 · 48 kHz')}
                  </Badge>
                )}
              </div>
              <div className="mt-0.5 truncate text-[12px] text-muted-foreground">
                {state.audio?.error
                  ? state.audio.error
                  : state.audio?.mode === 'receiving'
                    ? t('正在通过本机默认音频设备播放对端声音')
                    : state.audio?.mode === 'sending'
                      ? t('正在将本机系统声音低延迟转发至对端播放')
                      : t('无需虚拟声卡，低延迟局域网加密转发系统声音')}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {state.audio?.mode === 'receiving' && (
              <>
                <Button
                  variant="ghost"
                  size="xs"
                  aria-label={state.audio.muted ? t('取消静音') : t('静音')}
                  onClick={() =>
                    onAction({ type: 'audioSetMuted', muted: !state.audio?.muted })
                  }
                >
                  {state.audio.muted ? (
                    <VolumeX className="h-3.5 w-3.5" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                </Button>
                <Slider
                  min={0}
                  max={100}
                  step={1}
                  value={[state.audio.muted ? 0 : (volumeDraft ?? state.audio.volume)]}
                  aria-label={t('转发音量')}
                  onValueChange={([next]) => {
                    if (next == null) return
                    setVolumeDraft(next)
                    if (state.audio?.muted && next > 0) {
                      onAction({ type: 'audioSetMuted', muted: false })
                    }
                    onAction({ type: 'audioSetVolume', volume: next })
                  }}
                  onValueCommit={([next]) => {
                    setVolumeDraft(null)
                    if (next != null) {
                      onAction({ type: 'audioSetVolume', volume: next })
                    }
                  }}
                  className="w-24"
                />
                <span className="w-8 text-right font-mono text-[11px] text-muted-foreground tabular-nums">
                  {state.audio.muted ? '0%' : `${volumeDraft ?? state.audio.volume}%`}
                </span>
                <Button
                  variant="soft"
                  size="xs"
                  disabled={busy}
                  onClick={() => onAction({ type: 'audioStop' })}
                >
                  {t('停止音频')}
                </Button>
              </>
            )}
            {state.audio?.mode === 'sending' && (
              <Button
                variant="soft"
                size="xs"
                disabled={busy}
                onClick={() => onAction({ type: 'audioStop' })}
              >
                {t('停止音频')}
              </Button>
            )}
            {(!state.audio || state.audio.mode === 'off') && (
              <>
                <Button
                  variant="soft"
                  size="xs"
                  disabled={
                    busy ||
                    !state.connected ||
                    !state.audio?.peerSupported ||
                    state.audio?.peerCaptureSupported === false ||
                    state.audio?.playbackSupported === false
                  }
                  title={
                    !state.connected
                      ? t('连接对端后可用')
                      : state.audio?.peerCaptureSupported === false
                        ? t('对端系统暂不支持音频采集')
                        : undefined
                  }
                  onClick={() => onAction({ type: 'audioStartReceive' })}
                >
                  {t('接收对端声音')}
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  disabled={
                    busy ||
                    !state.connected ||
                    !state.audio?.peerSupported ||
                    state.audio?.captureSupported === false
                  }
                  title={
                    !state.connected
                      ? t('连接对端后可用')
                      : state.audio?.captureSupported === false
                        ? t('本机系统暂不支持音频采集（macOS 需 14.2+）')
                        : undefined
                  }
                  onClick={() => onAction({ type: 'audioStartSend' })}
                >
                  {t('发送本机声音')}
                </Button>
              </>
            )}
          </div>
        </Card>
      )}

      {/* Full-width Shortcut Row */}
      <Card
        onClick={() => onNavigate('sharing')}
        className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:border-input cursor-pointer"
      >
        <div
          className="flex items-center gap-2 text-[14px] font-medium text-foreground"
          onClick={(e) => e.stopPropagation()}
        >
          <Keyboard className="h-4 w-4 text-muted-foreground" />
          <button
            type="button"
            onClick={() => onNavigate('sharing')}
            className="cursor-pointer text-left"
          >
            {displayOnly || state.config.role === 'host'
              ? t('切换快捷键')
              : t('快捷键由键鼠提供端设置')}
          </button>
          {!displayOnly && (
            <HelpTip label={t('快捷键说明')}>
              <p>
                {t(
                  'Mac 上 Alt 对应 Option；F 功能键可能需要同时按 Fn。异常时可尝试 Ctrl + Alt + Esc 恢复键鼠。',
                )}
              </p>
            </HelpTip>
          )}
        </div>
        {(displayOnly || state.config.role === 'host') && (
          <div className="flex items-center gap-1.5">
            {shortcut.map((k) => (
              <Kbd key={k}>{k}</Kbd>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
