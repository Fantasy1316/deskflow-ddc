<script setup lang="ts">
import { shortDeviceName } from './shared/workspace'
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
import { t } from './i18n'
import { version } from '../package.json'

type MainPage = 'dashboard' | 'devices' | 'files' | 'settings'
type DeviceSubTab = 'display' | 'pairing'
type SettingsSubTab = 'general' | 'pointer' | 'logs' | 'about'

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

const page = shallowRef<MainPage>('dashboard')
const deviceTab = shallowRef<DeviceSubTab>('display')
const settingsTab = shallowRef<SettingsSubTab>('general')
const displayPreset = shallowRef<'signal' | 'peer-ddc' | null>(null)

function navigateTo(target: string) {
  if (target === 'dashboard') {
    page.value = 'dashboard'
  } else if (target === 'display') {
    page.value = 'devices'
    deviceTab.value = 'display'
  } else if (target === 'pairing') {
    page.value = 'devices'
    deviceTab.value = displayOnly.value ? 'display' : 'pairing'
  } else if (target === 'devices') {
    page.value = 'devices'
  } else if (target === 'files') {
    page.value = displayOnly.value ? 'dashboard' : 'files'
  } else if (target === 'sharing' || target === 'general') {
    page.value = 'settings'
    settingsTab.value = 'general'
  } else if (target === 'pointer') {
    page.value = 'settings'
    settingsTab.value = displayOnly.value ? 'general' : 'pointer'
  } else if (target === 'activity' || target === 'logs') {
    page.value = 'settings'
    settingsTab.value = 'logs'
  } else if (target === 'about') {
    page.value = 'settings'
    settingsTab.value = 'about'
  } else if (target === 'settings') {
    page.value = 'settings'
  }
}

function openDisplayWithPreset(method: 'signal' | 'peer-ddc') {
  displayPreset.value = method
  page.value = 'devices'
  deviceTab.value = 'display'
}

const seenError = shallowRef<string | null>(null)
const hasUnreadError = computed(
  () => !!state.value.lastError && state.value.lastError !== seenError.value,
)
const pageScroll = ref<HTMLDivElement | null>(null)
watch(
  [page, deviceTab, settingsTab],
  ([nextPage, , nextSettings]) => {
    pageScroll.value?.scrollTo({ top: 0 })
    if (nextPage === 'settings' && nextSettings === 'logs' && state.value.lastError) {
      seenError.value = state.value.lastError
    }
  },
  { flush: 'post' },
)

const files = useTransfers()
const pendingTransfers = computed(
  () =>
    files.transfers.value.filter(
      (job) => job.status === 'pending' || job.status === 'transferring',
    ).length,
)

const displayOnly = computed(() => state.value.config.mode === 'display-only')
const allNav = [
  { id: 'dashboard', label: '控制中心', icon: 'dashboard' },
  { id: 'devices', label: '设备与屏幕', icon: 'monitor' },
  { id: 'files', label: '文件传输', icon: 'folder' },
  { id: 'settings', label: '偏好设置', icon: 'settings' },
] as const

const nav = computed(() =>
  allNav
    .filter((item) => !displayOnly.value || item.id !== 'files')
    .map((item) => ({
      ...item,
      label: t(item.label),
    })),
)

watch(displayOnly, (isDisplayOnly) => {
  if (isDisplayOnly) {
    if (page.value === 'files') page.value = 'dashboard'
    if (deviceTab.value === 'pairing') deviceTab.value = 'display'
    if (settingsTab.value === 'pointer') settingsTab.value = 'general'
  }
})

const currentPageTitle = computed(() => {
  const item = nav.value.find((entry) => entry.id === page.value)
  return item?.label ?? t('控制中心')
})

const connectionLabel = computed(() => {
  if (displayOnly.value) {
    return state.value.running ? t('显示器切换已启用') : t('仅切换显示器 · 未启用')
  }
  if (state.value.engine === 'error') return t('引擎连接失败')
  if (state.value.engine === 'ready') return t('共享已连接')
  if (state.value.connected) return t('引擎连接中')
  if (state.value.running) return t('等待连接')
  return t('尚未连接')
})

const on = computed(() =>
  displayOnly.value ? state.value.running : state.value.connected && state.value.engine === 'ready',
)
const roleBadge = computed(() =>
  displayOnly.value
    ? t('仅切屏')
    : state.value.config.role === 'host'
      ? t('提供键鼠')
      : t('接收键鼠'),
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
        <span class="brand-mark">
          <img :src="appIcon" width="30" height="30" alt="Deskflow DDC" />
        </span>
        <div>
          <b>Deskflow DDC</b>
        </div>
      </div>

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
          <AppIcon :name="item.icon" :size="16" />
          <span>{{ item.label }}</span>
          <span
            v-if="item.id === 'settings' && hasUnreadError"
            class="nav-alert"
            :title="t('有新的错误记录')"
          ></span>
          <span v-if="item.id === 'files' && pendingTransfers > 0" class="nav-badge-count">
            {{ pendingTransfers }}
          </span>
        </button>
      </nav>

      <div class="sidebar-bottom">
        <button
          type="button"
          class="sidebar-self-card"
          :title="state.config.deviceName"
          @click="navigateTo('about')"
        >
          <span class="sidebar-self-meta">
            <span class="sidebar-self-name">{{ shortDeviceName(state.config.deviceName) }}</span>
            <span class="sidebar-self-sub">v{{ version }} · {{ roleBadge }}</span>
          </span>
          <i :class="['live-dot', { 'is-ok': on }]"></i>
        </button>
      </div>
    </aside>

    <div class="main-area">
      <header class="topbar" data-tauri-drag-region>
        <div class="topbar-left" data-tauri-drag-region>
          <span class="topbar-title" data-tauri-drag-region>{{ currentPageTitle }}</span>
          <span :class="['topbar-pill', { 'is-ok': on }]">
            <i :class="['live-dot', { 'is-ok': on }]"></i>
            {{ connectionLabel }}
          </span>
        </div>

        <div class="topbar-actions">
          <button
            v-if="state.running || state.switching || emergencyBusy"
            class="button secondary compact stop-sharing"
            :title="displayOnly ? t('停用显示器切换') : t('停止共享并恢复输出')"
            :disabled="emergencyBusy"
            @click="act({ type: 'emergencyStop' })"
          >
            <AppIcon name="power" :size="15" />{{
              emergencyBusy ? t('正在恢复…') : displayOnly ? t('停用切换') : t('停止共享')
            }}
          </button>
          <button
            v-else
            class="button primary compact"
            :disabled="busy || !displayConfigured || state.preview"
            @click="act({ type: 'start' })"
          >
            <AppIcon name="power" :size="15" />{{
              displayOnly ? t('启用显示器切换') : t('开始共享')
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

        <main class="content page-content">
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
            @navigate="navigateTo($event)"
          />

          <div v-if="loading" class="empty-state">{{ t('正在读取设备状态…') }}</div>

          <!-- 1. Control Center -->
          <Dashboard
            v-else-if="page === 'dashboard'"
            :state="state"
            :busy="busy"
            :switching-method="switchingDisplayMethod"
            :display-configured="displayConfigured"
            :failure-message="failure?.message ?? null"
            :switch-display-method="switchDisplayMethod"
            @action="act"
            @navigate="navigateTo($event)"
            @open-display-preset="openDisplayWithPreset"
            @switch="act({ type: 'switch', target: $event })"
            @lock-peer="act({ type: 'lockPeer' })"
          />

          <!-- 2. Devices & Display -->
          <section v-else-if="page === 'devices'">
            <div v-if="!displayOnly" class="rd-segmented" role="tablist">
              <button
                type="button"
                role="tab"
                :aria-selected="deviceTab === 'display'"
                :class="['rd-seg-btn', { active: deviceTab === 'display' }]"
                @click="deviceTab = 'display'"
              >
                {{ t('显示器切屏') }}
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="deviceTab === 'pairing'"
                :class="['rd-seg-btn', { active: deviceTab === 'pairing' }]"
                @click="deviceTab = 'pairing'"
              >
                {{ t('设备配对') }}
              </button>
            </div>

            <DisplayPanel
              v-if="displayOnly || deviceTab === 'display'"
              :state="state"
              :busy="busy"
              :execute="act"
              :preset-method="displayPreset"
              @clear-preset="displayPreset = null"
              @action="act"
            />
            <PairingPanel
              v-else
              :state="state"
              :busy="busy"
              :connect="saveAndStart"
              @action="act"
            />
          </section>

          <!-- 3. File Transfer -->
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

          <!-- 4. Preferences -->
          <section v-else-if="page === 'settings'">
            <div class="rd-segmented" role="tablist">
              <button
                type="button"
                role="tab"
                :aria-selected="settingsTab === 'general'"
                :class="['rd-seg-btn', { active: settingsTab === 'general' }]"
                @click="settingsTab = 'general'"
              >
                {{ displayOnly ? t('切换设置') : t('常规与快捷键') }}
              </button>
              <button
                v-if="!displayOnly"
                type="button"
                role="tab"
                :aria-selected="settingsTab === 'pointer'"
                :class="['rd-seg-btn', { active: settingsTab === 'pointer' }]"
                @click="settingsTab = 'pointer'"
              >
                {{ t('跨屏与键鼠') }}
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="settingsTab === 'logs'"
                :class="['rd-seg-btn', { active: settingsTab === 'logs' }]"
                @click="settingsTab = 'logs'"
              >
                {{ t('诊断日志') }}
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="settingsTab === 'about'"
                :class="['rd-seg-btn', { active: settingsTab === 'about' }]"
                @click="settingsTab = 'about'"
              >
                {{ t('关于') }}
              </button>
            </div>

            <DisplayOnlySettings
              v-if="settingsTab === 'general' && displayOnly"
              :state="state"
              :busy="busy"
              :execute="act"
              @action="act"
            />
            <SharingPanel
              v-else-if="settingsTab === 'general' || settingsTab === 'pointer'"
              :state="state"
              :busy="busy"
              :section="settingsTab"
              :checking-accessibility="pendingAction === 'checkAccessibility'"
              :execute="act"
              @action="act"
            />
            <ActivityPanel
              v-else-if="settingsTab === 'logs'"
              :logs="state.logs"
              :busy="busy"
              :storage-error="state.diagnostics.error"
              :preview="state.preview"
              @export="act({ type: 'exportDiagnostics' })"
              @open-folder="act({ type: 'openLogFolder' })"
              @open-config="act({ type: 'openDataFolder' })"
            />
            <AboutPanel v-else-if="settingsTab === 'about'" />
          </section>
        </main>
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
