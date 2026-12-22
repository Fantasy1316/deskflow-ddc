import { ArrowLeftRight, ChevronRight, Laptop, Lock, Monitor } from 'lucide-react'
import { Badge, Button, Card } from './ui/primitives'
import { cn } from '../lib/utils'
import type { Snapshot } from '../shared/types'
import {
  deviceName,
  displayMappingValid,
  pictureCommandLabel,
  shortDeviceName,
} from '../shared/workspace'
import { t } from '../i18n'

export interface MonitorTopologyProps {
  state: Snapshot
  busy: boolean
  onSwitch: (target: 'local' | 'peer') => void
  onLockPeer: () => void
  onNavigate: (page: string) => void
  onDetectSource: () => void
  onConfirmSource: () => void
}

function isLaptopDevice(
  platform: string | undefined,
  name: string | undefined,
  hasInternalDisplay?: boolean,
): boolean {
  if (hasInternalDisplay) return true
  const lower = (name ?? '').toLowerCase()
  if (
    /\b(macbook|laptop|notebook|thinkpad|surface|matebook|zenbook|xps|gram|spectre|envy|pavilion|ideapad|yoga|legion|rog|blade|probook|elitebook|latitude|inspiron|vostro|swift|air)\b/.test(
      lower,
    ) ||
    lower.includes('macbook') ||
    lower.includes('laptop') ||
    lower.includes('笔记本')
  ) {
    return true
  }
  if (
    /\b(desktop|imac|mac[\s-]?mini|mac[\s-]?studio|mac[\s-]?pro|workstation|tower|pc)\b/.test(
      lower,
    ) ||
    lower.startsWith('desktop-') ||
    lower.startsWith('win-') ||
    lower.includes('台式')
  ) {
    return false
  }
  return platform === 'darwin'
}

export function MonitorTopology({
  state,
  busy,
  onSwitch,
  onLockPeer,
  onNavigate,
  onDetectSource,
  onConfirmSource,
}: MonitorTopologyProps) {
  const displayOnly = state.config.mode === 'display-only'
  const ready = displayOnly
    ? state.running && displayMappingValid(state.config)
    : state.connected && state.engine === 'ready'
  const disabled = !ready || busy || state.switching || state.displaySource?.kind === 'checking'

  const localDisplayName = shortDeviceName(state.config.deviceName)
  const peerDisplayName = displayOnly
    ? t('另一输入设备')
    : shortDeviceName(state.peer?.name) || t('另一台电脑')

  const localHasInput = !displayOnly && ready && state.activeDeviceId === state.deviceId
  const peerHasInput =
    !displayOnly && ready && !!state.peer?.id && state.activeDeviceId === state.peer.id

  const localHasPicture =
    state.displayStatus === 'commanded' &&
    (displayOnly ? state.displayTarget === 'local' : state.displayDeviceId === state.deviceId)
  const peerHasPicture =
    state.displayStatus === 'commanded' &&
    (displayOnly
      ? state.displayTarget === 'peer'
      : !!state.peer?.id && state.displayDeviceId === state.peer.id)

  const activeName = state.activeDeviceId
    ? deviceName(state, state.activeDeviceId)
    : t('尚未建立键鼠共享')

  const controlLabel = displayOnly
    ? state.switching
      ? t('正在发送输入源指令…')
      : t('仅切换画面 · 键鼠不转移')
    : state.switching
      ? t('正在协调切换…')
      : t('键鼠：{name}', { name: activeName })

  const localActionLabel = displayOnly ? t('切到本机输入') : t('切到本机')
  const peerActionLabel = displayOnly ? t('切到另一输入') : t('切到对端')

  const sourceActionsVisible =
    !displayOnly &&
    state.connected &&
    !!state.peer &&
    state.displaySource?.kind !== 'checking' &&
    state.displaySource?.kind !== 'unknown' &&
    state.displayStatus === 'commanded' &&
    !!state.displayDeviceId
  const sourceActionsDisabled = busy || state.switching || !!state.emergencyStopping

  const monitorName =
    (state.config.displayMethod === 'peer-ddc'
      ? t('由对端代理 DDC')
      : state.config.displayMethod === 'signal'
        ? state.outputDisplays?.find((m) => m.id === state.config.outputId)?.name
        : undefined) ||
    state.monitors.find((m) => m.id === state.config.displayId)?.name ||
    (state.config.displayId ? t('已配置的显示器') : t('等待选择显示器'))

  const picture = pictureCommandLabel(state)
  const videoMode =
    state.config.role === 'host'
      ? state.config.crossScreenVideo
      : (state.sessionLayout?.video ?? 'manual')

  const modeLabel =
    state.config.displayMethod === 'peer-ddc'
      ? t('对端代理 DDC')
      : state.config.displayMethod === 'signal'
        ? 'Signal Switch'
        : 'DDC/CI'

  const localInputBadge =
    state.config.displayMethod === 'peer-ddc'
      ? t('对端代理')
      : state.config.displayMethod === 'signal'
        ? t('自动选源')
        : state.config.localInput != null
          ? t('输入源 {value}', { value: state.config.localInput })
          : t('待配置')

  const peerInputBadge =
    state.config.displayMethod === 'peer-ddc'
      ? t('对端代理')
      : state.config.displayMethod === 'signal'
        ? t('自动选源')
        : state.config.peerInput != null
          ? t('输入源 {value}', { value: state.config.peerInput })
          : t('待配置')

  const clipboardProgress =
    state.clipboardSync?.kind === 'syncing'
      ? Math.max(0, Math.min(100, state.clipboardSync.percent ?? 0))
      : 0

  // Determine physical left/right order from configured layout direction (hostSide)
  const hostSide =
    state.config.role === 'host'
      ? state.config.layoutSide
      : (state.sessionLayout?.hostSide ?? 'off')
  const isHost = state.config.role === 'host'
  const peerOnLeft =
    !displayOnly &&
    ((hostSide === 'left' && !isHost) || (hostSide === 'right' && isHost))

  const localHasInternalDisplay =
    state.cursorDisplays.some((d) => d.internal) ||
    (state.outputDisplays?.some((d) => d.internal) ?? false)
  const localIsLaptop = isLaptopDevice(
    state.platform,
    state.config.deviceName,
    localHasInternalDisplay,
  )
  const peerIsLaptop = isLaptopDevice(state.peer?.platform, state.peer?.name)

  const localNode = {
    key: 'local' as const,
    name: localDisplayName,
    fullName: state.config.deviceName,
    subtitle: `${t('本机')} · ${
      displayOnly
        ? t('仅控制输入源')
        : state.config.role === 'host'
          ? t('提供键鼠')
          : t('接收键鼠')
    }`,
    inputBadge: localInputBadge,
    hasPicture: localHasPicture,
    hasInput: localHasInput,
    online: ready,
    isLaptop: localIsLaptop,
    title: disabled
      ? state.config.deviceName
      : t('点击切换到 {name}', { name: localDisplayName }),
  }

  const peerNode = {
    key: 'peer' as const,
    name: peerDisplayName,
    fullName: displayOnly ? t('另一输入设备') : state.peer?.name || t('另一台电脑'),
    subtitle: displayOnly
      ? t('无需运行对端应用')
      : `${state.connected ? t('已连接') : t('等待连接')} · ${
          state.config.role === 'host' ? t('接收键鼠') : t('提供键鼠')
        }`,
    inputBadge: peerInputBadge,
    hasPicture: peerHasPicture,
    hasInput: peerHasInput,
    online: state.connected,
    isLaptop: peerIsLaptop,
    title: disabled
      ? displayOnly
        ? t('另一输入设备')
        : state.peer?.name || t('另一台电脑')
      : t('点击切换到 {name}', { name: peerDisplayName }),
  }

  const leftNode = peerOnLeft ? peerNode : localNode
  const rightNode = peerOnLeft ? localNode : peerNode

  const renderDeviceNode = (node: typeof localNode | typeof peerNode) => {
    const DeviceIcon = node.isLaptop ? Laptop : Monitor
    return (
      <button
        key={node.key}
        type="button"
        disabled={disabled}
        title={node.title}
        onClick={() => onSwitch(node.key)}
        className={cn(
          'relative flex w-[204px] shrink-0 flex-col items-center justify-center rounded-lg border px-4 py-5 text-center transition-colors disabled:cursor-default',
          !disabled && 'cursor-pointer',
          node.hasPicture || node.hasInput
            ? 'border-foreground bg-card'
            : 'border-border bg-muted/45 hover:border-input hover:bg-card',
        )}
      >
        <span
          className={cn(
            'absolute right-3.5 top-3.5 h-2 w-2 rounded-full',
            node.online ? 'bg-emerald-500' : 'bg-input',
          )}
        />

        <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-secondary text-foreground">
          <DeviceIcon className="h-5 w-5" />
        </div>

        <div className="mt-3 w-full">
          <div className="truncate text-[14px] font-semibold text-foreground" title={node.fullName}>
            {node.name}
          </div>
          <div className="mt-0.5 text-[12px] text-muted-foreground">{node.subtitle}</div>
          <div className="mt-2 flex justify-center">
            <span className="max-w-full truncate rounded-md bg-secondary px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
              {node.inputBadge}
            </span>
          </div>
        </div>

        <div className="mt-2.5 flex min-h-6 flex-wrap items-center justify-center gap-1.5">
          {node.hasPicture && <Badge variant="solid">{t('画面')}</Badge>}
          {node.hasInput && <Badge variant="secondary">{t('键鼠')}</Badge>}
          {!displayOnly && !node.hasPicture && !node.hasInput && (
            <Badge variant="outline">{t('待命')}</Badge>
          )}
        </div>
      </button>
    )
  }

  return (
    <Card className="overflow-hidden">
      {/* Stage — Pure Airy Flat White/Stone */}
      <div className="flex items-stretch justify-center px-6 py-7">
        {/* Left Device Node (follows configured physical layout) */}
        {renderDeviceNode(leftNode)}

        {/* Left Signal Rail — Pure Green Flowing Light Beam when active */}
        <div className="flex min-w-10 max-w-20 flex-1 items-center self-center -mt-3">
          {leftNode.hasPicture ? (
            <div className="relative h-[2px] w-full overflow-hidden bg-border">
              <span
                className="signal-beam-ltr absolute inset-y-0 left-0 w-1/2 rounded-full"
                style={{
                  background:
                    'linear-gradient(90deg, transparent 0%, var(--status-ok) 85%, transparent 100%)',
                }}
              />
            </div>
          ) : (
            <div className="h-0 w-full border-t border-dashed border-input" />
          )}
        </div>

        {/* Center Flat Monitor */}
        <div className="flex w-[276px] shrink-0 flex-col items-center self-center">
          <div className="relative w-full rounded-[10px] border-[1.5px] border-input bg-card p-[4px] pb-[12px]">
            <div className="flex h-[142px] flex-col items-center justify-center gap-2 rounded-[6px] bg-muted/65 px-3 text-center">
              <span className="rounded-full bg-card px-2.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                {modeLabel}
              </span>
              <div
                className="max-w-full truncate text-[15px] font-semibold text-foreground"
                title={monitorName}
              >
                {monitorName}
              </div>
              <div
                className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-card px-3 py-0.5 text-[12px] font-medium text-foreground"
                title={picture}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 shrink-0 rounded-full',
                    state.switching
                      ? 'bg-amber-500'
                      : localHasPicture || peerHasPicture
                        ? 'bg-emerald-500'
                        : 'bg-input',
                  )}
                />
                <span className="truncate">{picture}</span>
              </div>
            </div>
            {/* Centered Power LED */}
            <span
              className={cn(
                'absolute bottom-[3.5px] left-1/2 h-[5px] w-[5px] -translate-x-1/2 rounded-full',
                state.switching ? 'bg-amber-500' : ready ? 'bg-emerald-500' : 'bg-input',
              )}
            />
          </div>
          {/* Flat Stand */}
          <div
            className="h-4 w-7 bg-input"
            style={{ clipPath: 'polygon(16% 0, 84% 0, 100% 100%, 0 100%)' }}
          />
          <div className="h-1 w-20 rounded-full bg-input" />
        </div>

        {/* Right Signal Rail — Pure Green Flowing Light Beam when active */}
        <div className="flex min-w-10 max-w-20 flex-1 items-center self-center -mt-3">
          {rightNode.hasPicture ? (
            <div className="relative h-[2px] w-full overflow-hidden bg-border">
              <span
                className="signal-beam-rtl absolute inset-y-0 left-0 w-1/2 rounded-full"
                style={{
                  background:
                    'linear-gradient(270deg, transparent 0%, var(--status-ok) 85%, transparent 100%)',
                }}
              />
            </div>
          ) : (
            <div className="h-0 w-full border-t border-dashed border-input" />
          )}
        </div>

        {/* Right Device Node (follows configured physical layout) */}
        {renderDeviceNode(rightNode)}
      </div>

      {/* Bottom Action Bar */}
      <div className="flex items-center justify-between gap-4 border-t border-border px-5 py-3.5">
        <div className="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground">
          <span
            className={cn(
              'h-1.5 w-1.5 shrink-0 rounded-full',
              ready ? 'bg-emerald-500' : 'bg-input',
            )}
          />
          <span className="truncate" title={controlLabel}>
            {controlLabel}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {!displayOnly &&
            state.config.role === 'host' &&
            state.peer?.platform === 'win32' &&
            state.peer.lockControl && (
              <Button
                variant="soft"
                size="sm"
                title={t('锁定 {name}', { name: peerDisplayName })}
                disabled={!ready || busy}
                onClick={onLockPeer}
              >
                <Lock className="h-3.5 w-3.5" />
                {t('锁定 Windows')}
              </Button>
            )}
          <Button
            variant={localHasPicture ? 'soft' : 'default'}
            size="sm"
            title={t('切到 {name}', { name: localDisplayName })}
            disabled={disabled}
            onClick={() => onSwitch('local')}
          >
            {localActionLabel}
          </Button>
          <Button
            variant={localHasPicture ? 'default' : 'soft'}
            size="sm"
            title={t('切到 {name}', { name: peerDisplayName })}
            disabled={disabled}
            onClick={() => onSwitch('peer')}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            {peerActionLabel}
          </Button>
        </div>
      </div>

      {/* Clipboard Sync Progress Strip */}
      {state.clipboardSync && (
        <div className="border-t border-border bg-muted/40 px-5 py-2.5 text-[12px]">
          <div className="flex items-center justify-between gap-3">
            <span className="truncate text-foreground">{state.clipboardSync.message}</span>
            {state.clipboardSync.kind === 'syncing' && state.clipboardSync.percent != null && (
              <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
                {clipboardProgress}%
              </span>
            )}
          </div>
          {state.clipboardSync.kind === 'syncing' && (
            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-200"
                style={{ width: `${clipboardProgress}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Minimal Footer Link */}
      <div className="flex items-center justify-between gap-4 border-t border-border px-5 py-2.5 text-[12px] text-muted-foreground">
        <span className="truncate">
          {displayOnly
            ? t('单机 DDC 切屏 · 不启动键鼠共享')
            : !ready
              ? t('控制连接与键鼠引擎就绪后可切换，请先完成配对并开始共享。')
              : videoMode === 'manual'
                ? t('边缘只转移键鼠，画面由快捷键或按钮切换')
                : videoMode === 'keep'
                  ? t('按独立屏幕配置转移键鼠')
                  : t('已启用鼠标跨屏时跟随切换画面')}
        </span>
        <div className="flex shrink-0 items-center gap-3">
          {sourceActionsVisible && state.config.displayMethod !== 'signal' && (
            <button
              type="button"
              disabled={sourceActionsDisabled}
              onClick={onDetectSource}
              className="font-medium text-muted-foreground hover:text-foreground disabled:opacity-45 cursor-pointer"
            >
              {t('重新检测')}
            </button>
          )}
          {sourceActionsVisible && (
            <button
              type="button"
              disabled={sourceActionsDisabled}
              onClick={onConfirmSource}
              className="font-medium text-muted-foreground hover:text-foreground disabled:opacity-45 cursor-pointer"
            >
              {t('确认画面')}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('display')}
            className="inline-flex items-center gap-0.5 font-medium text-foreground hover:underline cursor-pointer"
          >
            {t('显示器配置')}
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </Card>
  )
}
