import { useEffect, useRef, useState } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import {
  AlertCircle,
  CheckCircle2,
  Folder,
  Info,
  LayoutGrid,
  Link2,
  Monitor,
  Play,
  Settings,
  Square,
  X,
} from 'lucide-react'
import appIcon from './assets/app-icon.png'
import { Button, HelpTip, Tabs, TabsList, TabsTrigger } from './components/ui/primitives'
import { DashboardPage } from './components/DashboardPage'
import { DisplayPage } from './components/DisplayPage'
import { PairingPage } from './components/PairingPage'
import { FileTransferPage } from './components/FileTransferPage'
import { SettingsPage } from './components/SettingsPage'
import { AboutPage } from './components/AboutPage'
import { OutputRecovery } from './components/OutputRecovery'
import { RuntimeError } from './components/RuntimeError'
import { useBridge } from './hooks/useBridge'
import { useTransfers } from './hooks/useTransfers'
import { t, useLocale } from './i18n'
import { cn } from './lib/utils'

type Page = 'dashboard' | 'display' | 'pairing' | 'files' | 'settings' | 'about'
type SettingsTab = 'general' | 'pointer' | 'logs'

function NavBtn({
  active,
  label,
  icon: Icon,
  badge,
  alertDot,
  onClick,
}: {
  active: boolean
  label: string
  icon: React.ComponentType<{ className?: string }>
  badge?: number
  alertDot?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-[14px] transition-colors cursor-pointer',
        active
          ? 'bg-sidebar-active font-semibold text-foreground'
          : 'font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground',
      )}
    >
      <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-foreground' : 'text-muted-foreground')} />
      <span className="truncate leading-none">{label}</span>
      {alertDot && (
        <span
          className="ml-auto h-2 w-2 shrink-0 rounded-full bg-red-500"
          title={t('有新的错误记录')}
        />
      )}
      {!alertDot && badge && badge > 0 ? (
        <span
          className={cn(
            'ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-medium leading-none tabular-nums text-foreground',
            active ? 'bg-card' : 'bg-secondary',
          )}
        >
          {badge}
        </span>
      ) : null}
    </button>
  )
}

export function App() {
  useLocale()
  const {
    state,
    loading,
    busy,
    emergencyBusy,
    pendingAction,
    notice,
    noticeError,
    clearNotice,
    displayConfigured,
    failure,
    dismissFailure,
    act,
    saveAndStart,
    switchDisplayMethod,
    switchingDisplayMethod,
  } = useBridge()

  const files = useTransfers()
  const [page, setPage] = useState<Page>('dashboard')
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general')
  const [displayPreset, setDisplayPreset] = useState<'signal' | 'peer-ddc' | null>(null)
  const [seenError, setSeenError] = useState<string | null>(null)
  const [windowMaximized, setWindowMaximized] = useState(false)
  const scrollRef = useRef<HTMLElement | null>(null)
  const wasConnectedReadyRef = useRef(false)

  const displayOnly = state.config.mode === 'display-only'
  const hasUnreadError = !!state.lastError && state.lastError !== seenError
  const pendingTransfers = files.transfers.filter(
    (job) => job.status === 'pending' || job.status === 'transferring',
  ).length

  const isMacDesktop = !state.preview && state.platform === 'darwin'
  const isWinDesktop = !state.preview && state.platform === 'win32'

  useEffect(() => {
    const isReady = state.connected && state.engine === 'ready'
    if (isReady && !wasConnectedReadyRef.current && state.lastError) {
      setSeenError(state.lastError)
    }
    wasConnectedReadyRef.current = isReady
  }, [state.connected, state.engine, state.lastError])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
    if (page === 'settings' && settingsTab === 'logs' && state.lastError) {
      setSeenError(state.lastError)
    }
  }, [page, settingsTab, state.lastError])

  useEffect(() => {
    if (displayOnly) {
      if (page === 'files' || page === 'pairing') setPage('dashboard')
      if (settingsTab === 'pointer') setSettingsTab('general')
    }
  }, [displayOnly, page, settingsTab])

  useEffect(() => {
    if (state.preview) return
    let unlisten: (() => void) | null = null
    let mounted = true
    ;(async () => {
      try {
        const win = getCurrentWindow()
        const max = await win.isMaximized()
        if (mounted) setWindowMaximized(max)
        unlisten = await win.onResized(() => {
          void win
            .isMaximized()
            .then((v) => mounted && setWindowMaximized(v))
            .catch(() => {})
        })
      } catch {
        // Ignore outside Tauri
      }
    })()
    return () => {
      mounted = false
      unlisten?.()
    }
  }, [state.preview])

  function navigateTo(target: string) {
    if (target === 'dashboard') {
      setPage('dashboard')
    } else if (target === 'display' || target === 'devices') {
      setPage('display')
    } else if (target === 'pairing') {
      setPage(displayOnly ? 'display' : 'pairing')
    } else if (target === 'files') {
      setPage(displayOnly ? 'dashboard' : 'files')
    } else if (target === 'sharing' || target === 'general' || target === 'settings') {
      setPage('settings')
      setSettingsTab('general')
    } else if (target === 'pointer') {
      setPage('settings')
      setSettingsTab(displayOnly ? 'general' : 'pointer')
    } else if (target === 'activity' || target === 'logs') {
      setPage('settings')
      setSettingsTab('logs')
    } else if (target === 'about') {
      setPage('about')
    }
  }

  function openDisplayWithPreset(method: 'signal' | 'peer-ddc') {
    setDisplayPreset(method)
    setPage('display')
  }

  const on = displayOnly ? state.running : state.connected && state.engine === 'ready'
  const connectionLabel = displayOnly
    ? state.running
      ? t('显示器切换已启用')
      : t('已停止')
    : state.engine === 'error'
      ? t('引擎连接失败')
      : state.engine === 'ready'
        ? t('已连接')
        : state.connected
          ? t('引擎连接中')
          : state.running
            ? t('等待连接')
            : t('已停止')

  const rttMs =
    !displayOnly && state.connected && state.controlRttMs != null && state.controlRttMs > 0
      ? state.controlRttMs
      : null

  const pageTitles: Record<Page, string> = {
    dashboard: t('控制中心'),
    display: t('显示器切屏'),
    pairing: t('设备配对'),
    files: t('文件传输'),
    settings: t('偏好设置'),
    about: t('关于'),
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground">
      {/* Floating Flat White Sidebar Card */}
      <aside
        className={cn(
          'm-1 flex w-[224px] shrink-0 flex-col rounded-lg border border-border bg-sidebar px-3 pb-3.5',
          isMacDesktop ? 'pt-9' : 'pt-5',
        )}
      >
        {/* Brand (draggable on desktop) */}
        <div
          className="mb-5 flex items-center gap-2.5 px-2.5"
          data-tauri-drag-region={isMacDesktop || isWinDesktop ? '' : undefined}
        >
          <img
            src={appIcon}
            alt="Deskflow DDC"
            className="h-7 w-7 shrink-0 rounded-lg object-cover pointer-events-none"
          />
          <span className="text-[15px] font-semibold tracking-tight text-foreground pointer-events-none">
            Deskflow DDC
          </span>
        </div>

        {/* Primary Nav */}
        <nav className="flex flex-1 flex-col gap-5" aria-label={t('主导航')}>
          <div className="space-y-0.5">
            <NavBtn
              active={page === 'dashboard'}
              label={t('控制中心')}
              icon={LayoutGrid}
              onClick={() => setPage('dashboard')}
            />
          </div>

          <div className="space-y-1">
            <div className="px-3 text-[12px] font-medium text-muted-foreground">{t('设备')}</div>
            <NavBtn
              active={page === 'display'}
              label={t('显示器切屏')}
              icon={Monitor}
              onClick={() => setPage('display')}
            />
            {!displayOnly && (
              <NavBtn
                active={page === 'pairing'}
                label={t('设备配对')}
                icon={Link2}
                onClick={() => setPage('pairing')}
              />
            )}
            {!displayOnly && (
              <NavBtn
                active={page === 'files'}
                label={t('文件传输')}
                icon={Folder}
                badge={pendingTransfers}
                onClick={() => setPage('files')}
              />
            )}
          </div>
        </nav>

        {/* Bottom Settings + About + Live Status Pill */}
        <div className="space-y-1 pt-2">
          <NavBtn
            active={page === 'settings'}
            label={t('偏好设置')}
            icon={Settings}
            alertDot={hasUnreadError}
            onClick={() => setPage('settings')}
          />
          <NavBtn
            active={page === 'about'}
            label={t('关于')}
            icon={Info}
            onClick={() => setPage('about')}
          />

          <div className="mt-2 border-t border-border pt-2.5">
            <div className="flex h-8 items-center justify-between px-3 text-[12px] font-medium text-muted-foreground">
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className={cn(
                    'h-2 w-2 shrink-0 rounded-full',
                    on ? 'bg-emerald-500' : state.engine === 'error' ? 'bg-red-500' : 'bg-input',
                  )}
                />
                <span className="truncate">{connectionLabel}</span>
              </span>
              {rttMs != null && (
                <span className="shrink-0 font-mono text-[12px] text-muted-foreground tabular-nums">
                  {rttMs} ms
                </span>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* Right Column: Fixed Header (+ Settings Tabs) + Scrollable Main Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Pinned Seamless Page Header (also acts as drag region on desktop) */}
        <header
          className="shrink-0 px-8 pt-5 pb-3.5"
          data-tauri-drag-region={isMacDesktop || isWinDesktop ? '' : undefined}
        >
          <div className="mx-auto max-w-[920px] space-y-4">
            <div
              className="flex items-center justify-between gap-4"
              data-tauri-drag-region={isMacDesktop || isWinDesktop ? '' : undefined}
            >
              <div className="flex items-center gap-2">
                <h1 className="text-[22px] font-bold tracking-tight text-foreground">
                  {pageTitles[page]}
                </h1>
                {page === 'dashboard' && (
                  <HelpTip label={t('恢复帮助')}>
                    <p className="font-medium text-foreground">{t('键鼠或画面异常？')}</p>
                    <p className="mt-1">
                      {t('按 Ctrl + Alt + Esc 立即将键鼠退回提供端；画面未切换时可用显示器实体按键切回。')}
                    </p>
                  </HelpTip>
                )}
              </div>

              <div className="flex items-center gap-2">
                {state.running || state.switching || emergencyBusy ? (
                  <Button
                    variant="soft"
                    size="sm"
                    disabled={emergencyBusy}
                    title={displayOnly ? t('停用显示器切换') : t('停止共享并恢复输出')}
                    onClick={() => void act({ type: 'emergencyStop' })}
                  >
                    <Square className="h-3 w-3 fill-current" />
                    {emergencyBusy ? t('正在恢复…') : displayOnly ? t('停用切换') : t('停止共享')}
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    disabled={busy || !displayConfigured || state.preview}
                    onClick={() => void act({ type: 'start' })}
                  >
                    <Play className="h-3 w-3 fill-current" />
                    {displayOnly ? t('启用显示器切换') : t('开始共享')}
                  </Button>
                )}

                {isWinDesktop && (
                  <div className="ml-2 flex items-center gap-0.5">
                    <button
                      type="button"
                      title={t('最小化')}
                      aria-label={t('最小化')}
                      onClick={() => void getCurrentWindow().minimize().catch(() => {})}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                    >
                      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                        <path
                          d="M1 5h8"
                          stroke="currentColor"
                          strokeWidth="1.2"
                          strokeLinecap="round"
                        />
                      </svg>
                    </button>
                    <button
                      type="button"
                      title={windowMaximized ? t('还原窗口') : t('最大化')}
                      aria-label={windowMaximized ? t('还原窗口') : t('最大化')}
                      onClick={() =>
                        void (async () => {
                          try {
                            const win = getCurrentWindow()
                            await win.toggleMaximize()
                            setWindowMaximized(await win.isMaximized())
                          } catch {
                            // Ignore
                          }
                        })()
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                    >
                      <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                        <rect
                          x="1.5"
                          y="1.5"
                          width="7"
                          height="7"
                          rx="0.6"
                          stroke="currentColor"
                          strokeWidth="1.15"
                        />
                      </svg>
                    </button>
                    <button
                      type="button"
                      title={t('关闭窗口')}
                      aria-label={t('关闭窗口')}
                      onClick={() => void getCurrentWindow().close().catch(() => {})}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-red-500 hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {page === 'settings' && (
              <Tabs
                value={settingsTab}
                onValueChange={(v) => setSettingsTab(v as SettingsTab)}
              >
                <TabsList>
                  <TabsTrigger value="general">
                    {displayOnly ? t('切换设置') : t('常规与快捷键')}
                  </TabsTrigger>
                  {!displayOnly && <TabsTrigger value="pointer">{t('跨屏与键鼠')}</TabsTrigger>}
                  <TabsTrigger value="logs">{t('诊断日志')}</TabsTrigger>
                </TabsList>
              </Tabs>
            )}
          </div>
        </header>

        {/* Scrollable Content Area Only */}
        <main ref={scrollRef} className="flat-scroll flex-1 px-8 pt-1 pb-4">
          <div className="mx-auto max-w-[920px] space-y-5">

          {state.preview && (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2.5 text-[12px] text-muted-foreground">
              <Monitor className="h-4 w-4 shrink-0" />
              <span>{t('浏览器预览 · 显示器、网络与键鼠操作需要打开桌面 App')}</span>
            </div>
          )}

          <OutputRecovery
            state={state}
            busy={busy}
            emergencyBusy={emergencyBusy}
            onAction={(a) => void act(a)}
          />

          {failure && (
            <RuntimeError
              failure={failure}
              displayOnly={displayOnly}
              busy={busy}
              running={state.running}
              preview={state.preview}
              emergencyBusy={emergencyBusy}
              restoreToken={state.outputSwitch?.token}
              onAction={(a) => void act(a)}
              onDismiss={dismissFailure}
              onExport={() => void act({ type: 'exportDiagnostics' })}
              onStop={() => void act({ type: 'emergencyStop' })}
              onNavigate={navigateTo}
            />
          )}

          {loading ? (
            <div className="py-16 text-center text-[13px] text-muted-foreground">
              {t('正在读取设备状态…')}
            </div>
          ) : page === 'dashboard' ? (
            <DashboardPage
              state={state}
              busy={busy}
              switchingMethod={switchingDisplayMethod}
              displayConfigured={displayConfigured}
              failureMessage={failure?.message ?? null}
              switchDisplayMethod={switchDisplayMethod}
              onAction={(a) => void act(a)}
              onNavigate={navigateTo}
              onOpenDisplayPreset={openDisplayWithPreset}
              onSwitch={(target) => void act({ type: 'switch', target })}
              onLockPeer={() => void act({ type: 'lockPeer' })}
            />
          ) : page === 'display' ? (
            <DisplayPage
              state={state}
              busy={busy}
              execute={act}
              presetMethod={displayPreset}
              onClearPreset={() => setDisplayPreset(null)}
              onAction={(a) => void act(a)}
            />
          ) : page === 'pairing' ? (
            <PairingPage
              state={state}
              busy={busy}
              connect={saveAndStart}
              onAction={(a) => void act(a)}
            />
          ) : page === 'files' ? (
            <FileTransferPage
              transfers={files.transfers}
              busy={files.busy}
              error={files.error}
              warnings={files.warnings}
              speeds={files.speeds}
              network={files.network}
              connected={state.connected}
              supported={state.peer?.fileTransfer ?? false}
              preview={state.preview}
              onAction={(a) => void files.act(a)}
              onClearFinished={() => void files.clearFinished()}
            />
          ) : page === 'settings' ? (
            <SettingsPage
              state={state}
              busy={busy}
              tab={settingsTab}
              onTabChange={setSettingsTab}
              hideTabsList
              checkingAccessibility={pendingAction === 'checkAccessibility'}
              execute={act}
              onAction={(a) => void act(a)}
            />
          ) : (
            <AboutPage />
          )}
          </div>
        </main>
      </div>

      {/* Bottom-right Flat Toast Notice */}
      {notice && (
        <div
          role="status"
          className={cn(
            'fixed right-5 bottom-5 z-50 flex max-w-md items-center gap-2.5 rounded-lg border bg-card px-4 py-3 text-[13px] text-foreground',
            noticeError ? 'border-red-500/40' : 'border-input',
          )}
        >
          {noticeError ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
          )}
          <span className={cn('min-w-0 flex-1', noticeError && 'copyable-text')}>{notice}</span>
          <button
            type="button"
            aria-label={t('关闭提示')}
            onClick={clearNotice}
            className="text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}

export default App
