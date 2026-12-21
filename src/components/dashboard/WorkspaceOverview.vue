<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '../AppIcon.vue'
import type { Snapshot } from '../../shared/types'
import {
  deviceName,
  displayMappingValid,
  pictureCommandLabel,
  shortDeviceName,
} from '../../shared/workspace'
import { t } from '../../i18n'
const props = defineProps<{ state: Snapshot; busy: boolean }>()
defineEmits<{
  switch: [target: 'local' | 'peer']
  lockPeer: []
  navigate: [page: string]
  detectSource: []
  confirmSource: []
}>()
const displayOnly = computed(() => props.state.config.mode === 'display-only')
const ready = computed(() =>
  displayOnly.value
    ? props.state.running && displayMappingValid(props.state.config)
    : props.state.connected && props.state.engine === 'ready',
)
const disabled = computed(
  () =>
    !ready.value ||
    props.busy ||
    props.state.switching ||
    props.state.displaySource?.kind === 'checking',
)
const localDisplayName = computed(() => shortDeviceName(props.state.config.deviceName))
const peerDisplayName = computed(() =>
  displayOnly.value
    ? t('另一输入设备')
    : shortDeviceName(props.state.peer?.name) || t('另一台电脑'),
)
const localHasInput = computed(
  () => !displayOnly.value && ready.value && props.state.activeDeviceId === props.state.deviceId,
)
const peerHasInput = computed(
  () =>
    !displayOnly.value &&
    ready.value &&
    !!props.state.peer?.id &&
    props.state.activeDeviceId === props.state.peer.id,
)
const localHasPicture = computed(() =>
  props.state.displayStatus === 'commanded' &&
  (displayOnly.value
    ? props.state.displayTarget === 'local'
    : props.state.displayDeviceId === props.state.deviceId),
)
const peerHasPicture = computed(() =>
  props.state.displayStatus === 'commanded' &&
  (displayOnly.value
    ? props.state.displayTarget === 'peer'
    : !!props.state.peer?.id && props.state.displayDeviceId === props.state.peer.id),
)
const activeName = computed(() =>
  props.state.activeDeviceId
    ? deviceName(props.state, props.state.activeDeviceId)
    : t('尚未建立键鼠共享'),
)
const controlLabel = computed(() =>
  displayOnly.value
    ? props.state.switching
      ? t('正在发送输入源指令…')
      : t('仅切换画面 · 键鼠不转移')
    : props.state.switching
      ? t('正在协调切换…')
      : t('键鼠：{name}', { name: activeName.value }),
)
const localActionLabel = computed(() => (displayOnly.value ? t('切到本机输入') : t('切到本机')))
const peerActionLabel = computed(() => (displayOnly.value ? t('切到另一输入') : t('切到对端')))
const sourceActionsVisible = computed(
  () =>
    !displayOnly.value &&
    props.state.connected &&
    !!props.state.peer &&
    props.state.displaySource?.kind !== 'checking' &&
    props.state.displaySource?.kind !== 'unknown' &&
    props.state.displayStatus === 'commanded' &&
    !!props.state.displayDeviceId,
)
const sourceActionsDisabled = computed(
  () => props.busy || props.state.switching || !!props.state.emergencyStopping,
)
const monitorName = computed(
  () =>
    (props.state.config.displayMethod === 'peer-ddc'
      ? t('由对端代理 DDC')
      : props.state.config.displayMethod === 'signal'
        ? props.state.outputDisplays?.find((m) => m.id === props.state.config.outputId)?.name
        : undefined) ||
    props.state.monitors.find((m) => m.id === props.state.config.displayId)?.name ||
    (props.state.config.displayId ? t('已配置的显示器') : t('等待选择显示器')),
)
const picture = computed(() => pictureCommandLabel(props.state))
const videoMode = computed(() =>
  props.state.config.role === 'host'
    ? props.state.config.crossScreenVideo
    : (props.state.sessionLayout?.video ?? 'manual'),
)
const connectionLabel = computed(() =>
  displayOnly.value
    ? props.state.running
      ? t('显示器切换已启用')
      : t('等待启用显示器切换')
    : props.state.engine === 'error'
      ? t('引擎连接失败')
      : ready.value
        ? t('共享运行中')
        : props.state.connected
          ? t('键鼠引擎连接中')
          : props.state.running
            ? t('等待建立连接')
            : t('尚未开始共享'),
)
const rttTone = computed(() => {
  const ms = props.state.controlRttMs
  if (ms == null || ms <= 0) return ''
  if (ms < 15) return 'good'
  if (ms <= 50) return 'warn'
  return 'slow'
})
const methodBadge = computed(() =>
  props.state.config.displayMethod === 'peer-ddc'
    ? t('对端代理 DDC')
    : props.state.config.displayMethod === 'signal'
      ? 'Signal Switch'
      : 'DDC/CI',
)
const clipboardProgress = computed(() => {
  const sync = props.state.clipboardSync
  if (!sync || sync.kind !== 'syncing') return 0
  return Math.max(0, Math.min(100, sync.percent ?? 0))
})
</script>
<template>
  <section class="workspace-card" aria-labelledby="workspace-title">
    <div class="workspace-caption">
      <h2 id="workspace-title" class="subtle-label">
        <i class="tiny-dot" :class="{ on: ready }"></i>{{ t('共享工作空间') }}
      </h2>
      <div class="caption-badges">
        <span
          v-if="!displayOnly && ready && state.controlRttMs != null && state.controlRttMs > 0"
          :class="['rtt-badge', rttTone]"
          :title="t('局域网控制链路延迟')"
        >
          <i></i>{{ state.controlRttMs }} ms
        </span>
        <span class="light-badge">{{ connectionLabel }}</span>
      </div>
    </div>
    <div class="workspace-visual">
      <button
        type="button"
        :class="[
          'computer-node',
          {
            active: localHasInput || localHasPicture,
            'has-picture': localHasPicture,
            clickable: !disabled,
          },
        ]"
        :disabled="disabled"
        :title="disabled ? state.config.deviceName : t('点击切换到 {name}', { name: localDisplayName })"
        @click="$emit('switch', 'local')"
      >
        <div class="node-head">
          <span class="input-badge">{{
            t('输入源 {value}', {
              value:
                state.config.displayMethod === 'peer-ddc'
                  ? t('对端代理')
                  : state.config.displayMethod === 'signal'
                    ? t('自动选源')
                    : (state.config.localInput ?? t('待配置')),
            })
          }}</span>
          <span class="node-live-dot" :class="{ 'is-ok': ready }"></span>
        </div>
        <div :class="['computer-icon', 'local', { focused: localHasInput }]">
          <AppIcon name="laptop" :size="28" />
        </div>
        <strong :title="state.config.deviceName">{{ localDisplayName }}</strong
        ><small
          >{{ t('本机') }} ·
          {{
            displayOnly
              ? t('仅控制输入源')
              : state.config.role === 'host'
                ? t('提供键鼠')
                : t('接收键鼠')
          }}</small
        >
        <div class="node-badges">
          <span v-if="localHasPicture" class="state-chip picture">{{ t('画面') }}</span>
          <span v-if="localHasInput" class="state-chip input">{{ t('键鼠') }}</span>
          <span v-if="!displayOnly && !localHasInput && !localHasPicture" class="state-chip idle">{{
            t('待命')
          }}</span>
        </div>
      </button>

      <div
        :class="['connection-line', 'from-local', { 'signal-active': localHasPicture }]"
        aria-hidden="true"
      >
        <span class="trace-rail"></span>
        <span class="trace-node">
          <AppIcon v-if="!localHasPicture" name="switch" :size="13" />
          <i v-else class="trace-arrow"></i>
        </span>
        <span class="trace-rail"></span>
      </div>

      <div :class="['shared-display', { switching: state.switching }]">
        <div class="display-bezel">
          <div class="display-surface">
            <div class="surface-sheen" aria-hidden="true"></div>
            <div class="surface-label">
              <span class="surface-mode-chip">{{ methodBadge }}</span>
              <strong :title="monitorName">{{ monitorName }}</strong>
              <small :title="picture"><i class="source-dot"></i><span>{{ picture }}</span></small>
            </div>
          </div>
          <i class="bezel-led" :class="{ switching: state.switching, ready }"></i>
        </div>
        <div class="display-stand"></div>
        <div class="display-foot"></div>
      </div>

      <div
        :class="['connection-line', 'from-peer', { 'signal-active': peerHasPicture }]"
        aria-hidden="true"
      >
        <span class="trace-rail"></span>
        <span class="trace-node">
          <AppIcon v-if="!peerHasPicture" name="switch" :size="13" />
          <i v-else class="trace-arrow"></i>
        </span>
        <span class="trace-rail"></span>
      </div>

      <button
        type="button"
        :class="[
          'computer-node',
          {
            active: peerHasInput || peerHasPicture,
            'has-picture': peerHasPicture,
            clickable: !disabled,
          },
        ]"
        :disabled="disabled"
        :title="
          disabled
            ? displayOnly
              ? t('另一输入设备')
              : state.peer?.name || t('另一台电脑')
            : t('点击切换到 {name}', { name: peerDisplayName })
        "
        @click="$emit('switch', 'peer')"
      >
        <div class="node-head">
          <span class="input-badge">{{
            t('输入源 {value}', {
              value:
                state.config.displayMethod === 'peer-ddc'
                  ? t('对端代理')
                  : state.config.displayMethod === 'signal'
                    ? t('自动选源')
                    : (state.config.peerInput ?? t('待配置')),
            })
          }}</span>
          <span class="node-live-dot" :class="{ 'is-ok': state.connected }"></span>
        </div>
        <div :class="['computer-icon', { focused: peerHasInput }]">
          <AppIcon name="laptop" :size="28" />
        </div>
        <strong :title="displayOnly ? t('另一输入设备') : state.peer?.name || t('另一台电脑')">{{
          peerDisplayName
        }}</strong
        ><small
          >{{
            displayOnly ? t('无需运行对端应用') : state.connected ? t('已连接') : t('等待连接')
          }}<template v-if="!displayOnly">
            · {{ state.config.role === 'host' ? t('接收键鼠') : t('提供键鼠') }}</template
          ></small
        >
        <div class="node-badges">
          <span v-if="peerHasPicture" class="state-chip picture">{{ t('画面') }}</span>
          <span v-if="peerHasInput" class="state-chip input">{{ t('键鼠') }}</span>
          <span v-if="!displayOnly && !peerHasInput && !peerHasPicture" class="state-chip idle">{{
            t('待命')
          }}</span>
        </div>
      </button>
    </div>
    <div class="workspace-controls">
      <div class="active-label">
        <span class="pulse-dot" :class="{ on: ready }"></span
        ><span :title="controlLabel">{{ controlLabel }}</span>
      </div>
      <div class="button-group">
        <button
          v-if="
            !displayOnly &&
            state.config.role === 'host' &&
            state.peer?.platform === 'win32' &&
            state.peer.lockControl
          "
          class="button secondary compact"
          :title="t('锁定 {name}', { name: peerDisplayName })"
          :disabled="!ready || busy"
          @click="$emit('lockPeer')"
        >
          <AppIcon name="lock" :size="15" /><span class="button-label">{{ t('锁定 Windows') }}</span></button
        ><button
          :class="['button', localHasPicture ? 'secondary' : 'primary', 'compact']"
          :title="t('切到 {name}', { name: localDisplayName })"
          :disabled="disabled"
          @click="$emit('switch', 'local')"
        >
          <span class="button-label">{{ localActionLabel }}</span></button
        ><button
          :class="['button', localHasPicture ? 'primary' : 'secondary', 'compact']"
          :title="t('切到 {name}', { name: peerDisplayName })"
          :disabled="disabled"
          @click="$emit('switch', 'peer')"
        >
          <AppIcon name="switch" :size="16" /><span class="button-label">{{
            peerActionLabel
          }}</span>
        </button>
      </div>
    </div>
    <div v-if="state.clipboardSync" :class="['clipboard-sync-bar', state.clipboardSync.kind]">
      <div class="clipboard-sync-row">
        <span class="clipboard-sync-text">{{ state.clipboardSync.message }}</span>
        <span
          v-if="state.clipboardSync.kind === 'syncing' && state.clipboardSync.percent != null"
          class="clipboard-sync-pct"
          >{{ clipboardProgress }}%</span
        >
      </div>
      <div v-if="state.clipboardSync.kind === 'syncing'" class="clipboard-sync-track">
        <div class="clipboard-sync-fill" :style="{ width: clipboardProgress + '%' }"></div>
      </div>
    </div>
    <div class="workspace-note">
      <span>{{
        displayOnly
          ? t('单机 DDC 切屏 · 不启动键鼠共享')
          : !ready
            ? t('控制连接与键鼠引擎就绪后可切换，请先完成配对并开始共享。')
            : videoMode === 'manual'
              ? t('边缘只转移键鼠，画面由快捷键或按钮切换')
              : videoMode === 'keep'
                ? t('按独立屏幕配置转移键鼠')
                : t('已启用鼠标跨屏时跟随切换画面')
      }}</span>
      <div class="workspace-note-actions">
        <button
          v-if="sourceActionsVisible && state.config.displayMethod !== 'signal'"
          type="button"
          class="text-button"
          :disabled="sourceActionsDisabled"
          @click="$emit('detectSource')"
        >
          {{ t('重新检测') }}
        </button>
        <button
          v-if="sourceActionsVisible"
          type="button"
          class="text-button"
          :disabled="sourceActionsDisabled"
          @click="$emit('confirmSource')"
        >
          {{ t('确认画面') }}
        </button>
        <button type="button" class="text-button" @click="$emit('navigate', 'display')">
          {{ t('显示器配置') }}<AppIcon name="chevron" :size="14" />
        </button>
      </div>
    </div>
  </section>
</template>
<style scoped>
.workspace-card {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 12px;
  box-shadow: none;
  overflow: hidden;
  margin-bottom: 16px;
}
.workspace-caption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 24px;
}
.subtle-label {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--ink);
  letter-spacing: 0;
}
.tiny-dot {
  width: 6px;
  height: 6px;
  background: #9ca8a1;
}
.caption-badges {
  display: flex;
  align-items: center;
  gap: 8px;
}
.rtt-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--soft);
  border: 1px solid var(--soft-border);
  color: var(--green);
}
.rtt-badge > i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ok);
}
.rtt-badge.warn {
  background: #fbf6e8;
  border-color: #ecdcb6;
  color: var(--warn);
}
.rtt-badge.warn > i {
  background: #c99224;
}
.rtt-badge.slow {
  background: #fdf0ee;
  border-color: #efd0ca;
  color: var(--danger);
}
.rtt-badge.slow > i {
  background: #d15342;
}
.light-badge {
  font-size: 12px;
  font-weight: 500;
  background: var(--surface-subtle);
  border: 1px solid var(--line);
  color: var(--ink-secondary);
  padding: 4px 10px;
  border-radius: 6px;
}
.workspace-visual {
  display: flex;
  align-items: stretch;
  justify-content: center;
  gap: 0;
  padding: 22px 24px 26px;
  min-height: 220px;
  border-top: 1px solid var(--line);
  background: var(--surface-subtle);
}
.computer-node {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-direction: column;
  width: 204px;
  max-width: 204px;
  min-width: 0;
  flex-shrink: 0;
  padding: 12px 14px 14px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  box-shadow: none;
  transition:
    background-color var(--t-fast) var(--ease-out),
    border-color var(--t-fast) var(--ease-out);
}
.computer-node:disabled {
  opacity: 1;
  cursor: default;
}
.computer-node.clickable:hover {
  border-color: var(--line-strong);
  background: var(--surface);
}
.computer-node.active {
  border-color: var(--ink);
  box-shadow: none;
}
.computer-node.has-picture {
  border-color: var(--ink);
  box-shadow: none;
}
.node-head {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}
.node-live-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--line-strong);
  flex-shrink: 0;
}
.node-live-dot.is-ok {
  background: var(--ok);
  box-shadow: none;
}
.computer-icon {
  width: 44px;
  height: 44px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--muted);
  position: relative;
  transition:
    border-color var(--t-fast) var(--ease-out),
    background-color var(--t-fast) var(--ease-out);
}
.computer-icon.local {
  background: var(--surface-subtle);
  border-color: var(--line-strong);
  color: var(--ink);
}
.computer-icon.focused {
  border-color: var(--ink);
  box-shadow: none;
}
.computer-node strong {
  margin-top: 10px;
  font-size: var(--text-base);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
  color: var(--ink);
}
.computer-node small {
  margin-top: 3px;
  font-size: var(--text-xs);
  color: var(--muted);
}
.node-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 10px;
  min-height: 24px;
}
.state-chip {
  font-size: var(--text-xs);
  font-weight: 500;
  border-radius: 999px;
  padding: 2px 9px;
}
.state-chip.input {
  background: var(--soft);
  color: var(--green);
  border: 1px solid var(--soft-border);
}
.state-chip.picture {
  background: var(--green);
  color: #ffffff;
  border: 1px solid var(--green);
}
.state-chip.idle {
  background: var(--surface-subtle);
  color: var(--muted);
  border: 1px solid var(--line);
}
:root[data-theme='dark'] .state-chip.picture {
  color: #111113;
}
.input-badge {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--ink-secondary);
  border: 1px solid var(--line);
  background: var(--surface-subtle);
  border-radius: 6px;
  padding: 2px 7px;
  max-width: 156px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.connection-line {
  display: flex;
  align-items: center;
  align-self: center;
  color: var(--muted);
  flex: 1;
  max-width: 72px;
  min-width: 32px;
  margin-top: -16px;
  position: relative;
}
.trace-rail {
  flex: 1;
  height: 0;
  border-bottom: 1.5px dashed var(--line-strong);
  transition: border-color 0.2s ease, background-color 0.2s ease;
}
.trace-node {
  width: 24px;
  height: 24px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface);
  display: grid;
  place-items: center;
  color: var(--muted);
  flex-shrink: 0;
  box-shadow: none;
}
.connection-line.signal-active .trace-rail {
  height: 1.5px;
  border-bottom: none;
  background: var(--ink);
}
.connection-line.from-peer.signal-active .trace-rail {
  background: var(--ink);
}
.connection-line.signal-active .trace-node {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--surface);
  box-shadow: none;
}
.trace-arrow {
  display: block;
  width: 6px;
  height: 6px;
  border-top: 1.75px solid currentColor;
  border-right: 1.75px solid currentColor;
  transform: translateX(-1px) rotate(45deg);
}
.connection-line.from-peer .trace-arrow {
  transform: translateX(1px) rotate(-135deg);
}
.shared-display {
  width: 280px;
  min-width: 236px;
  align-self: center;
  display: flex;
  align-items: center;
  flex-direction: column;
  position: relative;
}
.display-bezel {
  background: var(--surface);
  border: 1.5px solid var(--line-strong);
  border-radius: 10px;
  padding: 4px 4px 12px;
  width: 100%;
  box-shadow: none;
  position: relative;
}
.bezel-led {
  position: absolute;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--line-strong);
  bottom: 3.5px;
  left: 50%;
  transform: translateX(-50%);
}
.bezel-led.ready {
  background: var(--ok);
  box-shadow: none;
}
.bezel-led.switching {
  background: var(--warn);
  box-shadow: none;
}
.display-surface {
  height: 142px;
  background: var(--surface-subtle);
  border: 1px solid var(--line);
  overflow: hidden;
  position: relative;
  border-radius: 6px;
  box-shadow: none;
}
.surface-sheen {
  display: none;
}
.surface-label {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  padding: 12px 14px;
  color: var(--ink);
  gap: 8px;
}
.surface-mode-chip {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--ink-secondary);
  background: rgba(16, 30, 24, 0.045);
  border: 1px solid var(--line);
  border-radius: 5px;
  padding: 1px 7px;
}
:root[data-theme='dark'] .surface-mode-chip {
  background: rgba(255, 255, 255, 0.06);
}
.surface-label strong {
  font-size: var(--text-md);
  font-weight: 600;
  text-align: center;
  color: var(--ink);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.surface-label small {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-xs);
  font-weight: 500;
  letter-spacing: 0;
  color: var(--green);
  background: var(--soft);
  border: 1px solid var(--soft-border);
  border-radius: 999px;
  padding: 3px 10px;
  max-width: 100%;
  line-height: 1.4;
}
.surface-label small > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.source-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ok);
  flex-shrink: 0;
}
.display-stand {
  height: 16px;
  width: 28px;
  background: var(--line-strong);
  clip-path: polygon(16% 0, 84% 0, 100% 100%, 0 100%);
}
.display-foot {
  height: 4px;
  width: 84px;
  border-radius: 999px;
  background: var(--line-strong);
  box-shadow: none;
}
.display-caption {
  margin-top: 12px;
  font-size: 12px;
  color: var(--muted);
  text-align: center;
  line-height: 1.5;
}
.workspace-controls {
  border-top: 1px solid var(--line);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: nowrap;
  padding: 16px 24px;
  background: var(--surface-subtle);
}
.active-label {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ink-secondary);
  font-size: var(--text-sm);
  min-width: 0;
  flex: 1;
}
.active-label > span:last-child {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pulse-dot {
  width: 6px;
  height: 6px;
  flex-shrink: 0;
}
.button-group {
  min-width: 0;
  max-width: 72%;
  flex-wrap: nowrap;
  margin-left: auto;
}
.button-group .button {
  min-width: 0;
  max-width: 200px;
  height: 36px;
  padding: 0 14px;
  white-space: nowrap;
  text-align: left;
}
.button-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.button-group .button > svg {
  flex-shrink: 0;
}
.clipboard-sync-bar {
  padding: 12px 24px;
  border-top: 1px solid var(--line);
  background: var(--soft);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.clipboard-sync-bar.failed,
.clipboard-sync-bar.tooLarge {
  background: #fdf5f2;
}
.clipboard-sync-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12px;
  color: var(--ink);
}
.clipboard-sync-bar.failed .clipboard-sync-row,
.clipboard-sync-bar.tooLarge .clipboard-sync-row {
  color: var(--danger);
}
.clipboard-sync-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.clipboard-sync-pct {
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  color: var(--green);
}
.clipboard-sync-track {
  height: 4px;
  border-radius: 999px;
  background: #d8e5d6;
  overflow: hidden;
}
.clipboard-sync-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--green);
  transition: width var(--t-fast) var(--ease-out);
}
.workspace-note {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 24px;
  border-top: 1px solid var(--line);
  font-size: var(--text-xs);
  color: var(--muted);
  line-height: 1.6;
  flex-wrap: wrap;
}
.workspace-note-actions {
  display: inline-flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}
.workspace-note .text-button {
  font-size: var(--text-xs);
}
@media (min-width: 1350px) {
  .workspace-visual {
    padding-top: 20px;
    padding-bottom: 28px;
  }
  .shared-display {
    width: 296px;
  }
  .display-surface {
    height: 168px;
  }
}
@media (max-width: 1050px) {
  .workspace-visual {
    gap: 12px;
    padding: 12px 20px 24px;
  }
  .computer-node {
    width: 128px;
  }
  .shared-display {
    width: 232px;
    min-width: 208px;
  }
  .connection-line {
    min-width: 12px;
  }
}
@media (max-width: 760px) {
  .workspace-visual {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  .shared-display {
    order: -1;
    grid-column: 1 / -1;
    width: min(100%, 272px);
    min-width: 0;
    max-width: none;
    margin: 0 auto;
  }
  .connection-line {
    display: none;
  }
  .computer-node {
    width: 100%;
    max-width: none;
  }
  .workspace-controls,
  .workspace-caption,
  .workspace-note {
    padding-left: 16px;
    padding-right: 16px;
  }
  .button-group {
    margin-left: 0;
    max-width: 100%;
    width: 100%;
  }
  .workspace-controls {
    flex-wrap: wrap;
  }
  .active-label {
    flex-basis: 100%;
  }
  .button-group .button {
    flex: 1;
    max-width: none;
  }
}
</style>
