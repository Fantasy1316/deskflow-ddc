<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import HelpTip from './HelpTip.vue'
import AppSelect from './AppSelect.vue'
import ScreenLayoutEditor from './ScreenLayoutEditor.vue'
import { t } from '../i18n'
import type { Config, Snapshot } from '../shared/types'
const props = defineProps<{ locked: boolean; isHost: boolean; state: Snapshot }>()
const side = defineModel<Config['layoutSide']>('side', { required: true })
const video = defineModel<Config['crossScreenVideo']>('video', { required: true })
const retained = defineModel<string>('retained', { required: true })
const displayedSide = computed({
  get: () => (props.isHost ? side.value : (props.state.sessionLayout?.hostSide ?? 'off')),
  set: (value) => {
    if (props.isHost) side.value = value
  },
})
const displayedVideo = computed({
  get: () => (props.isHost ? video.value : (props.state.sessionLayout?.video ?? 'manual')),
  set: (value) => {
    if (props.isHost) video.value = value
  },
})
const hostName = computed(() =>
  props.isHost ? props.state.config.deviceName : (props.state.peer?.name ?? t('键鼠提供端')),
)
const peerName = computed(() =>
  props.isHost ? (props.state.peer?.name ?? t('另一台电脑')) : props.state.config.deviceName,
)
const retainedAvailable = computed(
  () =>
    retained.value === '' ||
    props.state.cursorDisplays.some((d) =>
      retained.value === 'internal' ? d.internal : d.id === retained.value,
    ),
)
const sideOptions = computed(() => [
  { value: 'off', label: t('关闭鼠标边缘跨屏，仅使用按钮和快捷键') },
  { value: 'left', label: t('左侧') },
  { value: 'right', label: t('右侧') },
  { value: 'top', label: t('上方') },
  { value: 'bottom', label: t('下方') },
])
const videoOptions = computed(() => [
  { value: 'manual', label: t('画面仅手动切换，边缘只转移键鼠（推荐）') },
  { value: 'follow', label: t('允许边缘跟随键鼠切换画面') },
  { value: 'keep', label: t('目标有独立屏幕时仅转移键鼠，否则允许边缘切换画面') },
])
const retainedOptions = computed(() => [
  { value: '', label: t('没有独立屏幕，仅使用共用显示器') },
  ...(retained.value === 'internal'
    ? [{ value: 'internal', label: t('原配置的内置屏幕') }]
    : []),
  ...(!retainedAvailable.value && retained.value !== ''
    ? [{ value: retained.value, label: t('所选屏幕已断开，请重新选择') }]
    : []),
  ...props.state.cursorDisplays.map((display) => ({
    value: display.id,
    label: `${display.name} · ${display.bounds.width} × ${display.bounds.height}`,
  })),
])
</script>

<template>
  <div class="panel">
    <div class="panel-heading">
      <span class="section-icon"><AppIcon name="monitor" /></span>
      <div>
        <h2>{{ t('屏幕布局与鼠标跨屏') }}</h2>
        <p>{{ t('按电脑的相对位置设置跨屏方向，支持相同或不同操作系统。') }}</p>
      </div>
    </div>
    <p v-if="!isHost" class="hint">
      {{ t('布局和跨屏画面行为由键鼠提供端管理。')
      }}{{ state.connected ? t('下方显示本次连接的布局。') : t('连接后自动显示提供端的布局。')
      }}{{ t('本机独立屏幕可在停止共享后设置。') }}
    </p>
    <ScreenLayoutEditor
      v-model="displayedSide"
      :disabled="locked || !isHost"
      :read-only="!isHost"
      :host-name="hostName"
      :peer-name="peerName"
    />
    <div class="field">
      <span>{{ t('键鼠提供端相对接收端的位置') }}</span>
      <AppSelect
        :model-value="displayedSide"
        width="100%"
        :disabled="locked || !isHost"
        :options="sideOptions"
        @update:model-value="displayedSide = $event as Config['layoutSide']"
      />
    </div>
    <div class="field">
      <span
        >{{ t('鼠标跨屏时，共用显示器如何切换')
        }}<HelpTip v-if="displayedSide !== 'off'" :label="t('跨屏行为说明')">
          <p v-if="displayedVideo === 'manual'">
            {{
              t(
                '边缘不会切换显示器输入源。目标有独立屏幕或正在显示共用屏幕时，才允许转移键鼠；否则请使用按钮或快捷键切换画面。',
              )
            }}
          </p>
          <p v-else>
            {{ t('当前允许边缘触发画面切换，碰到指定边缘可能切换显示器输入源。') }}
          </p>
          <p>{{ t('按钮和切换快捷键始终用于切换共用屏幕画面。') }}</p>
        </HelpTip></span
      >
      <AppSelect
        :model-value="displayedVideo"
        width="100%"
        :disabled="locked || !isHost || state.config.displayMethod === 'signal'"
        :options="videoOptions"
        @update:model-value="displayedVideo = $event as Config['crossScreenVideo']"
      />
    </div>
    <div class="field">
      <span
        >{{ t('本机独立屏幕')
        }}<HelpTip :label="t('独立屏幕说明')">
          <p>
            {{
              t('每台电脑分别选择自己的独立屏幕。只有共用显示器时请选择“没有独立屏幕”；请勿将共用显示器选作独立屏幕。')
            }}
          </p>
        </HelpTip></span
      >
      <AppSelect
        v-model="retained"
        width="100%"
        :disabled="locked"
        :options="retainedOptions"
      />
    </div>
  </div>
</template>
