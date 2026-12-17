<script setup lang="ts">
import { platformLabel, shortDeviceName } from './shared/workspace'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { getCurrentWindow } from '@tauri-apps/api/window'
import AppIcon from './components/AppIcon.vue'
import appIcon from './assets/app-icon.png'
import Dashboard from './components/Dashboard.vue'
import RuntimeError from './components/RuntimeError.vue'
import OutputRecovery from './components/OutputRecovery.vue'
import RecoveryHelp from './components/RecoveryHelp.vue'
import PairingPanel from './components/PairingPanel.vue'
import DisplayPanel from './components/DisplayPanel.vue'
import SharingPanel from './components/SharingPanel.vue'
import DisplayOnlySettings from './components/DisplayOnlySettings.vue'
import ActivityPanel from './components/ActivityPanel.vue'
import FileTransferPanel from './components/FileTransferPanel.vue'
import AboutPanel from './components/AboutPanel.vue'
import { useTransfers } from './composables/useTransfers'
import { useBridge } from './composables/useBridge'
import { isEnglish, t, toggleLocale } from './i18n'
import { version } from '../package.json'
const {
  state,
  loading,
  busy,
  emergencyBusy,
  pendingAction,
  notice,
  noticeError,
  displayConfigured,
  failure,
  dismissFailure,
  act,
  saveAndStart,
  switchDisplayMethod,
  switchingDisplayMethod,
} = useBridge()
const page = shallowRef('dashboard')
const displayPreset = shallowRef<'signal' | 'peer-ddc' | null>(null)
function openDisplayWithPreset(method: 'signal' | 'peer-ddc') {
  displayPreset.value = method
  page.value = 'display'
}
const seenError = shallowRef<string | null>(null)
const hasUnreadError = computed(() => !!state.value.lastError && state.value.lastError !== seenError.value)
const pageScroll = ref<HTMLDivElement | null>(null)
watch(
  page,
  (next) => {
    pageScroll.value?.scrollTo({ top: 0 })
    if (next === 'activity' && state.value.lastError) seenError.value = state.value.lastError
  },
  { flush: 'post' },
)
const files = useTransfers()
const allNav = [
  { id: 'dashboard', label: '工作台', icon: 'dashboard' },
  { id: 'pairing', label: '设备与配对', icon: 'link' },
  { id: 'display', label: '显示器与输入', icon: 'monitor' },
  { id: 'sharing', label: '共享设置', icon: 'settings' },
  { id: 'files', label: '文件传输', icon: 'folder' },
  { id: 'activity', label: '活动记录', icon: 'clock' },
  { id: 'about', label: '关于我们', icon: 'info' },
] as const
const displayOnly = computed(() => state.value.config.mode === 'display-only')
const nav = computed(() =>
  allNav
    .filter((item) => !displayOnly.value || !['pairing', 'files'].includes(item.id))
    .map((item) => ({
      ...item,
      label: t(displayOnly.value && item.id === 'sharing' ? '切换设置' : item.label),
    })),
)
watch(displayOnly, () => {
  if (displayOnly.value && ['pairing', 'files'].includes(page.value)) page.value = 'dashboard'
})
const modeSummary = computed(() =>
  displayOnly.value
    ? t('仅切换显示器')
    : t('完整共享 · {role}', {
        role: state.value.config.role === 'host' ? t('提供键鼠') : t('接收键鼠'),
      }),
)
const connectionLabel = computed(() =>
  displayOnly.value
    ? state.value.running
      ? t('显示器切换已启用')
      : t('仅切换显示器 · 未启用')
    : state.value.engine === 'error'
      ? t('引擎连接失败')
      : state.value.engine === 'ready'
        ? t('共享已连接')
        : state.value.connected
          ? t('引擎连接中')
          : state.value.running
            ? t('等待连接')
            : t('尚未连接'),
)
const on = computed(() =>
  displayOnly.value ? state.value.running : state.value.connected && state.value.engine === 'ready',
)
const isMacDesktop = computed(() => !state.value.preview && state.value.platform === 'darwin')
const isWinDesktop = computed(() => !state.value.preview && state.value.platform === 'win32')
const windowMaximized = ref(false)
let unlistenResize: (() => void) | null = null

async function syncWindowMaximized() {
  if (!isWinDesktop.value) return
  try {
    windowMaximized.value = await getCurrentWindow().isMaximized()
  } catch {
    // Ignore when running outside Tauri webview
  }
}

async function minimizeWindow() {
  try {
    await getCurrentWindow().minimize()
  } catch {
    // Ignore outside Tauri
  }
}

async function toggleMaximizeWindow() {
  try {
    const win = getCurrentWindow()
    await win.toggleMaximize()
    windowMaximized.value = await win.isMaximized()
  } catch {
    // Ignore outside Tauri
  }
}

async function closeWindow() {
  try {
    await getCurrentWindow().close()
  } catch {
    // Ignore outside Tauri
  }
}

onMounted(async () => {
  if (state.value.preview) return
  try {
    const win = getCurrentWindow()
    windowMaximized.value = await win.isMaximized()
    unlistenResize = await win.onResized(() => {
      void syncWindowMaximized()
    })
  } catch {
    // Browser preview mode
  }
})

onBeforeUnmount(() => {
  unlistenResize?.()
  unlistenResize = null
})
</script>
<template>
  <div :class="['app-layout', { 'is-macos': isMacDesktop, 'is-windows': isWinDesktop }]">
    <aside class="sidebar">
      <div
        v-if="isMacDesktop || isWinDesktop"
        class="sidebar-drag-strip"
        data-tauri-drag-region
      ></div>
      <div class="brand">
        <span class="brand-mark"
          ><img :src="appIcon" width="36" height="36" alt="Deskflow DDC"
        /></span>
        <div><b>Deskflow DDC</b><small>{{ t('一屏双机 · 自由切换') }}</small></div>
      </div>
      <span class="nav-caption">{{ t('工作空间') }}</span>
      <nav class="nav-list" :aria-label="t('主导航')">
        <button
          v-for="item in nav"
          :key="item.id"
          :title="item.label"
          :aria-label="item.label"
          :class="['nav-item', { selected: page === item.id }]"
          :aria-current="page === item.id ? 'page' : undefined"
          @click="page = item.id"
        >
          <AppIcon :name="item.icon" /><span>{{ item.label }}</span
          ><span
            v-if="item.id === 'activity' && hasUnreadError"
            class="nav-alert"
            :title="t('有新的错误记录')"
          ></span>
          <span
            v-if="
              item.id === 'files' && files.transfers.value.some((job) => job.status === 'pending')
            "
            class="nav-alert"
          ></span>
        </button>
      </nav>
      <div class="sidebar-bottom">
        <div class="local-device">
          <span class="device-avatar"><AppIcon name="laptop" :size="20" /></span>
          <div>
            <strong :title="state.config.deviceName">{{
              shortDeviceName(state.config.deviceName)
            }}</strong
            ><small>{{ platformLabel(state.platform) }} · {{ t('本机') }}</small>
          </div>
        </div>
        <div class="version">
          <span>v{{ version }}</span>
          <button
            type="button"
            class="locale-toggle"
            :title="t('切换界面语言')"
            @click="toggleLocale"
          >
            {{ isEnglish ? '中文' : 'EN' }}
          </button>
        </div>
      </div>
    </aside>
    <div class="main-area">
      <header class="topbar" data-tauri-drag-region>
        <div class="breadcrumb" data-tauri-drag-region>
          <span class="mode-summary" data-tauri-drag-region>{{ modeSummary }}</span>
        </div>
        <div class="topbar-actions">
          <span :class="['status-pill', { online: on }]"><i></i>{{ connectionLabel }}</span>
          <button
            v-if="state.running || state.switching || emergencyBusy"
            class="button secondary compact stop-sharing"
            :title="displayOnly ? t('停用显示器切换') : t('停止共享并恢复输出')"
            :disabled="emergencyBusy"
            @click="act({ type: 'emergencyStop' })"
          >
            <AppIcon name="power" :size="16" />{{
              emergencyBusy ? t('正在恢复…') : displayOnly ? t('停用切换') : t('停止共享')
            }}
          </button>
          <RecoveryHelp
            :display-only="displayOnly"
            :running="state.running"
            :busy="emergencyBusy"
            @stop="act({ type: 'emergencyStop' })"
          />
          <div v-if="isWinDesktop" class="win-controls">
            <button
              type="button"
              class="win-btn"
              :title="t('最小化')"
              :aria-label="t('最小化')"
              @click="minimizeWindow"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                <path d="M1 5h8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
              </svg>
            </button>
            <button
              type="button"
              class="win-btn"
              :title="windowMaximized ? t('还原窗口') : t('最大化')"
              :aria-label="windowMaximized ? t('还原窗口') : t('最大化')"
              @click="toggleMaximizeWindow"
            >
              <svg
                v-if="windowMaximized"
                width="10"
                height="10"
                viewBox="0 0 10 10"
                fill="none"
                aria-hidden="true"
              >
                <rect x="1.5" y="3" width="5.5" height="5.5" rx="0.6" stroke="currentColor" stroke-width="1.1" />
                <path d="M3.2 3V1.8c0-.33.27-.6.6-.6h4.4c.33 0 .6.27.6.6v4.4c0 .33-.27.6-.6.6H7" stroke="currentColor" stroke-width="1.1" />
              </svg>
              <svg
                v-else
                width="10"
                height="10"
                viewBox="0 0 10 10"
                fill="none"
                aria-hidden="true"
              >
                <rect x="1.5" y="1.5" width="7" height="7" rx="0.6" stroke="currentColor" stroke-width="1.15" />
              </svg>
            </button>
            <button
              type="button"
              class="win-btn close"
              :title="t('关闭窗口')"
              :aria-label="t('关闭窗口')"
              @click="closeWindow"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                <path
                  d="M2 2l6 6M8 2L2 8"
                  stroke="currentColor"
                  stroke-width="1.2"
                  stroke-linecap="round"
                />
              </svg>
            </button>
          </div>
        </div>
      </header>
      <div ref="pageScroll" class="page-scroll">
        <div v-if="state.preview" class="preview-strip">
          <AppIcon name="monitor" :size="15" /> {{ t('浏览器预览 · 显示器、网络与键鼠操作需要打开桌面 App') }}
        </div>
        <main class="content">
          <OutputRecovery
            :state="state"
            :busy="busy"
            :emergency-busy="emergencyBusy"
            @action="act"
          />
          <RuntimeError
            v-if="failure"
            :failure="failure"
            :display-only="displayOnly"
            :busy="busy"
            :running="state.running"
            :preview="state.preview"
            :emergency-busy="emergencyBusy"
            :restore-token="state.outputSwitch?.token"
            @action="act"
            @dismiss="dismissFailure"
            @export="act({ type: 'exportDiagnostics' })"
            @stop="act({ type: 'emergencyStop' })"
            @navigate="page = $event"
          />
          <div v-if="loading" class="empty-state">{{ t('正在读取设备状态…') }}</div>
          <Dashboard
            v-else-if="page === 'dashboard'"
            :state="state"
            :busy="busy"
            :switching-method="switchingDisplayMethod"
            :display-configured="displayConfigured"
            :failure-message="failure?.message ?? null"
            :switch-display-method="switchDisplayMethod"
            @action="act"
            @navigate="page = $event"
            @open-display-preset="openDisplayWithPreset"
            @switch="act({ type: 'switch', target: $event })"
            @lock-peer="act({ type: 'lockPeer' })"
          />
          <PairingPanel
            v-else-if="page === 'pairing'"
            :state="state"
            :busy="busy"
            :connect="saveAndStart"
            @action="act"
          />
          <DisplayPanel
            v-else-if="page === 'display'"
            :state="state"
            :busy="busy"
            :execute="act"
            :preset-method="displayPreset"
            @clear-preset="displayPreset = null"
            @action="act"
          />
          <DisplayOnlySettings
            v-else-if="page === 'sharing' && displayOnly"
            :state="state"
            :busy="busy"
            :execute="act"
            @action="act"
          />
          <SharingPanel
            v-else-if="page === 'sharing'"
            :state="state"
            :busy="busy"
            :checking-accessibility="pendingAction === 'checkAccessibility'"
            :execute="act"
            @action="act"
          />
          <ActivityPanel
            v-else-if="page === 'activity'"
            :logs="state.logs"
            :busy="busy"
            :storage-error="state.diagnostics.error"
            :preview="state.preview"
            @export="act({ type: 'exportDiagnostics' })"
            @open-folder="act({ type: 'openLogFolder' })"
            @open-config="act({ type: 'openDataFolder' })"
          />
          <FileTransferPanel
            v-else-if="page === 'files'"
            :transfers="files.transfers.value"
            :busy="files.busy.value"
            :error="files.error.value"
            :warnings="files.warnings.value"
            :speeds="files.speeds.value"
            :network="files.network.value"
            :connected="state.connected"
            :supported="state.peer?.fileTransfer ?? false"
            :preview="state.preview"
            @action="files.act"
            @clear-finished="files.clearFinished"
          />
          <AboutPanel v-else-if="page === 'about'" />
        </main>
        <footer class="app-footer">
          <span
            ><AppIcon name="shield" :size="14" />
            {{
              displayOnly
                ? t('本机 DDC 控制 · 无需网络连接')
                : t('局域网直连 · 数据留在你的设备之间')
            }}</span
          ><span>{{ t('一个工作空间，两台电脑') }}</span>
        </footer>
      </div>
    </div>
    <div v-if="notice" :class="['toast', { error: noticeError }]" role="status">
      <AppIcon :name="noticeError ? 'alert' : 'check'" :size="20" />
      <span :class="{ 'copyable-text': noticeError }">{{ notice }}</span>
      <button :aria-label="t('关闭提示')" @click="notice = ''">
        <AppIcon name="close" :size="16" />
      </button>
    </div>
  </div>
</template>
