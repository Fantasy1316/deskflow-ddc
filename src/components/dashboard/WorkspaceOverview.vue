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
        :class="['computer-node', { active: localHasInput || localHasPicture, clickable: !disabled }]"
        :disabled="disabled"
        :title="disabled ? state.config.deviceName : t('点击切换到 {name}', { name: localDisplayName })"
        @click="$emit('switch', 'local')"
      >
        <div :class="['computer-icon', 'local', { focused: localHasInput }]">
          <AppIcon name="laptop" :size="34" /><span class="node-dot" :class="{ on: ready }"></span>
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
          <span v-if="localHasInput" class="state-chip input">{{ t('键鼠') }}</span>
          <span v-if="localHasPicture" class="state-chip picture">{{ t('画面') }}</span>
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
        </div>
      </button>
      <div class="connection-line" aria-hidden="true">
        <span></span><AppIcon name="switch" :size="18" /><span></span>
      </div>
      <div class="shared-display">
        <div class="display-bezel">
          <div class="display-surface">
            <span class="surface-orbit orbit-one" aria-hidden="true"></span
            ><span class="surface-orbit orbit-two" aria-hidden="true"></span
            ><span class="surface-orbit orbit-three" aria-hidden="true"></span>
            <div class="surface-label">
              <AppIcon name="monitor" :size="26" /><strong>{{ monitorName }}</strong
              ><small :title="picture">{{ picture }}</small>
            </div>
          </div>
          <i></i>
        </div>
        <div class="display-stand"></div>
        <div class="display-foot"></div>
      </div>
      <div class="connection-line" aria-hidden="true">
        <span></span><AppIcon name="switch" :size="18" /><span></span>
      </div>
      <button
        type="button"
        :class="['computer-node', { active: peerHasInput || peerHasPicture, clickable: !disabled }]"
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
        <div :class="['computer-icon', { focused: peerHasInput }]">
          <AppIcon name="laptop" :size="34" /><span
            class="node-dot"
            :class="{ on: state.connected }"
          ></span>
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
          <span v-if="peerHasInput" class="state-chip input">{{ t('键鼠') }}</span>
          <span v-if="peerHasPicture" class="state-chip picture">{{ t('画面') }}</span>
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
  box-shadow: 0 1px 2px rgba(20, 32, 26, 0.04);
  overflow: hidden;
  margin-bottom: 20px;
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
  font-size: 14px;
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
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 12px 24px 24px;
  min-height: 236px;
}
.computer-node {
  display: flex;
  align-items: center;
  flex-direction: column;
  width: 152px;
  max-width: 152px;
  min-width: 0;
  flex-shrink: 0;
  padding: 12px 8px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  transition:
    background-color var(--t-fast) var(--ease-out),
    border-color var(--t-fast) var(--ease-out),
    transform var(--t-fast) var(--ease-out);
}
.computer-node:disabled {
  opacity: 1;
  cursor: default;
}
.computer-node.clickable:hover {
  background: var(--surface-subtle);
  border-color: var(--line);
}
.computer-node.clickable:active {
  transform: scale(0.98);
}
.computer-node.active {
  background: var(--soft);
  border-color: var(--soft-border);
}
.computer-icon {
  width: 64px;
  height: 64px;
  border: 1px solid var(--line);
  border-radius: 16px;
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
  background: var(--soft);
  border-color: var(--soft-border);
  color: var(--green);
}
.computer-icon.focused {
  border-color: var(--green);
  box-shadow: 0 0 0 2px rgba(56, 94, 76, 0.16);
}
.node-dot {
  position: absolute;
  right: 4px;
  bottom: 4px;
  width: 8px;
  height: 8px;
  border: 2px solid var(--surface);
  background: #bcc6be;
  border-radius: 50%;
}
.computer-node strong {
  margin-top: 12px;
  font-size: 13px;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
  color: var(--ink);
}
.computer-node small {
  margin-top: 4px;
  font-size: 12px;
  color: var(--muted);
}
.node-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 8px;
}
.state-chip {
  font-size: 11px;
  font-weight: 600;
  border-radius: 5px;
  padding: 2px 6px;
}
.state-chip.input {
  background: var(--soft);
  color: var(--green);
  border: 1px solid var(--soft-border);
}
.state-chip.picture {
  background: #edf3e8;
  color: #48633d;
  border: 1px solid #d2e0c6;
}
.input-badge {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--ink-secondary);
  border: 1px solid var(--line);
  background: var(--surface-subtle);
  border-radius: 6px;
  padding: 2px 8px;
}
.connection-line {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #a9b7ae;
  flex: 1;
  max-width: 84px;
  min-width: 20px;
  margin-top: -40px;
}
.connection-line span {
  flex: 1;
  border-bottom: 1px dashed var(--line-strong);
}
.shared-display {
  width: 272px;
  min-width: 224px;
  display: flex;
  align-items: center;
  flex-direction: column;
  position: relative;
}
.display-bezel {
  background: #2f3e38;
  border-radius: 10px;
  padding: 6px 6px 12px;
  width: 100%;
  box-shadow: 0 6px 16px rgba(24, 38, 32, 0.08);
  position: relative;
}
.display-bezel > i {
  position: absolute;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: #8aa395;
  bottom: 4px;
  left: 50%;
  transform: translateX(-50%);
}
.display-surface {
  height: 156px;
  background: #ebf1e4;
  overflow: hidden;
  position: relative;
  border-radius: 4px;
}
.surface-orbit {
  position: absolute;
  display: block;
  border: 1px solid #d5e1c9;
  border-radius: 50%;
  width: 260px;
  height: 260px;
  left: 64px;
  top: -76px;
}
.orbit-two {
  width: 200px;
  height: 200px;
  left: 92px;
  top: -46px;
}
.orbit-three {
  width: 144px;
  height: 144px;
  left: 120px;
  top: -18px;
  background: rgba(214, 228, 200, 0.35);
}
.surface-label {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  padding: 16px;
  color: #365042;
  gap: 8px;
}
.surface-label strong {
  font-size: 14px;
  font-weight: 600;
  text-align: center;
  overflow-wrap: anywhere;
}
.surface-label small {
  font-size: 12px;
  letter-spacing: 0;
  color: #53695b;
  text-align: center;
  overflow-wrap: anywhere;
  line-height: 1.5;
}
.display-stand {
  height: 20px;
  width: 32px;
  background: linear-gradient(#5c6c63, #738379);
  clip-path: polygon(15% 0, 85% 0, 100% 100%, 0 100%);
}
.display-foot {
  height: 4px;
  width: 88px;
  border-radius: 4px 4px 2px 2px;
  background: #6f7f75;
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
  font-size: 13px;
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
  font-size: 12px;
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
  font-size: 12px;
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
