<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import AppIcon from './AppIcon.vue'
import HelpTip from './HelpTip.vue'
import type { Action } from '../shared/types'
import WorkspaceOverview from './dashboard/WorkspaceOverview.vue'
import DisplaySourcePicker from './dashboard/DisplaySourcePicker.vue'
import type { Snapshot } from '../shared/types'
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
const props = defineProps<{
  state: Snapshot
  busy: boolean
  switchingMethod?: boolean
  displayConfigured: boolean
  failureMessage?: string | null
  switchDisplayMethod?: (target: 'peer-ddc' | 'signal') => Promise<SwitchDisplayMethodResult>
}>()
const emit = defineEmits<{
  navigate: [page: string]
  openDisplayPreset: [method: 'signal' | 'peer-ddc']
  switch: [target: 'local' | 'peer']
  lockPeer: []
  action: [action: Action]
}>()
const dismissedPeers = ref<string[]>(getDismissedPeerDdcPeers())
const sourcePickerOpen = shallowRef(false)
const showPeerDdcUpgrade = computed(() =>
  shouldRecommendPeerDdcUpgrade(props.state, dismissedPeers.value),
)
const showPeerDdcRevert = computed(() =>
  hasPeerDdcInactiveFailure(props.state, props.failureMessage),
)
const peerLabel = computed(() => shortDeviceName(props.state.peer?.name) || t('另一台电脑'))
function ignoreUpgrade() {
  const peerId = props.state.peer?.id
  if (!peerId) return
  dismissedPeers.value = dismissPeerDdcUpgrade(peerId)
}
async function upgradeToPeerDdc() {
  if (!props.switchDisplayMethod) return
  await props.switchDisplayMethod('peer-ddc')
}
async function revertToAutoSwitch() {
  const peerId = props.state.peer?.id
  if (peerId) dismissedPeers.value = dismissPeerDdcUpgrade(peerId)
  if (!props.switchDisplayMethod) {
    emit('openDisplayPreset', 'signal')
    return
  }
  const result = await props.switchDisplayMethod('signal')
  if (result.needsDisplaySetup) {
    emit('openDisplayPreset', 'signal')
  }
}
const displayOnly = computed(() => props.state.config.mode === 'display-only')
const ready = computed(() =>
  displayOnly.value ? props.state.running : props.state.engine === 'ready' && props.state.connected,
)
const steps = computed(() =>
  displayOnly.value
    ? [
        {
          title: t('配置显示器'),
          text: t('保存两个输入源，测试往返切换'),
          done: props.displayConfigured,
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
          done: props.displayConfigured,
          page: 'display',
        },
        {
          title: t('配对设备'),
          text: t('指定键鼠提供端，建立局域网连接'),
          done: props.state.connected,
          page: 'pairing',
        },
        {
          title: t('检查共享设置'),
          text: t('查看快捷键与鼠标跨屏方式'),
          done: ready.value,
          page: 'sharing',
        },
      ],
)
const shortcut = computed(() =>
  props.state.config.shortcut
    .replace('control', 'Ctrl')
    .replace('alt', 'Alt')
    .replace('shift', 'Shift')
    .split('+'),
)
const recentLogs = computed(() => props.state.logs.slice(0, 3))
const formatLogTime = (value: string) => {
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
const methodLabel = computed(() =>
  props.state.config.displayMethod === 'peer-ddc'
    ? t('对端代理 DDC')
    : props.state.config.displayMethod === 'signal'
      ? 'Signal Switch'
      : 'DDC/CI',
)
const layoutSummary = computed(() => {
  const side =
    props.state.config.role === 'host'
      ? props.state.config.layoutSide
      : (props.state.sessionLayout?.hostSide ?? 'off')
  if (side === 'off') return t('仅快捷键切换')
  const sideText =
    side === 'left'
      ? t('左侧')
      : side === 'right'
        ? t('右侧')
        : side === 'top'
          ? t('上方')
          : t('下方')
  return t('{side}边缘跨屏', { side: sideText })
})
const modifierSummary = computed(() => {
  const map =
    props.state.config.role === 'host'
      ? props.state.config.modifierMapping
      : (props.state.peer?.modifierMapping ?? 'original')
  return map === 'common' ? 'Cmd ↔ Ctrl' : t('保持原始按键')
})
</script>
<template>
  <section class="dashboard-page">
    <div v-if="displayOnly" class="panel standalone-activation">
      <div>
        <h2>{{ t('仅切换显示器') }}</h2>
        <p class="hint">
          {{ t('无需局域网，无需配对；只切换画面，键鼠保持原样。请先验证两个方向都能切换。') }}
        </p>
      </div>
      <button
        v-if="!state.running"
        class="button primary"
        :disabled="busy || !displayConfigured || state.preview"
        @click="$emit('action', { type: 'start' })"
      >
        {{ t('启用显示器切换') }}</button
      ><button
        v-else
        class="button secondary"
        :disabled="busy"
        @click="$emit('action', { type: 'stop' })"
      >
        {{ t('停用显示器切换') }}
      </button>
    </div>
    <div v-if="showPeerDdcUpgrade" class="guidance-banner upgrade" role="status">
      <div class="guidance-copy">
        <strong>{{ t('可升级为「由对端代理 DDC 切屏」') }}</strong>
        <p>
          {{
            t('检测到对端（{peerName}）已启用 DDC/CI 切屏。改为「由对端代理 DDC 切屏」可缩短切屏黑屏时间并避免窗口重排。', {
              peerName: peerLabel,
            })
          }}
        </p>
      </div>
      <div class="guidance-actions">
        <button
          type="button"
          class="button primary compact"
          :disabled="busy || switchingMethod"
          @click="upgradeToPeerDdc"
        >
          {{ switchingMethod ? t('正在切换并重连…') : t('一键切换并重连') }}
        </button>
        <button
          type="button"
          class="button secondary compact"
          :disabled="busy || switchingMethod"
          @click="ignoreUpgrade"
        >
          {{ t('暂不切换') }}
        </button>
      </div>
    </div>
    <div v-else-if="showPeerDdcRevert" class="guidance-banner revert" role="alert">
      <div class="guidance-copy">
        <strong>{{ t('代理 DDC 切屏未生效？可一键改回 Signal Switch') }}</strong>
        <p>
          {{
            t('检测到代理 DDC 从非活动口切屏失败或显示器回弹到原画面，当前显示器可能不支持非活动口 DDC。你可以直接改回「Signal Switch 信号切屏」。')
          }}
        </p>
      </div>
      <div class="guidance-actions">
        <button
          type="button"
          class="button primary compact"
          :disabled="busy || switchingMethod"
          @click="revertToAutoSwitch"
        >
          {{ switchingMethod ? t('正在切换并重连…') : t('改回 Signal Switch 信号切屏') }}
        </button>
      </div>
    </div>
    <WorkspaceOverview
      :state="state"
      :busy="busy"
      @switch="$emit('switch', $event)"
      @lock-peer="$emit('lockPeer')"
      @navigate="$emit('navigate', $event)"
      @detect-source="$emit('action', { type: 'detectDisplaySource' })"
      @confirm-source="sourcePickerOpen = !sourcePickerOpen"
    />
    <DisplaySourcePicker
      v-model:expanded="sourcePickerOpen"
      :state="state"
      :busy="busy"
      @action="$emit('action', $event)"
    />
    <section v-if="!ready" class="setup-guide panel" aria-labelledby="setup-title">
      <div class="section-heading">
        <h2 id="setup-title">{{ state.running ? t('连接准备') : t('开始使用') }}</h2>
        <span>{{
          displayOnly
            ? t('完成配置后，点击上方启用显示器切换')
            : t('完成配置后，在设备页开始共享')
        }}</span>
      </div>
      <div class="setup-steps">
        <button
          v-for="(step, index) in steps"
          :key="step.page"
          class="setup-step"
          @click="$emit('navigate', step.page)"
        >
          <span :class="['step-number', { done: step.done }]"
            ><AppIcon v-if="step.done" name="tick" :size="16" /><template v-else>{{
              index + 1
            }}</template></span
          >
          <div>
            <strong>{{ step.title }}</strong>
            <p>{{ step.text }}</p>
            <small>{{
              step.done
                ? step.page === 'display'
                  ? t('映射已保存 · 画面需实测')
                  : t('已就绪')
                : t('前往配置')
            }}</small>
          </div>
          <AppIcon name="chevron" :size="16" />
        </button>
      </div>
    </section>
    <!-- 2-Column Bento: Quick Controls + Live LAN Telemetry -->
    <div v-if="!displayOnly" class="dash-bento">
      <div class="dash-bento-card">
        <div class="dash-bento-head">
          <span>{{ t('快捷控制') }}</span>
        </div>
        <div class="dash-tile-grid">
          <button
            type="button"
            :class="['dash-tile', { 'is-on': state.config.clipboard }]"
            @click="$emit('navigate', 'sharing')"
          >
            <div>
              <div class="dash-tile-title">{{ t('跨端剪贴板') }}</div>
              <div class="dash-tile-meta">
                {{ state.config.clipboard ? t('含文件复制粘贴') : t('已关闭') }}
              </div>
            </div>
            <AppIcon name="clipboard" :size="16" />
          </button>

          <button
            type="button"
            :class="['dash-tile', { 'is-on': state.config.layoutSide !== 'off' }]"
            @click="$emit('navigate', 'pointer')"
          >
            <div>
              <div class="dash-tile-title">{{ t('边缘鼠标跨屏') }}</div>
              <div class="dash-tile-meta">{{ layoutSummary }}</div>
            </div>
            <AppIcon name="mouse" :size="16" />
          </button>

          <button
            type="button"
            :class="['dash-tile', { 'is-on': state.config.modifierMapping === 'common' }]"
            @click="$emit('navigate', 'pointer')"
          >
            <div>
              <div class="dash-tile-title">{{ t('修饰键映射') }}</div>
              <div class="dash-tile-meta">{{ modifierSummary }}</div>
            </div>
            <AppIcon name="keyboard" :size="16" />
          </button>

          <button
            type="button"
            class="dash-tile"
            @click="sourcePickerOpen = !sourcePickerOpen"
          >
            <div>
              <div class="dash-tile-title">{{ t('校正画面来源') }}</div>
              <div class="dash-tile-meta">{{ methodLabel }}</div>
            </div>
            <AppIcon name="refresh" :size="16" />
          </button>
        </div>
      </div>

      <div class="dash-bento-card">
        <div class="dash-bento-head">
          <span>{{ t('局域网链路') }}</span>
          <button type="button" class="text-button" @click="$emit('navigate', 'logs')">
            {{ t('诊断日志') }}
          </button>
        </div>
        <div class="dash-link-summary">
          <div class="dash-link-peer">
            <span class="dash-link-name">{{
              state.connected ? peerLabel : t('等待配对设备')
            }}</span>
            <span class="dash-bento-sub">{{
              state.connected ? t('TLS 1.3 加密直连') : t('等待与对端建立加密连接')
            }}</span>
          </div>
          <span :class="['dash-link-pill', { 'is-ok': state.connected }]">
            <i></i>{{ state.connected ? 'TLS 1.3' : t('未连接') }}
          </span>
        </div>
        <div class="dash-mini-feed">
          <div v-for="log in recentLogs" :key="log.id" class="dash-mini-item">
            <span class="dash-mini-msg">{{ translateRuntimeMessage(log.message) }}</span>
            <time class="dash-mini-time" :datetime="log.time">{{ formatLogTime(log.time) }}</time>
          </div>
          <div v-if="!recentLogs.length" class="dash-mini-item">
            <span class="dash-mini-msg">{{ t('暂无运行记录') }}</span>
          </div>
        </div>
      </div>
    </div>

    <div class="shortcut-strip">
      <span
        ><AppIcon name="keyboard" :size="18" />{{
          displayOnly || state.config.role === 'host'
            ? t('切换快捷键')
            : t('快捷键由键鼠提供端设置')
        }}<HelpTip v-if="!displayOnly" :label="t('快捷键说明')">
          <p>
            {{
              t('Mac 上 Alt 对应 Option；F 功能键可能需要同时按 Fn。异常时可尝试 Ctrl + Alt + Esc 恢复键鼠。')
            }}
          </p>
        </HelpTip></span
      >
      <div v-if="displayOnly || state.config.role === 'host'" class="keys">
        <kbd v-for="key in shortcut" :key="key">{{ key }}</kbd>
      </div>
      <button class="text-button" @click="$emit('navigate', 'sharing')">
        {{ displayOnly ? t('查看切换设置') : t('查看共享设置') }}<AppIcon name="chevron" :size="14" />
      </button>
    </div>
  </section>
</template>

<style scoped>
.standalone-activation {
  display: flex;
  align-items: center;
  gap: 18px;
  justify-content: space-between;
  flex-wrap: wrap;
}
.guidance-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 16px;
  padding: 14px 18px;
  border-radius: 12px;
  border: 1px solid var(--soft-border);
  background: var(--soft);
}
.guidance-banner.revert {
  border-color: #e5cba0;
  background: #fffaf0;
}
.guidance-copy {
  flex: 1 1 320px;
  min-width: 0;
}
.guidance-copy strong {
  display: block;
  font-size: 13px;
  color: var(--ink);
  margin-bottom: 4px;
}
.guidance-copy p {
  margin: 0;
  font-size: 12px;
  color: var(--ink-secondary);
  line-height: 1.6;
}
.guidance-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.dash-bento {
  display: grid;
  grid-template-columns: 1.25fr 1fr;
  gap: 14px;
  margin-bottom: 16px;
}
.dash-bento-card {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 12px;
  box-shadow: none;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.dash-bento-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--ink);
}
.dash-bento-sub {
  font-size: var(--text-xs);
  font-weight: 400;
  color: var(--muted);
}
.dash-tile-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.dash-tile {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--surface-subtle);
  color: var(--muted);
  text-align: left;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease;
}
.dash-tile:hover {
  border-color: var(--line-strong);
  background: var(--surface);
}
.dash-tile.is-on {
  background: var(--soft);
  border-color: var(--soft-border);
  color: var(--green);
}
.dash-tile-title {
  font-size: var(--text-base);
  font-weight: 500;
  color: var(--ink);
}
.dash-tile-meta {
  font-size: var(--text-xs);
  color: var(--muted);
  margin-top: 2px;
}
.dash-tile.is-on .dash-tile-meta {
  color: var(--green);
}
.dash-link-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.dash-link-peer {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.dash-link-name {
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dash-link-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface-subtle);
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--muted);
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}
.dash-link-pill > i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--muted);
}
.dash-link-pill.is-ok {
  border-color: var(--soft-border);
  background: var(--soft);
  color: var(--green);
}
.dash-link-pill.is-ok > i {
  background: var(--ok);
}
.dash-mini-feed {
  border-top: 1px solid var(--line);
  padding-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dash-mini-item {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  font-size: var(--text-xs);
  color: var(--ink-secondary);
  min-width: 0;
}
.dash-mini-msg {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dash-mini-time {
  flex-shrink: 0;
  font-size: var(--text-xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
@media (max-width: 720px) {
  .dash-bento {
    grid-template-columns: 1fr;
  }
}
</style>
