import { useEffect, useState } from 'react'
import { Check, Copy, Keyboard, Link2, MousePointer2, RefreshCw, ShieldCheck, Wifi } from 'lucide-react'
import { z } from 'zod'
import { Badge, Button, Card, SettingRow } from './ui/primitives'
import { useConfigDraft } from '../hooks/useConfigDraft'
import { canStartSharing, formatShortPin } from '../shared/pairing'
import { platformLabel } from '../shared/workspace'
import type { Action, Config, DiscoveredDevice, Snapshot } from '../shared/types'
import { t } from '../i18n'
import { cn } from '../lib/utils'

export interface PairingPageProps {
  state: Snapshot
  busy: boolean
  connect: (config: Config, pairingCode?: string) => Promise<boolean>
  onAction: (action: Action) => void
}

export function PairingPage({ state, busy, connect, onAction }: PairingPageProps) {
  const { draft, patch, value, dirty } = useConfigDraft(state.config)
  const [pairingCode, setPairingCode] = useState('')
  const [showCode, setShowCode] = useState(false)
  const [copiedHost, setCopiedHost] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  async function copyHostname() {
    if (!state.hostname) return
    try {
      await navigator.clipboard.writeText(state.hostname)
      setCopiedHost(true)
      setTimeout(() => setCopiedHost(false), 1600)
    } catch {
      // Ignore clipboard permission errors
    }
  }

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const shortPinFormatted = formatShortPin(state.shortPairingCode)
  const shortPinSecondsLeft = state.shortPairingExpiresAt
    ? Math.max(0, Math.ceil((state.shortPairingExpiresAt - now) / 1000))
    : 0
  const shortPinCountdown =
    shortPinSecondsLeft <= 0
      ? t('已过期')
      : t('{time} 后过期', {
          time: `${Math.floor(shortPinSecondsLeft / 60)}:${String(shortPinSecondsLeft % 60).padStart(2, '0')}`,
        })

  const locked = busy || state.running
  const canStart = canStartSharing({ ...state, config: value() }, pairingCode)

  const fallbackText = (draft.fallbackIps ?? []).join(', ')
  function updateFallbackText(text: string) {
    patch({ fallbackIps: text.split(/[,，;；\s]+/).filter(Boolean) })
  }

  function chooseDevice(device: DiscoveredDevice) {
    patch({
      peerAddress: device.hostname,
      controlPort: device.port,
      fallbackIps: [...device.addresses],
    })
  }

  const valid =
    draft.deviceName.trim().length > 0 &&
    draft.controlPort !== draft.deskflowPort &&
    z
      .array(z.string().ip())
      .max(8)
      .safeParse(draft.fallbackIps ?? []).success

  async function connectDevices() {
    if (busy || state.running || !valid || !canStart) return
    const ok = await connect(value(), draft.role === 'client' ? pairingCode.trim() : undefined)
    if (ok) setPairingCode('')
  }

  const pinDigits = (state.preview ? '482917' : shortPinFormatted.replace(/\s+/g, '')).split('')

  return (
    <div className="space-y-4">
      {state.running && (
        <Card className="flex items-center px-5 py-3 text-[13px] text-muted-foreground">
          <span>{t('修改配置前，请先停止共享。')}</span>
        </Card>
      )}

      {/* Role Cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {(
          [
            {
              id: 'host',
              title: t('连接在这台电脑'),
              desc: t('本机提供键鼠，另一台接收控制'),
              icon: Keyboard,
            },
            {
              id: 'client',
              title: t('连接在另一台电脑'),
              desc: t('本机接收另一台电脑的键鼠控制'),
              icon: MousePointer2,
            },
          ] as const
        ).map((item) => {
          const active = draft.role === item.id
          const Icon = item.icon
          return (
            <button
              key={item.id}
              type="button"
              disabled={locked}
              onClick={() => patch({ role: item.id })}
              className={cn(
                'flex items-center gap-3.5 rounded-lg border p-4 text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
                active
                  ? 'border-foreground bg-card'
                  : 'border-border bg-card hover:border-input',
              )}
            >
              <div
                className={cn(
                  'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
                  active ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground',
                )}
              >
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[14px] font-semibold text-foreground">{item.title}</div>
                <div className="mt-0.5 text-[12px] text-muted-foreground">{item.desc}</div>
              </div>
            </button>
          )
        })}
      </div>

      {/* Identity & Device Name */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!locked && valid && dirty) onAction({ type: 'save', config: value() })
        }}
      >
        <Card>
          <SettingRow title={t('设备名称')}>
            <div className="flex items-center gap-2">
              <input
                value={draft.deviceName}
                maxLength={48}
                disabled={locked}
                required
                placeholder={t('例如：工作电脑')}
                onChange={(e) => patch({ deviceName: e.target.value })}
                className="h-8.5 w-[224px] rounded-lg border border-border bg-muted/70 px-3 text-[13px] font-medium text-foreground focus:border-foreground focus:outline-none disabled:opacity-50"
              />
              {dirty && (
                <Button type="submit" size="sm" disabled={locked || !valid}>
                  {t('保存设备设置')}
                </Button>
              )}
            </div>
          </SettingRow>
        </Card>
      </form>

      {/* Host or Client Pairing Card */}
      <Card>
        {draft.role === 'host' ? (
          <div className="grid grid-cols-1 gap-4 border-b border-border p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            {/* Left Sub-Card: Hostname, Fallback IPs & Ports */}
            <div className="flex min-w-0 flex-col justify-between gap-4 rounded-lg border border-border bg-muted/45 p-4">
              <div className="min-w-0 space-y-3.5">
                <div className="min-w-0 space-y-1">
                  <div className="text-[12px] font-medium text-muted-foreground">
                    {t('本机主机名')}
                  </div>
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      title={state.hostname || undefined}
                      className="copyable-text min-w-0 flex-1 truncate font-mono text-[13px] font-semibold text-foreground"
                    >
                      {state.hostname || t('暂未获取')}
                    </span>
                    <Button
                      type="button"
                      variant="soft"
                      size="xs"
                      disabled={!state.hostname}
                      onClick={() => void copyHostname()}
                      className="shrink-0"
                    >
                      {copiedHost ? (
                        <Check className="h-3 w-3 text-emerald-500" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedHost ? t('已复制') : t('复制')}
                    </Button>
                  </div>
                </div>

                <div className="min-w-0 space-y-1">
                  <div className="text-[12px] font-medium text-muted-foreground">
                    {t('备用 IP')}
                  </div>
                  <div
                    title={state.addresses.join(' / ') || undefined}
                    className="copyable-text truncate font-mono text-[13px] font-medium text-foreground"
                  >
                    {state.addresses.join(' / ') || t('暂未获取')}
                  </div>
                </div>
              </div>

              <div className="border-t border-border pt-2.5 font-mono text-[12px] text-muted-foreground">
                {t('控制端口 {controlPort} · 键鼠端口 {deskflowPort}', {
                  controlPort: state.config.controlPort,
                  deskflowPort: state.config.deskflowPort,
                })}
              </div>
            </div>

            {/* Right Sub-Card: 6-digit Short PIN & Legacy Key */}
            <div className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-muted/45 p-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-muted-foreground">
                    {t('6 位短配对码（推荐）')}
                  </span>
                  {!state.preview && <Badge variant="outline">{shortPinCountdown}</Badge>}
                </div>

                <div
                  className={cn(
                    'flex items-center gap-1.5',
                    !state.preview && shortPinSecondsLeft <= 0 && 'opacity-45 line-through',
                  )}
                  aria-label={state.preview ? '482 917' : shortPinFormatted}
                >
                  {pinDigits.map((ch, idx) => (
                    <span key={idx} className="inline-flex items-center">
                      {idx === 3 && <span className="mx-1 text-muted-foreground">–</span>}
                      <span className="inline-flex h-9 w-8 items-center justify-center rounded-lg border border-border bg-card font-mono text-[16px] font-bold text-foreground">
                        {ch}
                      </span>
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="soft"
                    size="xs"
                    disabled={busy || state.preview || shortPinSecondsLeft <= 0}
                    onClick={() => onAction({ type: 'copyShortPairing' })}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {t('复制短码')}
                  </Button>
                  <Button
                    variant="soft"
                    size="xs"
                    disabled={busy || state.preview}
                    onClick={() => onAction({ type: 'refreshShortPairing' })}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {t('刷新短码')}
                  </Button>
                </div>
              </div>

              <details className="border-t border-border pt-2.5 text-[12px]">
                <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">
                  {t('完整 256 位配对密钥（兼容旧版 SB1-）')}
                </summary>
                <div className="mt-2 space-y-2 rounded-lg border border-border bg-card p-2.5">
                  <code
                    className={cn(
                      'block font-mono text-[11px] break-all text-foreground',
                      showCode && !state.preview && 'copyable-text',
                    )}
                  >
                    {state.preview
                      ? t('请在桌面 App 中生成')
                      : showCode
                        ? state.pairingCode
                        : '•••••••• •••••••• ••••••••'}
                  </code>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button variant="ghost" size="xs" onClick={() => setShowCode((v) => !v)}>
                      {showCode ? t('隐藏') : t('显示')}
                    </Button>
                    <Button
                      variant="soft"
                      size="xs"
                      disabled={busy || state.preview}
                      onClick={() => onAction({ type: 'copyPairing' })}
                    >
                      <Copy className="h-3 w-3" />
                      {t('复制')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      disabled={locked || state.preview}
                      onClick={() => onAction({ type: 'rotatePairing' })}
                    >
                      {t('重新生成')}
                    </Button>
                  </div>
                </div>
              </details>
            </div>
          </div>
        ) : (
          <>
            {/* Client: LAN Discovery */}
            <SettingRow
              title={t('附近的键鼠提供端')}
              meta={t('提供端开始等待连接后可被发现，选择后仍需配对码认证。')}
            >
              <Button
                variant="soft"
                size="sm"
                disabled={locked || !!state.discovering}
                onClick={() => onAction({ type: 'discover' })}
              >
                <RefreshCw className={cn('h-3.5 w-3.5', state.discovering && 'animate-spin')} />
                {state.discovering ? t('正在查找…') : t('查找设备')}
              </Button>
            </SettingRow>

            {(state.discoveredDevices ?? []).length > 0 && (
              <div className="space-y-2 border-b border-border bg-muted/35 px-5 py-3">
                {(state.discoveredDevices ?? []).map((device) => (
                  <button
                    key={device.id}
                    type="button"
                    disabled={locked}
                    onClick={() => chooseDevice(device)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5 text-left transition-colors hover:border-foreground disabled:opacity-50 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-semibold text-foreground">
                        {device.name}
                      </div>
                      <div className="copyable-text truncate font-mono text-[12px] text-muted-foreground">
                        {device.hostname} · {device.addresses.join(' / ')}
                      </div>
                    </div>
                    <Badge>{t('选择')}</Badge>
                  </button>
                ))}
              </div>
            )}

            <SettingRow title={t('提供端主机名（也可填写 IP）')}>
              <input
                value={draft.peerAddress}
                disabled={locked}
                placeholder={t('例如：工作电脑.local')}
                onChange={(e) => patch({ peerAddress: e.target.value })}
                className="h-8.5 w-[240px] rounded-lg border border-border bg-muted/70 px-3 font-mono text-[13px] text-foreground focus:border-foreground focus:outline-none disabled:opacity-50"
              />
            </SettingRow>

            <SettingRow title={state.hasSavedPairing ? t('配对码（可选）') : t('配对码')}>
              <input
                value={pairingCode}
                disabled={locked}
                autoComplete="off"
                spellCheck={false}
                placeholder={
                  state.hasSavedPairing
                    ? t('已保存配对，留空复用')
                    : t('输入 6 位数字短码，或粘贴 SB1- 完整密钥')
                }
                onChange={(e) => setPairingCode(e.target.value)}
                className="h-8.5 w-[240px] rounded-lg border border-border bg-muted/70 px-3 font-mono text-[13px] text-foreground focus:border-foreground focus:outline-none disabled:opacity-50"
              />
            </SettingRow>

            <SettingRow title={t('备用 IP（可选，用逗号分隔，最多 8 个）')}>
              <input
                value={fallbackText}
                disabled={locked}
                placeholder={t('例如：192.168.1.10')}
                onChange={(e) => updateFallbackText(e.target.value)}
                className="h-8.5 w-[240px] rounded-lg border border-border bg-muted/70 px-3 font-mono text-[13px] text-foreground focus:border-foreground focus:outline-none disabled:opacity-50"
              />
            </SettingRow>
          </>
        )}

        {/* Footer Action */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-[12px] text-muted-foreground">
          <span>
            {state.engine === 'error'
              ? t('引擎连接失败，请查看活动记录；处理后停止共享再重试。')
              : state.connected
                ? state.engine === 'ready'
                  ? t('键鼠引擎已连接')
                  : t('正在连接键鼠引擎…')
                : state.running
                  ? t('等待对端连接，请保持两端 App 运行。')
                  : !canStart
                    ? t('首次配对需要填写提供端地址和完整配对码。已保存的配对可以留空复用。')
                    : t('开始前，请让显示器显示键鼠提供端的画面。')}
          </span>
          {!state.running && (
            <Button
              size="sm"
              disabled={busy || !valid || !canStart}
              onClick={() => void connectDevices()}
            >
              <Link2 className="h-3.5 w-3.5" />
              {dirty
                ? t('保存并连接')
                : draft.role === 'host'
                  ? t('开始等待连接')
                  : state.hasSavedPairing
                    ? t('开始共享')
                    : t('配对并开始共享')}
            </Button>
          )}
        </div>
      </Card>

      {/* Paired Peer Status */}
      {state.peer && (
        <Card>
          <SettingRow
            icon={<Wifi className="h-4 w-4" />}
            title={state.peer.name}
            meta={`${platformLabel(state.peer.platform)} · ${
              state.connected ? t('控制连接已认证') : t('当前离线')
            }`}
          >
            <div className="flex items-center gap-2">
              <Badge>
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    state.connected ? 'bg-emerald-500' : 'bg-input',
                  )}
                />
                {state.connected ? t('已连接') : t('当前离线')}
              </Badge>
              <ShieldCheck className="h-4 w-4 text-muted-foreground" />
            </div>
          </SettingRow>
        </Card>
      )}
    </div>
  )
}
