<script setup lang="ts">
import { platformLabel } from '../shared/workspace'
import { computed, onMounted, onUnmounted, shallowRef } from 'vue'
import AppIcon from './AppIcon.vue'
import DeviceDiscovery from './DeviceDiscovery.vue'
import SettingsLock from './SettingsLock.vue'
import type { DiscoveredDevice } from '../shared/types'
import { z } from 'zod'
import { useConfigDraft } from '../composables/useConfigDraft'
import type { Action, Config, Snapshot } from '../shared/types'
import { canStartSharing, formatShortPin } from '../shared/pairing'
import { t } from '../i18n'
const props = defineProps<{
  state: Snapshot
  busy: boolean
  connect: (config: Config, pairingCode?: string) => Promise<boolean>
}>()
const emit = defineEmits<{ action: [action: Action] }>()
const { draft, value } = useConfigDraft(() => props.state.config)
const pairingCode = shallowRef(''),
  showCode = shallowRef(false),
  now = shallowRef(Date.now())
let pinTimer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  pinTimer = setInterval(() => {
    now.value = Date.now()
  }, 1000)
})
onUnmounted(() => {
  if (pinTimer) clearInterval(pinTimer)
})
const shortPinFormatted = computed(() => formatShortPin(props.state.shortPairingCode))
const shortPinSecondsLeft = computed(() => {
  const expires = props.state.shortPairingExpiresAt
  if (!expires) return 0
  return Math.max(0, Math.ceil((expires - now.value) / 1000))
})
const shortPinCountdown = computed(() => {
  const s = shortPinSecondsLeft.value
  if (s <= 0) return t('已过期')
  const m = Math.floor(s / 60)
  const r = String(s % 60).padStart(2, '0')
  return t('{time} 后过期', { time: `${m}:${r}` })
})
const dirty = computed(() => JSON.stringify(value()) !== JSON.stringify(props.state.config))
const locked = computed(() => props.busy || props.state.running)
const canStart = computed(() =>
  canStartSharing({ ...props.state, config: value() }, pairingCode.value),
)
const fallbackText = computed({
  get: () => (draft.fallbackIps ?? []).join(', '),
  set: (text: string) => {
    draft.fallbackIps = text.split(/[,，;；\s]+/).filter(Boolean)
  },
})
function chooseDevice(device: DiscoveredDevice) {
  draft.peerAddress = device.hostname
  draft.controlPort = device.port
  draft.fallbackIps = [...device.addresses]
}
const valid = computed(
  () =>
    draft.deviceName.trim().length > 0 &&
    draft.controlPort !== draft.deskflowPort &&
    z
      .array(z.string().ip())
      .max(8)
      .safeParse(draft.fallbackIps ?? []).success,
)
async function connectDevices() {
  if (props.busy || props.state.running || !valid.value || !canStart.value) return
  const success = await props.connect(
    value(),
    draft.role === 'client' ? pairingCode.value.trim() : undefined,
  )
  if (success) pairingCode.value = ''
}
</script>
<template>
  <section>
    <div class="page-heading">
      <div>
        <h1>{{ t('设备与配对') }}</h1>
      </div>
    </div>
    <SettingsLock v-if="state.running" :busy="busy" @stop="emit('action', { type: 'stop' })" />
    <form @submit.prevent="emit('action', { type: 'save', config: value() })">
      <div class="panel">
        <div class="panel-heading">
          <span class="section-icon"><AppIcon name="laptop" /></span>
          <div>
            <h2>{{ t('本机身份') }}</h2>
            <p>{{ t('名称只用于识别设备，Mac 和 Windows 都可以提供键鼠。') }}</p>
          </div>
        </div>
        <label class="field"
          ><span>{{ t('设备名称') }}</span
          ><input
            v-model="draft.deviceName"
            maxlength="48"
            :disabled="locked"
            required
            :placeholder="t('例如：工作电脑')"
        /></label>
        <span class="field-label">{{ t('键盘鼠标连接在哪里？') }}</span>
        <div class="role-grid">
          <label :class="['role-card', { selected: draft.role === 'host', disabled: locked }]"
            ><input v-model="draft.role" type="radio" value="host" :disabled="locked" /><span
              class="role-icon"
              ><AppIcon name="keyboard" :size="24" /></span
            ><strong>{{ t('连接在这台电脑') }}</strong
            ><small>{{ t('本机提供键鼠，另一台接收控制') }}</small
            ><span class="radio-indicator"></span></label
          ><label :class="['role-card', { selected: draft.role === 'client', disabled: locked }]"
            ><input v-model="draft.role" type="radio" value="client" :disabled="locked" /><span
              class="role-icon"
              ><AppIcon name="mouse" :size="24" /></span
            ><strong>{{ t('连接在另一台电脑') }}</strong
            ><small>{{ t('本机接收另一台电脑的键鼠控制') }}</small
            ><span class="radio-indicator"></span
          ></label>
        </div>
        <div class="form-footer">
          <span>{{
            state.running
              ? t('修改配置前，请先停止共享。')
              : dirty
                ? t('有未保存的修改')
                : t('配置已保存')
          }}</span
          ><button type="submit" class="button primary" :disabled="locked || !valid || !dirty">
            {{ t('保存设备设置') }}
          </button>
        </div>
      </div>
    </form>
    <div class="panel">
      <div class="panel-heading">
        <span class="section-icon"><AppIcon name="link" /></span>
        <div>
          <h2>{{ draft.role === 'host' ? t('等待另一台电脑加入') : t('加入键鼠提供端') }}</h2>
          <p>
            {{
              draft.role === 'host'
                ? t('在另一台电脑安装 Deskflow DDC，选择接收键鼠，再填写以下信息。')
                : state.hasSavedPairing
                  ? t('已保存配对，可直接开始共享；需要连接其他电脑时，请填写新地址和配对码。')
                  : t('查找并选择键鼠提供端，或手动填写主机名和备用 IP，再输入配对码。')
            }}
          </p>
        </div>
        <span v-if="state.connected" class="badge success">{{ t('已连接') }}</span>
      </div>
      <template v-if="draft.role === 'host'"
        ><div class="pairing-details">
          <div class="connection-address">
            <span class="field-label">{{ t('本机主机名') }}</span
            ><strong class="copyable-text">{{ state.hostname || t('暂未获取') }}</strong
            ><span class="field-label">{{ t('备用 IP') }}</span
            ><strong class="copyable-text">{{
              state.addresses.join(' / ') || t('暂未获取')
            }}</strong
            ><small>{{
              t('控制端口 {controlPort} · 键鼠端口 {deskflowPort}', {
                controlPort: state.config.controlPort,
                deskflowPort: state.config.deskflowPort,
              })
            }}</small>
          </div>
          <div class="pairing-secret">
            <span class="field-label">{{ t('6 位短配对码（推荐）') }}</span>
            <div class="short-pin-row">
              <div
                :class="['rd-digit-cells', 'short-pin-code', { expired: shortPinSecondsLeft <= 0 }]"
                :aria-label="state.preview ? '482 917' : shortPinFormatted"
              >
                <template
                  v-for="(ch, idx) in (state.preview ? '482917' : shortPinFormatted.replace(/\s+/g, '')).split('')"
                  :key="idx"
                >
                  <span v-if="idx === 3" class="rd-digit-sep" aria-hidden="true"></span>
                  <span class="rd-digit-cell">{{ ch }}</span>
                </template>
              </div>
              <span v-if="!state.preview" class="badge neutral">{{ shortPinCountdown }}</span>
            </div>
            <div>
              <button
                class="text-button"
                :disabled="busy || state.preview || shortPinSecondsLeft <= 0"
                @click="emit('action', { type: 'copyShortPairing' })"
              >
                <AppIcon name="copy" :size="14" />{{ t('复制短码') }}</button
              ><button
                class="text-button"
                :disabled="busy || state.preview"
                @click="emit('action', { type: 'refreshShortPairing' })"
              >
                <AppIcon name="refresh" :size="14" />{{ t('刷新短码') }}
              </button>
            </div>
            <p class="hint">
              {{ t('3 分钟有效，连续输错 5 次自动作废；认证后会自动下发 256 位长期加密密钥。') }}
            </p>
            <details class="legacy-pairing-key">
              <summary>{{ t('完整 256 位配对密钥（兼容旧版 SB1-）') }}</summary>
              <code :class="{ 'copyable-text': showCode && !state.preview }">{{
                state.preview
                  ? t('请在桌面 App 中生成')
                  : showCode
                    ? state.pairingCode
                    : '•••••••• •••••••• ••••••••'
              }}</code>
              <div class="legacy-key-actions">
                <button class="text-button" @click="showCode = !showCode">
                  {{ showCode ? t('隐藏') : t('显示') }}</button
                ><button
                  class="text-button"
                  :disabled="busy || state.preview"
                  @click="emit('action', { type: 'copyPairing' })"
                >
                  <AppIcon name="copy" :size="14" />{{ t('复制') }}</button
                ><button
                  class="text-button"
                  :disabled="locked || state.preview"
                  @click="emit('action', { type: 'rotatePairing' })"
                >
                  {{ t('重新生成') }}
                </button>
              </div>
            </details>
          </div>
        </div>
        <p class="hint">
          {{ t('配对码用于认证这两台设备。请只在你自己的另一台电脑上输入。') }}
        </p></template
      >
      <template v-else>
        <DeviceDiscovery
          :devices="state.discoveredDevices ?? []"
          :searching="!!state.discovering"
          :disabled="locked"
          @refresh="emit('action', { type: 'discover' })"
          @select="chooseDevice"
        />
        <div class="two-fields">
          <label class="field"
            ><span>{{ t('提供端主机名（也可填写 IP）') }}</span
            ><input
              v-model="draft.peerAddress"
              :disabled="locked"
              :placeholder="t('例如：工作电脑.local')" /></label
          ><label class="field"
            ><span>{{ state.hasSavedPairing ? t('配对码（可选）') : t('配对码') }}</span
            ><input
              v-model="pairingCode"
              :disabled="locked"
              autocomplete="off"
              spellcheck="false"
              :placeholder="
                state.hasSavedPairing
                  ? t('已保存配对，留空复用')
                  : t('输入 6 位数字短码，或粘贴 SB1- 完整密钥')
              "
          /></label>
        </div>
        <label class="field fallback-address"
          ><span>{{ t('备用 IP（可选，用逗号分隔，最多 8 个）') }}</span
          ><input
            v-model="fallbackText"
            :disabled="locked"
            :placeholder="t('例如：192.168.1.10')"
          /><small>{{
            t('每次重连会重新解析主机名；解析失败时尝试发现的地址、备用 IP 和上次已认证地址。')
          }}</small></label
        >
        <p v-if="dirty" class="hint">
          {{ t('地址或设备设置已修改；点击下方“保存并连接”会先保存，再建立连接。') }}
        </p></template
      >
      <div v-if="state.peer" class="paired-device">
        <span class="device-avatar"><AppIcon name="laptop" /></span>
        <div>
          <strong>{{ state.peer.name }}</strong
          ><small
            >{{ platformLabel(state.peer.platform) }} ·
            {{ state.connected ? t('控制连接已认证') : t('当前离线') }}</small
          >
        </div>
        <AppIcon name="shield" :size="20" />
      </div>
      <p v-if="!state.running && !canStart" class="hint">
        {{ t('首次配对需要填写提供端地址和完整配对码。已保存的配对可以留空复用。') }}
      </p>
      <div class="form-footer">
        <span>{{
          state.engine === 'error'
            ? t('引擎连接失败，请查看活动记录；处理后停止共享再重试。')
            : state.connected
              ? state.engine === 'ready'
                ? t('键鼠引擎已连接')
                : t('正在连接键鼠引擎…')
              : state.running
                ? t('等待对端连接，请保持两端 App 运行。')
                : t('开始前，请让显示器显示键鼠提供端的画面。')
        }}</span
        ><button
          v-if="state.running"
          class="button secondary"
          :disabled="busy"
          @click="emit('action', { type: 'stop' })"
        >
          <AppIcon name="power" :size="16" />{{ t('停止共享') }}</button
        ><button
          v-else
          class="button primary"
          :disabled="busy || !valid || !canStart"
          @click="connectDevices"
        >
          <AppIcon name="link" :size="16" />{{
            dirty
              ? t('保存并连接')
              : draft.role === 'host'
                ? t('开始等待连接')
                : state.hasSavedPairing
                  ? t('开始共享')
                  : t('配对并开始共享')
          }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.fallback-address {
  margin-top: 20px;
}
.short-pin-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 6px 0 8px;
}
.short-pin-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 26px;
  letter-spacing: 3px;
  color: var(--green);
}
.short-pin-code.expired {
  color: var(--muted);
  text-decoration: line-through;
}
.legacy-pairing-key {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed var(--line);
  font-size: 12px;
  color: var(--muted);
}
.legacy-pairing-key summary {
  cursor: pointer;
  margin-bottom: 8px;
}
.legacy-key-actions {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin-top: 8px;
}
.connection-address .field-label:not(:first-child) {
  margin-top: 14px;
}
.connection-address small {
  margin-top: 10px;
}
</style>
