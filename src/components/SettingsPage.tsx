import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FolderOpen,
  Link2,
  Monitor,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  FlatSelect,
  HelpTip,
  Kbd,
  SettingRow,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from './ui/primitives'
import { useConfigDraft } from '../hooks/useConfigDraft'
import { useTheme, type ThemePreference } from '../hooks/useTheme'
import {
  setLocalePreference,
  t,
  useLocale,
  useLocalePreference,
  type LocalePreference,
} from '../i18n'
import { translateRuntimeMessage } from '../i18n/runtime-messages'
import type { Action, Config, ModifierMapping, OperationMode, ScreenSide, Snapshot, StartupPreferences } from '../shared/types'
import type { ActionRunner } from '../shared/workspace'
import { cn } from '../lib/utils'

export interface SettingsPageProps {
  state: Snapshot
  busy: boolean
  tab: 'general' | 'pointer' | 'logs'
  onTabChange: (tab: 'general' | 'pointer' | 'logs') => void
  hideTabsList?: boolean
  checkingAccessibility: boolean
  execute: ActionRunner
  onAction: (action: Action) => void
}

function StartupSection({
  state,
  busy,
  onAction,
}: {
  state: Snapshot
  busy: boolean
  onAction: (action: Action) => void
}) {
  const current: StartupPreferences = state.startup ?? { launchAtLogin: false, autoShare: false }
  const [draft, setDraft] = useState<StartupPreferences>(current)
  const baselineRef = useRef<StartupPreferences>(current)

  useEffect(() => {
    const incoming = state.startup ?? { launchAtLogin: false, autoShare: false }
    setDraft((prev) => ({
      launchAtLogin:
        prev.launchAtLogin === baselineRef.current.launchAtLogin
          ? incoming.launchAtLogin
          : prev.launchAtLogin,
      autoShare:
        prev.autoShare === baselineRef.current.autoShare ? incoming.autoShare : prev.autoShare,
    }))
    baselineRef.current = incoming
  }, [state.startup])

  const dirty =
    draft.launchAtLogin !== current.launchAtLogin || draft.autoShare !== current.autoShare
  const mismatch =
    state.startupRegistered != null && state.startupRegistered !== current.launchAtLogin
  const displayOnly = state.config.mode === 'display-only'

  return (
    <Card>
      <SettingRow
        title={t('开机自启动')}
        meta={t('登录系统后在后台启动到托盘，不自动打开主界面。')}
      >
        <Switch
          checked={draft.launchAtLogin}
          disabled={busy}
          aria-label={t('开机自启动')}
          onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, launchAtLogin: checked }))}
        />
      </SettingRow>
      <SettingRow
        title={displayOnly ? t('启动后自动启用显示器控制') : t('启动后自动共享')}
        meta={
          displayOnly
            ? t('应用启动时按已保存配置启用仅切屏模式，不建立网络连接。')
            : t('完成配对后，应用启动时按已保存配置等待或连接另一台电脑。')
        }
      >
        <Switch
          checked={draft.autoShare}
          disabled={busy}
          aria-label={displayOnly ? t('启动后自动启用显示器控制') : t('启动后自动共享')}
          onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, autoShare: checked }))}
        />
      </SettingRow>
      {mismatch && (
        <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-5 py-2.5 text-[12px] text-foreground">
          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
          <span>
            {t('系统登录启动项与保存的设置不一致，可重新保存同步；移动应用后也请重新设置。')}
          </span>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[12px] text-muted-foreground">
        <span>
          {state.startupRegistered == null
            ? t('登录启动项尚未检测')
            : state.startupRegistered
              ? t('系统登录启动项已启用')
              : t('系统登录启动项未启用')}
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={busy}
            onClick={() => onAction({ type: 'checkStartup' })}
          >
            {t('重新检测')}
          </Button>
          <Button
            type="button"
            size="xs"
            disabled={busy || (!dirty && !mismatch)}
            onClick={() => onAction({ type: 'saveStartup', settings: { ...draft } })}
          >
            {t('保存启动设置')}
          </Button>
        </div>
      </div>
    </Card>
  )
}

export function SettingsPage({
  state,
  busy,
  tab,
  onTabChange,
  hideTabsList,
  checkingAccessibility,
  execute,
  onAction,
}: SettingsPageProps) {
  const currentLocale = useLocale()
  const localePreference = useLocalePreference()
  const { themePreference, setThemePreference } = useTheme()
  const { draft, patch, value, reset, dirty } = useConfigDraft(state.config)

  const displayOnly = state.config.mode === 'display-only'
  const locked = busy || state.running
  const isHost = draft.role === 'host'
  const windowsHost = state.platform === 'win32' && (displayOnly || isHost)
  const reservedShortcut = windowsHost && /\+F12$/.test(draft.shortcut)

  const shortcuts = windowsHost
    ? [
        ...(reservedShortcut ? [draft.shortcut] : []),
        'control+alt+F10',
        'control+alt+F9',
        'control+alt+shift+F10',
      ]
    : ['control+alt+F12', 'control+alt+F10', 'control+alt+F9', 'control+alt+shift+F12']

  const formatShortcut = (s: string) =>
    s
      .replace('control', 'Ctrl')
      .replace('alt', 'Alt')
      .replace('shift', 'Shift')
      .replaceAll('+', ' + ')

  const shortcutOptions = shortcuts.map((s) => ({
    value: s,
    label:
      formatShortcut(s) + (windowsHost && /\+F12$/.test(s) ? t('（Windows 保留键）') : ''),
    disabled: windowsHost && /\+F12$/.test(s),
  }))

  const clipboardSizeOptions = [
    { value: '1', label: '1 MB' },
    { value: '4', label: '4 MB' },
    { value: '8', label: '8 MB' },
    { value: '16', label: '16 MB' },
    { value: '32', label: '32 MB' },
  ]

  function submitSave() {
    if (locked || !dirty || reservedShortcut) return
    onAction({ type: 'save', config: value() })
  }

  // Pointer & Screen Layout
  const displayedSide = isHost ? draft.layoutSide : (state.sessionLayout?.hostSide ?? 'off')
  const displayedVideo = isHost ? draft.crossScreenVideo : (state.sessionLayout?.video ?? 'manual')
  const displayedMapping = isHost ? draft.modifierMapping : (state.peer?.modifierMapping ?? 'original')
  const hostName = isHost ? state.config.deviceName : (state.peer?.name ?? t('键鼠提供端'))
  const peerName = isHost ? (state.peer?.name ?? t('另一台电脑')) : state.config.deviceName
  const retainedAvailable =
    draft.retainedDisplayId === '' ||
    state.cursorDisplays.some((d) =>
      draft.retainedDisplayId === 'internal' ? d.internal : d.id === draft.retainedDisplayId,
    )

  const retainedOptions = [
    { value: '', label: t('没有独立屏幕，仅使用共用显示器') },
    ...(draft.retainedDisplayId === 'internal'
      ? [{ value: 'internal', label: t('原配置的内置屏幕') }]
      : []),
    ...(!retainedAvailable && draft.retainedDisplayId !== ''
      ? [{ value: draft.retainedDisplayId, label: t('所选屏幕已断开，请重新选择') }]
      : []),
    ...state.cursorDisplays.map((d) => ({
      value: d.id,
      label: `${d.name} · ${d.bounds.width} × ${d.bounds.height}`,
    })),
  ]

  const formatLogTime = (val: string) => {
    try {
      return new Intl.DateTimeFormat(currentLocale, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date(val))
    } catch {
      return ''
    }
  }

  return (
    <Tabs
      value={tab}
      onValueChange={(v) => onTabChange(v as 'general' | 'pointer' | 'logs')}
      className="space-y-4"
    >
      {!hideTabsList && (
        <TabsList>
          <TabsTrigger value="general">
            {displayOnly ? t('切换设置') : t('常规与快捷键')}
          </TabsTrigger>
          {!displayOnly && <TabsTrigger value="pointer">{t('跨屏与键鼠')}</TabsTrigger>}
          <TabsTrigger value="logs">{t('诊断日志')}</TabsTrigger>
        </TabsList>
      )}

      {/* TAB 1: GENERAL */}
      <TabsContent value="general" className="space-y-4">
        {/* Language & Theme */}
        <Card>
          <SettingRow title={t('界面语言')}>
            <FlatSelect
              value={localePreference}
              onValueChange={(v) => setLocalePreference(v as LocalePreference)}
              options={[
                { value: 'system', label: t('跟随系统') },
                { value: 'zh-CN', label: '简体中文' },
                { value: 'en', label: 'English' },
              ]}
            />
          </SettingRow>
          <SettingRow title={t('外观主题')}>
            <FlatSelect
              value={themePreference}
              onValueChange={(v) => setThemePreference(v as ThemePreference)}
              options={[
                { value: 'system', label: t('跟随系统') },
                { value: 'light', label: t('浅色模式') },
                { value: 'dark', label: t('深色模式') },
              ]}
            />
          </SettingRow>
        </Card>

        {/* Operation Mode Picker */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-label={t('运行模式')}>
          {(
            [
              {
                id: 'sharing' as OperationMode,
                title: t('完整共享'),
                desc: t('局域网连接，同步键鼠、剪贴板与文件'),
                icon: Link2,
              },
              {
                id: 'display-only' as OperationMode,
                title: t('仅切换显示器'),
                desc: t('无需局域网或配对，仅发送输入源指令'),
                icon: Monitor,
              },
            ] as const
          ).map((mode) => {
            const active = state.config.mode === mode.id
            const Icon = mode.icon
            return (
              <button
                key={mode.id}
                type="button"
                aria-pressed={active}
                disabled={busy || state.running}
                onClick={() => {
                  if (state.config.mode === mode.id) return
                  void execute({
                    type: 'save',
                    config: {
                      ...state.config,
                      mode: mode.id,
                      displayMethod: mode.id === 'display-only' ? 'ddc' : state.config.displayMethod,
                    },
                  })
                }}
                className={cn(
                  'flex items-center gap-3.5 rounded-lg border p-4 text-left transition-colors disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed',
                  active
                    ? 'border-foreground bg-card'
                    : 'border-border bg-card hover:border-input',
                )}
              >
                <div
                  className={cn(
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                    active ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground',
                  )}
                >
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-semibold text-foreground">{mode.title}</div>
                  <div className="mt-0.5 text-[12px] text-muted-foreground">{mode.desc}</div>
                </div>
                {active && <Check className="h-4 w-4 shrink-0 text-foreground" />}
              </button>
            )
          })}
        </div>

        {/* Startup */}
        <StartupSection state={state} busy={busy} onAction={onAction} />

        {/* Linux X11 Support */}
        {state.platform === 'linux' && (
          <Card>
            <SettingRow
              title={t('X11 键鼠控制')}
              meta={t('完整共享需要 X11；Wayland 可使用“仅切换显示器”。')}
            >
              <div className="flex items-center gap-2">
                <Badge>
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      state.dependencies.accessibility ? 'bg-emerald-500' : 'bg-input',
                    )}
                  />
                  {state.dependencies.accessibility
                    ? t('X11 输入桥可用')
                    : t('当前会话或输入桥不可用')}
                </Badge>
                <Button
                  variant="soft"
                  size="xs"
                  disabled={busy}
                  onClick={() => onAction({ type: 'checkAccessibility' })}
                >
                  {t('重新检测')}
                </Button>
              </div>
            </SettingRow>
          </Card>
        )}

        {/* Shortcuts */}
        <Card>
          <SettingRow
            title={displayOnly ? t('切换两个输入源') : t('在两台电脑之间切换')}
            help={t(
              '停止共享后可修改；保存并开始共享后生效。Mac 上 Alt 对应 Option，F 功能键可能需要 Fn。',
            )}
            meta={
              !displayOnly && !isHost
                ? t('本机是接收端，运行时使用提供端的快捷键和剪贴板设置。')
                : undefined
            }
          >
            <FlatSelect
              value={draft.shortcut}
              onValueChange={(v) => patch({ shortcut: v })}
              disabled={locked || (!displayOnly && !isHost)}
              options={shortcutOptions}
            />
          </SettingRow>
          {reservedShortcut && (
            <div
              className="flex items-center gap-2 border-b border-border bg-muted/40 px-5 py-2.5 text-[12px] text-foreground"
              role="alert"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
              <span>
                {t('F12 是 Windows 保留键。请选择 Ctrl + Alt + F10 或 F9，保存后重新开始共享。')}
              </span>
            </div>
          )}
          {!displayOnly && (
            <>
              <SettingRow
                title={t('恢复到键鼠提供端')}
                meta={t('保留快捷键，出现异常时尝试退回提供端。')}
              >
                <Kbd>Ctrl + Alt + Esc</Kbd>
              </SettingRow>
              <SettingRow
                title={t('锁定 Windows 接收端')}
                meta={t('键鼠切到 Windows 后使用；也可从工作台或托盘菜单锁屏。')}
              >
                <Kbd>Ctrl + Alt + Shift + L</Kbd>
              </SettingRow>
            </>
          )}
        </Card>

        {/* Windows Background Service */}
        {!displayOnly && state.platform === 'win32' && (
          <Card>
            <SettingRow
              title={t('允许控制安全桌面')}
              meta={t('Windows 接收键鼠时，可通过后台服务继续操作密码输入界面。')}
            >
              <Switch
                checked={draft.windowsSecureInput}
                disabled={
                  busy ||
                  state.running ||
                  (!state.windowsService?.current && !draft.windowsSecureInput)
                }
                aria-label={t('允许控制安全桌面')}
                onCheckedChange={(checked) => patch({ windowsSecureInput: checked })}
              />
            </SettingRow>
            <SettingRow
              title={t('Windows 后台服务')}
              meta={t('安装、更新和移除需要管理员授权。')}
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge>
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      state.windowsService?.current ? 'bg-emerald-500' : 'bg-input',
                    )}
                  />
                  {state.windowsService?.current
                    ? t('服务就绪')
                    : state.windowsService?.installed
                      ? t('需要更新')
                      : t('未安装')}
                </Badge>
                <Button
                  variant="soft"
                  size="xs"
                  disabled={busy || state.running}
                  onClick={() => onAction({ type: 'installWindowsService' })}
                >
                  {state.windowsService?.installed ? t('更新服务') : t('安装服务')}
                </Button>
                {state.windowsService?.installed && (
                  <Button
                    variant="ghost"
                    size="xs"
                    disabled={busy || state.running}
                    onClick={() => onAction({ type: 'removeWindowsService' })}
                  >
                    {t('移除服务')}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="xs"
                  disabled={busy}
                  onClick={() => onAction({ type: 'checkWindowsService' })}
                >
                  {t('重新检测')}
                </Button>
              </div>
            </SettingRow>
          </Card>
        )}

        {/* Clipboard & LAN Ports */}
        {!displayOnly && (
          <>
            <Card>
              <SettingRow
                title={t('启用跨设备复制与粘贴')}
                meta={t('由 Deskflow 在设备之间同步支持的文字、图片等格式。')}
              >
                <Switch
                  checked={draft.clipboard}
                  disabled={locked || !isHost}
                  aria-label={t('启用剪贴板共享')}
                  onCheckedChange={(checked) => patch({ clipboard: checked })}
                />
              </SettingRow>
              <SettingRow title={t('单次剪贴板传输上限')}>
                <FlatSelect
                  value={String(draft.clipboardMegabytes)}
                  onValueChange={(v) => patch({ clipboardMegabytes: Number(v) })}
                  disabled={locked || !isHost || !draft.clipboard}
                  options={clipboardSizeOptions}
                  className="w-[140px]"
                />
              </SettingRow>
            </Card>

            <Card>
              <SettingRow
                title={t('控制连接端口')}
                meta={t('同一局域网直连，两端控制端口需要一致。')}
              >
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  disabled={locked}
                  value={draft.controlPort}
                  onChange={(e) => patch({ controlPort: Number(e.target.value) })}
                  className="h-8.5 w-[120px] rounded-lg border border-border bg-muted/70 px-3 font-mono text-[13px] text-foreground focus:border-foreground focus:outline-none disabled:opacity-50"
                />
              </SettingRow>
              <SettingRow title={t('键鼠共享端口')}>
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  disabled={locked}
                  value={draft.deskflowPort}
                  onChange={(e) => patch({ deskflowPort: Number(e.target.value) })}
                  className="h-8.5 w-[120px] rounded-lg border border-border bg-muted/70 px-3 font-mono text-[13px] text-foreground focus:border-foreground focus:outline-none disabled:opacity-50"
                />
              </SettingRow>
            </Card>

            {/* Local Runtime Environment */}
            <Card>
              <SettingRow
                title={t('键鼠与剪贴板引擎')}
                meta={state.config.deskflowPath || t('使用内置 Deskflow 1.27.0（离线可用）')}
              >
                <div className="flex items-center gap-2">
                  <Badge>
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full',
                        state.dependencies.deskflow ? 'bg-emerald-500' : 'bg-input',
                      )}
                    />
                    {state.dependencies.deskflow
                      ? state.engineSource === 'external'
                        ? t('外部引擎')
                        : t('内置就绪')
                      : t('引擎未准备')}
                  </Badge>
                  <Button
                    variant="soft"
                    size="xs"
                    disabled={locked}
                    onClick={() => onAction({ type: 'chooseDeskflow' })}
                  >
                    {t('选择程序')}
                  </Button>
                  {state.config.deskflowPath && (
                    <Button
                      variant="ghost"
                      size="xs"
                      disabled={locked}
                      onClick={() => onAction({ type: 'useBundledEngine' })}
                    >
                      {t('恢复使用内置引擎')}
                    </Button>
                  )}
                </div>
              </SettingRow>
              <SettingRow
                title={t('显示器控制组件')}
                meta={
                  state.platform === 'linux'
                    ? 'Linux ddcutil / I²C / DDC/CI'
                    : state.platform === 'win32'
                      ? 'Windows DXVA2 / DDC/CI'
                      : t('macOS 原生 DDC/CI')
                }
              >
                <Badge>
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      state.dependencies.displayControl ? 'bg-emerald-500' : 'bg-input',
                    )}
                  />
                  {state.dependencies.displayControl ? t('组件可用') : t('组件未就绪')}
                </Badge>
              </SettingRow>
              {state.platform === 'darwin' && (
                <SettingRow
                  title={t('辅助功能权限')}
                  meta={t('检测本应用的切换权限，返回应用时自动刷新。')}
                >
                  <div className="flex items-center gap-2">
                    <Badge>
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          state.dependencies.accessibility ? 'bg-emerald-500' : 'bg-input',
                        )}
                      />
                      {state.dependencies.accessibility ? t('已授权') : t('未检测到授权')}
                    </Badge>
                    <Button
                      variant="soft"
                      size="xs"
                      disabled={busy}
                      onClick={() => onAction({ type: 'checkAccessibility' })}
                    >
                      {checkingAccessibility ? t('检测中…') : t('重新检测')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      disabled={busy}
                      onClick={() => onAction({ type: 'openAccessibility' })}
                    >
                      {t('打开系统设置')}
                    </Button>
                  </div>
                </SettingRow>
              )}
            </Card>
          </>
        )}
      </TabsContent>

      {/* TAB 2: POINTER & SCREEN LAYOUT */}
      {!displayOnly && (
        <TabsContent value="pointer" className="space-y-4">
          <Card>
            <SettingRow
              title={t('修饰键映射模式')}
              help={t('统一 Mac 与 Windows / Linux 的常用编辑快捷键，仅作用于发往接收端的键盘输入。')}
              meta={
                !isHost
                  ? state.connected
                    ? t('此设置由键鼠提供端管理。下方显示提供端的设置。')
                    : t('此设置由键鼠提供端管理。连接后自动显示提供端的设置。')
                  : undefined
              }
            >
              <FlatSelect
                value={displayedMapping}
                onValueChange={(v) => isHost && patch({ modifierMapping: v as ModifierMapping })}
                disabled={locked || !isHost}
                options={[
                  { value: 'original', label: t('保持原始按键（默认）') },
                  { value: 'common', label: t('统一常用快捷键（Command ↔ Ctrl）') },
                ]}
                className="w-[260px]"
              />
            </SettingRow>
          </Card>

          <Card className="p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="text-[14px] font-semibold text-foreground">
                {t('屏幕布局与鼠标跨屏')}
              </div>
              {!isHost ? (
                <span className="text-[12px] text-muted-foreground">
                  {t('布局和跨屏画面行为由键鼠提供端管理。')}
                </span>
              ) : locked ? (
                <span className="text-[12px] text-muted-foreground">
                  {t('共享进行中，停止共享后可修改')}
                </span>
              ) : null}
            </div>
            <div className="grid grid-cols-[180px_180px_180px] grid-rows-[80px_80px_80px] justify-center gap-3">
              {(
                [
                  { side: 'top' as ScreenSide, pos: 'col-start-2 row-start-1', label: t('上方') },
                  { side: 'left' as ScreenSide, pos: 'col-start-1 row-start-2', label: t('左侧') },
                  { side: 'right' as ScreenSide, pos: 'col-start-3 row-start-2', label: t('右侧') },
                  { side: 'bottom' as ScreenSide, pos: 'col-start-2 row-start-3', label: t('下方') },
                ] as const
              ).map((tile) => {
                const selected = displayedSide === tile.side
                const tileDisabled = locked || !isHost
                const disabledHint = !isHost
                  ? t('布局和跨屏画面行为由键鼠提供端管理。')
                  : locked
                    ? t('共享进行中，停止共享后可修改')
                    : undefined
                return (
                  <button
                    key={tile.side}
                    type="button"
                    disabled={tileDisabled}
                    title={disabledHint}
                    onClick={() => isHost && patch({ layoutSide: tile.side })}
                    className={cn(
                      tile.pos,
                      'flex flex-col items-center justify-center rounded-lg border text-[13px] transition-colors disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed',
                      selected
                        ? 'border-foreground bg-card font-semibold text-foreground'
                        : tileDisabled
                          ? 'border-dashed border-input bg-muted/40 text-muted-foreground'
                          : 'border-dashed border-input bg-muted/40 text-muted-foreground hover:border-foreground hover:text-foreground',
                    )}
                  >
                    <span className="max-w-[150px] truncate">{selected ? hostName : tile.label}</span>
                    {selected && (
                      <span className="mt-0.5 text-[11px] font-normal text-muted-foreground">
                        {t('键鼠提供端')}
                      </span>
                    )}
                  </button>
                )
              })}
              <div
                title={locked ? t('共享进行中，停止共享后可修改') : undefined}
                className={cn(
                  'col-start-2 row-start-2 flex flex-col items-center justify-center rounded-lg bg-primary text-primary-foreground',
                  locked && 'cursor-not-allowed opacity-75',
                )}
              >
                <span className="max-w-[150px] truncate text-[13px] font-semibold">{peerName}</span>
                <span className="mt-0.5 text-[11px] opacity-70">{t('接收键鼠')}</span>
              </div>
            </div>
          </Card>

          <Card>
            <SettingRow title={t('键鼠提供端相对接收端的位置')}>
              <FlatSelect
                value={displayedSide}
                onValueChange={(v) => isHost && patch({ layoutSide: v as Config['layoutSide'] })}
                disabled={locked || !isHost}
                options={[
                  { value: 'off', label: t('关闭鼠标边缘跨屏，仅使用按钮和快捷键') },
                  { value: 'left', label: t('左侧') },
                  { value: 'right', label: t('右侧') },
                  { value: 'top', label: t('上方') },
                  { value: 'bottom', label: t('下方') },
                ]}
                className="w-[280px]"
              />
            </SettingRow>
            <SettingRow
              title={t('鼠标跨屏时，共用显示器如何切换')}
              help={t('边缘不会切换显示器输入源时，仅转移键鼠；按钮和快捷键始终用于切换共用屏幕画面。')}
            >
              <FlatSelect
                value={displayedVideo}
                onValueChange={(v) =>
                  isHost && patch({ crossScreenVideo: v as Config['crossScreenVideo'] })
                }
                disabled={locked || !isHost || state.config.displayMethod === 'signal'}
                options={[
                  { value: 'manual', label: t('画面仅手动切换，边缘只转移键鼠（推荐）') },
                  { value: 'follow', label: t('允许边缘跟随键鼠切换画面') },
                  { value: 'keep', label: t('目标有独立屏幕时仅转移键鼠，否则允许边缘切换画面') },
                ]}
                className="w-[280px]"
              />
            </SettingRow>
            <SettingRow
              title={t('本机独立屏幕')}
              help={t('每台电脑分别选择自己的独立屏幕。请勿将共用显示器选作独立屏幕。')}
            >
              <FlatSelect
                value={draft.retainedDisplayId}
                onValueChange={(v) => patch({ retainedDisplayId: v })}
                disabled={locked}
                options={retainedOptions}
                className="w-[280px]"
              />
            </SettingRow>
            <SettingRow
              title={t('屏幕边缘拖放传文件')}
              meta={t('已连接且启用跨屏布局时，拖动文件至跨屏边缘自动弹出传输浮窗。')}
            >
              <Switch
                checked={draft.edgeFileDrop}
                disabled={locked}
                aria-label={t('屏幕边缘拖放传文件')}
                onCheckedChange={(checked) => patch({ edgeFileDrop: checked })}
              />
            </SettingRow>
          </Card>
        </TabsContent>
      )}

      {/* TAB 3: DIAGNOSTIC LOGS */}
      <TabsContent value="logs" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <span>{t('活动记录')}</span>
            <HelpTip label={t('日志说明')}>
              <p>
                {state.preview
                  ? t('请在桌面 App 中导出诊断日志。')
                  : t('日志跨重启保留，最多 5 个文件、每个 2 MB。导出文件包含版本、运行状态与近期日志。')}
              </p>
              <p>{t('包含设备名和局域网地址；不收集键鼠操作或剪贴板内容，配对码与私钥会过滤。')}</p>
            </HelpTip>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="soft"
              size="sm"
              disabled={busy || state.preview}
              onClick={() => onAction({ type: 'openLogFolder' })}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              {t('日志目录')}
            </Button>
            <Button
              variant="soft"
              size="sm"
              disabled={busy || state.preview}
              onClick={() => onAction({ type: 'openDataFolder' })}
            >
              {t('配置目录')}
              <ExternalLink className="h-3 w-3" />
            </Button>
            <Button
              size="sm"
              disabled={busy || state.preview}
              onClick={() => onAction({ type: 'exportDiagnostics' })}
            >
              <Download className="h-3.5 w-3.5" />
              {t('导出诊断日志')}
            </Button>
          </div>
        </div>

        {state.diagnostics.error && (
          <Card className="p-4 text-[12px] space-y-1" role="alert">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
              <span>{t('日志写入失败')}</span>
            </div>
            <p className="text-muted-foreground">
              {t('部分记录暂存在内存中，请立即导出；退出后内存记录不会保留。')}
            </p>
            <p className="copyable-text font-mono text-amber-600 dark:text-amber-400">
              {state.diagnostics.error}
            </p>
          </Card>
        )}

        <Card className="divide-y divide-border">
          {state.logs.length > 0 ? (
            state.logs.map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between gap-4 px-5 py-3 text-[13px]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {log.level === 'error' ? (
                    <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
                  ) : log.level === 'success' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                  ) : (
                    <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
                  )}
                  <span className="copyable-text truncate text-foreground">
                    {translateRuntimeMessage(log.message)}
                  </span>
                </div>
                <time
                  dateTime={log.time}
                  className="shrink-0 font-mono text-[12px] text-muted-foreground"
                >
                  {formatLogTime(log.time)}
                </time>
              </div>
            ))
          ) : (
            <div className="flex flex-col items-center justify-center gap-1.5 py-12 text-center text-muted-foreground">
              <Clock className="h-7 w-7 opacity-50" />
              <div className="text-[13px] font-medium text-foreground">{t('还没有活动记录')}</div>
              <div className="text-[12px]">{t('开始配置或共享后，运行结果会显示在这里。')}</div>
            </div>
          )}
        </Card>
      </TabsContent>

      {/* Sticky Save Bar when dirty */}
      {dirty && !state.running && tab !== 'logs' && (
        <div
          role="status"
          aria-live="polite"
          className="sticky bottom-3 z-20 flex items-center justify-between gap-3 rounded-lg border border-foreground bg-card px-5 py-3"
        >
          <span className="flex items-center gap-2 text-[13px] font-medium text-foreground">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            {t('有未保存的修改')}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="soft" size="sm" disabled={locked} onClick={reset}>
              {t('放弃修改')}
            </Button>
            <Button size="sm" disabled={locked || reservedShortcut} onClick={submitSave}>
              {displayOnly ? t('保存切换设置') : t('保存共享设置')}
            </Button>
          </div>
        </div>
      )}
    </Tabs>
  )
}
