<script setup lang="ts">
import { computed, watch } from 'vue'
import { outputUnavailableReason } from '../shared/output-selection'
import { findSingleAvailableOutput } from '../shared/display-guidance'
import AppIcon from './AppIcon.vue'
import InputSourceField from './InputSourceField.vue'
import DisplayTestStep from './DisplayTestStep.vue'
import SettingsLock from './SettingsLock.vue'
import DisplayMethodSettings from './DisplayMethodSettings.vue'
import DdcProtocolSettings from './display/DdcProtocolSettings.vue'
import { useDdcSetup } from '../composables/useDdcSetup'
import { useConfigDraft } from '../composables/useConfigDraft'
import { displayMappingValid, type ActionRunner } from '../shared/workspace'
import type { Action, Snapshot } from '../shared/types'
import { t } from '../i18n'
import { followProjectLink, projectLinks } from '../transport/project-links'
const props = defineProps<{
  state: Snapshot
  busy: boolean
  execute: ActionRunner
  presetMethod?: 'signal' | 'peer-ddc' | null
}>()
const emit = defineEmits<{ action: [action: Action]; clearPreset: [] }>()
const { draft, value } = useConfigDraft(() => props.state.config)
const { protocol, saved, restoreSaved, applyRecommendation, protocolChanged, selectDisplay } =
  useDdcSetup(() => props.state, draft)
const displayOnly = computed(() => props.state.config.mode === 'display-only')
const dirty = computed(() => JSON.stringify(value()) !== JSON.stringify(props.state.config))
const locked = computed(() => props.busy || props.state.running)
const outputInvalid = computed(() => {
  const screen = props.state.outputDisplays?.find((s) => s.id === draft.outputId)
  return draft.displayMethod === 'signal' && screen
    ? outputUnavailableReason(props.state, screen)
    : null
})
const valid = computed(() => displayMappingValid(value()) && !outputInvalid.value)
function scan(method = draft.displayMethod) {
  return props.execute({ type: 'scanDisplays', method })
}
async function methodChanged(method: 'ddc' | 'signal' | 'peer-ddc') {
  if (method === 'signal') {
    draft.crossScreenVideo = 'manual'
    const ok = await scan('signal')
    if (ok && !draft.outputId) {
      const single = findSingleAvailableOutput(props.state)
      if (single) draft.outputId = single.id
    }
    return
  }
  if (method !== 'peer-ddc') void scan(method)
}
async function chooseFallbackMethod(method: 'signal' | 'peer-ddc') {
  if (locked.value) return
  draft.displayMethod = method
  await methodChanged(method)
}
watch(
  () => props.presetMethod,
  (preset) => {
    if (!preset) return
    emit('clearPreset')
    if (!locked.value) void chooseFallbackMethod(preset)
  },
  { immediate: true },
)
const selected = computed(() => props.state.monitors.find((m) => m.id === draft.displayId))
const peerName = computed(() =>
  displayOnly.value ? t('另一输入设备') : props.state.peer?.name || t('另一台电脑'),
)
const testReason = computed(() =>
  props.state.running
    ? displayOnly.value
      ? t('请先停用显示器切换再测试。')
      : t('共享运行中，请先停止共享再测试。')
    : dirty.value
      ? t('请先保存输入源映射，再测试。')
      : !valid.value
        ? t('请先选择显示器，为两台电脑填写不同的有效数值。')
        : t('正在处理操作，请稍候。'),
)
</script>
<template>
  <section>
    <div class="page-heading">
      <div>
        <h1>{{ t('显示器与输入') }}</h1>
        <p>
          {{
            draft.displayMethod === 'peer-ddc'
              ? t('本机免配显示器，连接后将由支持 DDC 的对端统一执行双向切屏。')
              : draft.displayMethod === 'signal'
                ? t('选择切屏方式、扫描并选择共用输出，最后一次保存；自动选源需两端配合。')
                : t('先确认显示器，再设置输入源，最后验证两个方向的实际画面。')
          }}
        </p>
      </div>
      <button
        v-if="draft.displayMethod !== 'peer-ddc'"
        class="button secondary"
        :disabled="locked"
        @click="scan()"
      >
        <AppIcon name="refresh" :size="16" />{{
          draft.displayMethod === 'signal' ? t('扫描本机输出') : t('扫描显示器')
        }}
      </button>
    </div>
    <SettingsLock
      v-if="state.running"
      :display-only="displayOnly"
      :busy="busy"
      @stop="emit('action', { type: 'stop' })"
    />
    <form @submit.prevent="emit('action', { type: 'save', config: value() })">
      <DisplayMethodSettings
        v-model:method="draft.displayMethod"
        v-model:output="draft.outputId"
        :state="state"
        :locked="locked"
        :dirty="dirty"
        @update:method="methodChanged"
        @action="emit('action', $event)"
      />
      <template v-if="draft.displayMethod === 'ddc'">
        <div class="panel">
          <div class="panel-heading">
            <span class="step-number">1</span>
            <div>
              <h2>{{ t('选择共享显示器') }}</h2>
              <p>{{ t('能识别显示器不等于支持 DDC 切换；读取与写入能力需要分别判断。') }}</p>
            </div>
          </div>
          <div v-if="!state.monitors.length" class="inline-info">
            <strong>{{ t('未发现可控制的显示器') }}</strong>
            <p>
              {{ t('请确认外接屏已连接并开机，在显示器菜单开启 DDC/CI；转接坞、线缆和连接方式也会影响检测。') }}
            </p>
          </div>
          <label class="field"
            ><span>{{ t('本机连接的共享显示器') }}</span
            ><select v-model="draft.displayId" :disabled="locked" @change="selectDisplay">
              <option value="" disabled>{{ t('请选择显示器') }}</option>
              <option v-if="draft.displayId && !selected" :value="draft.displayId">
                {{ t('已保存的显示器（当前未扫描到）') }}
              </option>
              <option
                v-for="(monitor, index) in state.monitors"
                :key="monitor.id"
                :value="monitor.id"
              >
                {{ monitor.name
                }}{{
                  state.monitors.filter((m) => m.name === monitor.name).length > 1
                    ? t(' · 设备 {index}', { index: index + 1 })
                    : ''
                }}
              </option>
            </select></label
          >
          <div v-if="selected" class="display-capabilities">
            <span class="badge success">{{ t('已发现显示器') }}</span
            ><span class="badge neutral">{{
              selected.readable && selected.currentInput !== undefined
                ? t('上次扫描读到输入值 {value}', { value: selected.currentInput })
                : t('当前输入值未读到')
            }}</span
            ><span class="badge neutral">{{ t('切换能力需实测') }}</span>
          </div>
          <p v-if="selected" class="hint">
            {{
              selected.readable && selected.currentInput !== undefined
                ? t('该数值对应上次扫描时的当前输入，不是每个接口的编号。切到另一台电脑的画面后再读取，才能比较两端数值。')
                : t('读不到不代表不支持写入。可以参考接口数值并进行下方测试，也可从显示器说明书或其他 DDC 工具获取数值。')
            }}
          </p>
          <details v-if="draft.displayId" class="monitor-details">
            <summary>{{ t('显示器设备标识') }}</summary>
            <code class="copyable-text">{{ draft.displayId }}</code>
            <p>{{ t('此标识用于选择设备，不是输入源数值。') }}</p>
          </details>
          <DdcProtocolSettings
            v-model:choice="draft.ddcProtocol"
            v-model:auto-protocol="draft.ddcAutoProtocol"
            :platform="state.platform"
            :mode="state.config.mode"
            :display-method="draft.displayMethod"
            :display-id="draft.displayId"
            :detection="state.ddcDetection"
            :locked="locked"
            @detect="execute({ type: 'detectDdc', displayId: draft.displayId })"
            @apply="applyRecommendation"
            @protocol-changed="protocolChanged"
            @pick-input="(target, value) => (target === 'local' ? (draft.localInput = value) : (draft.peerInput = value))"
            @choose-method="chooseFallbackMethod"
          />
          <p v-if="saved" class="hint">
            {{ t('本机已记住此显示器的双向确认配置。') }}<button
              type="button"
              class="text-button"
              :disabled="locked"
              @click="restoreSaved"
            >
              {{ t('恢复已验证配置') }}
            </button>
          </p>
        </div>
        <div class="panel">
          <div class="panel-heading">
            <span class="step-number">2</span>
            <div>
              <h2>{{ t('把输入源对应到电脑') }}</h2>
              <p>{{ t('根据线缆所接接口选择参考值。不确定时使用自定义数值，以实际测试为准。') }}</p>
            </div>
          </div>
          <div class="mapping-grid">
            <div class="mapping-card">
              <span class="mapping-label"
                ><AppIcon name="laptop" :size="18" />{{ state.config.deviceName }} · {{ t('本机') }}</span
              ><InputSourceField
                v-model="draft.localInput"
                :protocol="protocol"
                :disabled="locked"
                :name="t('本机')"
              />
            </div>
            <span class="mapping-arrow"><AppIcon name="switch" /></span>
            <div class="mapping-card">
              <span class="mapping-label"
                ><AppIcon name="laptop" :size="18" />{{ peerName }} · {{ t('对端') }}</span
              ><InputSourceField
                v-model="draft.peerInput"
                :protocol="protocol"
                :disabled="locked"
                :name="t('另一台电脑')"
              />
            </div>
          </div>
          <p class="hint">
            {{ t('USB-C 常承载 DisplayPort 信号，但对应数值由显示器决定。HDMI / DP 预设仅供参考，不能据此认定已支持。') }}
          </p>
          <p
            v-if="draft.localInput !== null && draft.localInput === draft.peerInput"
            class="validation-error"
          >
            {{ t('两台电脑需要不同的输入源数值，请检查接口映射。') }}
          </p>
          <div class="mapping-example">
            <strong>{{
              displayOnly ? t('两个输入源的对应关系') : t('两端分别配置，以各自实测为准')
            }}</strong>
            <p v-if="!displayOnly">
              {{
                t('本机：本机输入 {local} / 对端输入 {peer}。两端使用相同协议时通常反向填写；使用不同协议时，接口数值可能不同，请在各端单独检测与测试。', {
                  local: draft.localInput ?? 'A',
                  peer: draft.peerInput ?? 'B',
                })
              }}
            </p>
            <p v-if="displayOnly">
              {{
                t('本机输入 {local} / 另一输入 {peer}。所有指令由本机发送，另一端无需配对。', {
                  local: draft.localInput ?? t('待设置'),
                  peer: draft.peerInput ?? t('待设置'),
                })
              }}
            </p>
          </div>
          <div class="form-footer">
            <span>{{
              state.running
                ? displayOnly
                  ? t('停用切换后可修改')
                  : t('停止共享后可修改')
                : dirty
                  ? t('有未保存的修改')
                  : valid
                    ? t('映射已保存，实际切换效果仍需测试')
                    : t('请选择显示器并填写两个不同的输入值')
            }}</span
            ><button type="submit" class="button primary" :disabled="locked || !dirty || !valid">
              {{ t('保存输入源映射') }}
            </button>
          </div>
        </div>
      </template>
      <div v-else class="panel form-footer">
        <span>{{
          draft.displayMethod === 'peer-ddc'
            ? dirty
              ? t('保存后即可开始共享，连接后由对端执行切屏')
              : t('已启用对端代理 DDC 切屏，请确保另一台电脑已配置 DDC/CI')
            : outputInvalid ||
              (dirty ? t('扫描并选择共用输出后，一次保存即可') : t('两端需分别选择各自的共用显示输出'))
        }}</span>
        <button type="submit" class="button primary" :disabled="locked || !dirty || !valid">
          {{ t('保存切屏设置') }}
        </button>
      </div>
    </form>
    <DisplayTestStep
      v-if="draft.displayMethod === 'ddc'"
      :display-only="displayOnly"
      :platform="state.platform"
      :last-error="state.lastError"
      :config="value()"
      :local-name="state.config.deviceName"
      :peer-name="peerName"
      :disabled="locked || dirty || !valid"
      :reason="testReason"
      :execute="execute"
    />
    <details v-if="draft.displayMethod === 'ddc'" class="panel ddc-help">
      <summary>{{ t('如何判断显示器是否支持 DDC 输入源切换？') }}</summary>
      <p>{{ t('1. 查看显示器说明书或菜单，确认 DDC/CI 已开启。') }}</p>
      <p>{{ t('2. 选择显示器；能读取输入值只说明读取成功，读不到也不能直接判断不支持。') }}</p>
      <p>
        {{
          displayOnly
            ? t('3. 停用显示器切换，分别测试两台电脑的输入值，并亲眼确认画面。两个方向都能切换，才适合用于日常使用。')
            : t('3. 停止共享，分别测试两台电脑的输入值，并亲眼确认画面。两个方向都能切换，才适合用于日常使用。')
        }}
      </p>
      <p>
        {{
          displayOnly
            ? t('如果只能单向切换，请检查本机发送指令的能力、输入映射、DDC 支持和连接线。显示器可能只接受当前活动输入端发送的指令。')
            : t('如果只能单向切换，请检查另一端的映射、DDC 支持和连接线。显示器可能只接受当前活动输入端发送的指令。')
        }}
      </p>
      <p>
        <a
          class="text-button"
          :href="projectLinks.compatibility"
          target="_blank"
          rel="noopener noreferrer"
          @click="followProjectLink($event, 'compatibility').catch(() => {})"
        >
          {{ t('查看显示器切源兼容性清单与品牌避坑指南') }}<AppIcon name="external" :size="12" />
        </a>
      </p>
    </details>
  </section>
</template>
