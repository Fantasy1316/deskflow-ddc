<script setup lang="ts">
import { computed } from 'vue'
import AppSelect from '../AppSelect.vue'
import type { Config, DdcDetection, InputProtocol, ProtocolChoice } from '../../shared/types'
import { inputValueLabel, protocolName } from '../../shared/ddc'
import { canUseAutoSwitch, shouldSuggestDdcFallback } from '../../shared/display-guidance'
import { t } from '../../i18n'
const choice = defineModel<ProtocolChoice>('choice', { required: true })
const autoProtocol = defineModel<InputProtocol>('autoProtocol', { required: true })
const props = defineProps<{
  platform: string
  mode?: Config['mode']
  displayMethod?: Config['displayMethod']
  displayId: string
  detection?: DdcDetection | null
  locked: boolean
}>()
const emit = defineEmits<{
  detect: []
  apply: [protocol: InputProtocol]
  protocolChanged: [previous: InputProtocol, next: InputProtocol]
  pickInput: [target: 'local' | 'peer', value: number]
  chooseMethod: [method: 'signal' | 'peer-ddc']
}>()
const result = computed(() =>
  props.detection?.displayId === props.displayId ? props.detection : null,
)
const showFallbackGuide = computed(() =>
  shouldSuggestDdcFallback({
    mode: props.mode ?? 'sharing',
    displayMethod: props.displayMethod ?? 'ddc',
    displayId: props.displayId,
    detection: props.detection,
  }),
)
const allowAutoSwitch = computed(() => canUseAutoSwitch(props.platform, props.mode ?? 'sharing'))
const current = computed(() => (choice.value === 'auto' ? autoProtocol.value : choice.value))
function apply() {
  if (!result.value?.recommended) return
  const previous = current.value
  choice.value = 'auto'
  autoProtocol.value = result.value.recommended
  emit('protocolChanged', previous, result.value.recommended)
  emit('apply', result.value.recommended)
}
const protocolOptions = computed(() => [
  { value: 'auto', label: t('自动配置（推荐）') },
  { value: 'standard', label: t('标准输入控制') },
  ...(props.platform === 'darwin' || current.value === 'input-alt'
    ? [
        {
          value: 'input-alt',
          label: t('兼容输入控制（部分 LG / input-alt）'),
          disabled: props.platform !== 'darwin',
        },
      ]
    : []),
])
function select(nextValue: string) {
  const previous = current.value
  const next = nextValue as ProtocolChoice
  choice.value = next
  emit('protocolChanged', previous, next === 'auto' ? autoProtocol.value : next)
}
</script>

<template>
  <div class="ddc-protocol">
    <div class="protocol-heading">
      <div>
        <h3>{{ t('输入控制方式') }}</h3>
        <p class="hint">{{ t('先只读检测，再测试画面。检测不会切屏，也不会改变已保存的控制方式。') }}</p>
      </div>
      <button
        type="button"
        class="button secondary compact"
        :disabled="locked || !displayId"
        @click="emit('detect')"
      >
        {{ t('开始检测') }}
      </button>
    </div>
    <div class="field">
      <span>{{ t('控制方式') }}</span>
      <AppSelect
        :model-value="choice"
        width="100%"
        :disabled="locked"
        :options="protocolOptions"
        @update:model-value="select"
      />
    </div>
    <p class="hint">
      {{
        choice === 'auto'
          ? t('当前采用：{protocol}；未检测或未采用推荐时沿用已保存设置，新安装使用标准协议。', { protocol: protocolName(current) })
          : t('当前采用：{protocol}。', { protocol: protocolName(current) })
      }}
    </p>
    <div v-if="result" class="protocol-result" aria-live="polite">
      <strong>{{
        result.savedProfile
          ? t('找到本机此前双向确认的配置')
          : result.recommended
            ? t('检测到可读取的候选方式，写入仍需实测')
            : t('暂时无法自动判断；读不到不代表不支持写入')
      }}</strong>
      <p v-for="reading in result.readings" :key="reading.protocol">
        {{
          reading.currentInput === null
            ? t('{protocol}：未读到输入值', { protocol: protocolName(reading.protocol) })
            : t('{protocol}：当前输入值 {value}', { protocol: protocolName(reading.protocol), value: reading.currentInput })
        }}
      </p>
      <div v-if="result.recommended" class="recommendation">
        <span>{{ t('推荐：{protocol}', { protocol: protocolName(result.recommended) }) }}</span
        ><button type="button" class="text-button" :disabled="locked" @click="apply">
          {{ t('使用推荐配置') }}
        </button>
      </div>
      <p v-else class="hint">
        {{
          platform === 'darwin'
            ? t('可手动选择控制方式与接口参考值，再测试两个方向。部分 LG 型号可尝试兼容输入控制。')
            : t('可手动选择控制方式与接口参考值，再测试两个方向。')
        }}
      </p>
      <div v-if="result.capabilities" class="capabilities-box">
        <template v-if="!result.capabilities.declaresInputSelect">
          <div class="capabilities-warning" role="status">
            <strong>{{ t('该显示器固件未声明标准输入切换（VCP 0x60）') }}</strong>
            <p>
              {{
                result.capabilities.declaresInputAlt
                  ? t('检测到厂商扩展控制（VCP 0xF4），但未声明标准 0x60。若测试无法切换，建议改用上方的「Signal Switch 信号切屏」。')
                  : t('该显示器固件可能不支持标准 DDC 切源；若测试无法切换，建议改用上方的「Signal Switch 信号切屏」。')
              }}
            </p>
          </div>
        </template>
        <template v-else-if="result.capabilities.supportedInputs.length">
          <p class="capabilities-title">
            {{ t('显示器固件声明支持的输入源（点击快速填入）：') }}
          </p>
          <div class="capabilities-chips">
            <div
              v-for="val in result.capabilities.supportedInputs"
              :key="val"
              class="capability-chip"
            >
              <span class="capability-value">{{ inputValueLabel(val, 'standard') }}</span>
              <button
                type="button"
                class="chip-btn"
                :disabled="locked"
                @click="emit('pickInput', 'local', val)"
              >
                {{ t('设为本机') }}
              </button>
              <button
                type="button"
                class="chip-btn"
                :disabled="locked"
                @click="emit('pickInput', 'peer', val)"
              >
                {{ t('设为对端') }}
              </button>
            </div>
          </div>
        </template>
        <p v-else class="hint">
          {{ t('显示器固件已声明支持标准输入切换（VCP 0x60），但未列出具体输入编号。') }}
        </p>
      </div>
      <div v-if="showFallbackGuide" class="fallback-guide" role="note">
        <strong>{{ t('未读取到本机显示器输入源') }}</strong>
        <p>
          {{
            allowAutoSwitch
              ? t('可能受线缆、扩展坞或显示器固件限制。建议先改用「Signal Switch 信号切屏」确保两端能连上；连上后若对端支持 DDC，工作台会自动提示一键升级为对端代理 DDC。也可继续手动填写测试。')
              : t('可能受线缆、扩展坞或显示器固件限制。若另一台电脑支持 DDC/CI，可改用「由对端代理 DDC 切屏」，或继续手动填写测试。')
          }}
        </p>
        <div class="fallback-actions">
          <button
            v-if="allowAutoSwitch"
            type="button"
            class="button primary compact"
            :disabled="locked"
            @click="emit('chooseMethod', 'signal')"
          >
            {{ t('一键改用 Signal Switch 信号切屏') }}
          </button>
          <button
            v-else
            type="button"
            class="button primary compact"
            :disabled="locked"
            @click="emit('chooseMethod', 'peer-ddc')"
          >
            {{ t('改用对端代理 DDC 切屏') }}
          </button>
        </div>
      </div>
    </div>
    <p v-if="platform !== 'darwin'" class="hint">
      {{ t('此端目前支持标准输入控制。另一端的协议和数值需独立配置，Mac 的兼容数值不能直接照搬。') }}
    </p>
    <details class="protocol-advanced">
      <summary>{{ t('协议说明') }}</summary>
      <p>
        {{ t('标准方式使用 VCP 0x60；兼容方式使用 input-alt（VCP 0xF4、扩展寻址）。均需实际测试，品牌、读取成功或指令返回成功都不能单独证明可切屏。') }}
      </p>
    </details>
  </div>
</template>

<style scoped>
.ddc-protocol {
  margin-top: 20px;
  padding-top: 18px;
  border-top: 1px solid var(--line);
}
.protocol-heading,
.recommendation {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}
.protocol-heading h3 {
  margin: 0;
  font-size: 14px;
}
.protocol-heading .button {
  flex-shrink: 0;
}
.protocol-result {
  margin-top: 12px;
  padding: 14px 16px;
  border-radius: 10px;
  background: var(--soft);
  font-size: 12px;
  line-height: 1.7;
}
.protocol-result p {
  margin: 5px 0;
}
.capabilities-box {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
}
.capabilities-title {
  margin: 0 0 8px;
  font-weight: 500;
}
.capabilities-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.capability-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  font-size: 12px;
}
.capability-value {
  font-weight: 500;
  color: var(--ink);
}
.chip-btn {
  padding: 2px 6px;
  border: 1px solid var(--soft-border);
  border-radius: 5px;
  background: var(--soft);
  color: var(--green);
  font-size: 11px;
  cursor: pointer;
}
.chip-btn:hover:not(:disabled) {
  background: var(--surface-subtle);
}
.chip-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.capabilities-warning {
  padding: 10px 12px;
  border: 1px solid #e5cba0;
  border-radius: 8px;
  background: #fffaf0;
  color: #8b6633;
}
.capabilities-warning strong {
  display: block;
  margin-bottom: 4px;
}
.capabilities-warning p {
  margin: 0;
}
.fallback-guide {
  margin-top: 12px;
  padding: 12px 14px;
  border: 1px solid var(--soft-border);
  border-radius: 8px;
  background: var(--surface);
  color: var(--ink);
}
.fallback-guide strong {
  display: block;
  margin-bottom: 4px;
  font-size: 13px;
}
.fallback-guide p {
  margin: 0 0 10px;
  color: var(--ink-secondary);
}
.fallback-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.protocol-advanced {
  margin-top: 12px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
}
.protocol-advanced summary {
  cursor: pointer;
}
.protocol-advanced p {
  margin: 8px 0 0;
}
@media (max-width: 640px) {
  .protocol-heading {
    align-items: flex-start;
    flex-wrap: wrap;
  }
}
</style>
