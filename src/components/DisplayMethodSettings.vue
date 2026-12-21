<script setup lang="ts">
import { computed } from 'vue'
import HelpTip from './HelpTip.vue'
import AppSelect from './AppSelect.vue'
import { outputChoiceLabel, outputUnavailableReason } from '../shared/output-selection'
import type { Action, Config, Snapshot } from '../shared/types'
import { t } from '../i18n'
const props = defineProps<{ state: Snapshot; locked: boolean; dirty: boolean }>()
const method = defineModel<Config['displayMethod']>('method', { required: true })
const output = defineModel<string>('output', { required: true })
defineEmits<{ action: [action: Action] }>()
const outputs = computed(() => props.state.outputDisplays ?? [])
const selected = computed(() => outputs.value.find((screen) => screen.id === output.value))
const check = computed(() =>
  props.state.outputCheck?.id === output.value && !props.dirty ? props.state.outputCheck : null,
)
const outputOptions = computed(() => [
  ...(output.value && !selected.value
    ? [{ value: output.value, label: t('已保存的输出（当前未扫描到）') }]
    : []),
  ...outputs.value.map((screen) => ({
    value: screen.id,
    label: outputChoiceLabel(props.state, screen),
    disabled: !!outputUnavailableReason(props.state, screen),
  })),
])
</script>

<template>
  <div class="panel">
    <div class="panel-heading">
      <div>
        <h2>
          {{ t('切屏方式') }}
          <HelpTip :label="t('切屏方式说明')">
            <p>{{ t('支持 DDC 时优先使用 DDC。两端可独立选择 DDC、自动选源或由对端代理 DDC 切屏。') }}</p>
            <template v-if="method === 'peer-ddc'">
              <p>
                {{
                  t('适用于本机不支持 DDC（如 HDMI、扩展坞或驱动受限）的场景。本机免配显示器，两端联网后统一委托另一台支持 DDC 的电脑执行双向切屏。')
                }}
              </p>
              <p>
                {{
                  t('注意：需显示器支持从非活动输入口接收 DDC 指令；若切不回来，可尝试关闭显示器 OSD 的 DP Deep Sleep，或改用「Signal Switch 信号切屏」。')
                }}
              </p>
            </template>
            <template v-else-if="method === 'signal'">
              <p>
                {{
                  t('请先在显示器菜单开启自动选择输入源。两端需保持联网；目标输出恢复、键鼠归属确认和原输出停用成功后自动完成切换，无需手动确认。失败时会请求恢复输出。软件无法直接读取实际输入源，显示器实体按键改源后请用明确目标的按钮校正。')
                }}
              </p>
              <p v-if="state.platform === 'darwin'">
                {{
                  t('macOS 使用内置的原生输出控制，无需安装其他软件。请保留 MacBook 内置屏或另一块活动屏幕；暂不支持镜像输出。')
                }}
              </p>
              <p v-else>
                {{
                  t('多屏或镜像模式请使用 DDC。实体键鼠或其他软件输入可能提前唤醒输出，实际寻源与恢复速度取决于设备。')
                }}
              </p>
              <p>
                {{
                  t('画面仅由快捷键或按钮切换，鼠标边缘不会触发断开输出。停止共享、连接断开或主应用退出时会请求恢复本机输出。')
                }}
              </p>
              <p v-if="dirty">
                {{
                  t('扫描可直接使用当前选择的切屏方式，无需先保存。选好输出后保存，再检测控制条件；扫描与检测都不会断开显示输出。')
                }}
              </p>
            </template>
          </HelpTip>
        </h2>
      </div>
    </div>
    <div class="rd-mode-grid" role="radiogroup" :aria-label="t('如何切换共用显示器')">
      <button
        type="button"
        role="radio"
        :aria-checked="method === 'ddc'"
        :disabled="locked"
        :class="['rd-mode-card', { active: method === 'ddc' }]"
        @click="method = 'ddc'"
      >
        <div class="rd-mode-head">
          <span class="rd-mode-name">{{ t('DDC/CI 输入源切换（默认）') }}</span>
          <span class="rd-mode-speed">~2s</span>
        </div>
        <span class="rd-mode-desc">{{ t('直发硬件指令切换输入源，最快且不打乱窗口布局。') }}</span>
      </button>
      <button
        type="button"
        role="radio"
        :aria-checked="method === 'peer-ddc'"
        :disabled="locked || state.config.mode !== 'sharing'"
        :class="['rd-mode-card', { active: method === 'peer-ddc' }]"
        @click="method = 'peer-ddc'"
      >
        <div class="rd-mode-head">
          <span class="rd-mode-name">{{ t('由对端代理 DDC 切屏') }}</span>
          <span class="rd-mode-speed">~2s</span>
        </div>
        <span class="rd-mode-desc">{{ t('本机免配显示器，联网后委托支持 DDC 的对端执行切屏。') }}</span>
      </button>
      <button
        type="button"
        role="radio"
        :aria-checked="method === 'signal'"
        :disabled="locked || state.platform === 'linux' || state.config.mode !== 'sharing'"
        :class="['rd-mode-card', { active: method === 'signal' }]"
        @click="method = 'signal'"
      >
        <div class="rd-mode-head">
          <span class="rd-mode-name">{{ t('Signal Switch 信号切屏') }}</span>
          <span class="rd-mode-speed">4-8s</span>
        </div>
        <span class="rd-mode-desc">{{ t('断开输出触发显示器自动选源，适合不支持 DDC 的接口。') }}</span>
      </button>
    </div>
    <template v-if="method === 'peer-ddc'">
      <p class="hint" role="status">
        {{ t('已就绪，连接后由支持 DDC 的对端执行切屏') }}
      </p>
    </template>
    <template v-else-if="method === 'signal'">
      <p class="hint" role="note">
        {{ t('需先在显示器菜单开启自动选择输入源，扫描并选择本机外接输出后保存即可。') }}
      </p>
      <div class="field">
        <span>{{ t('允许断开的本机共用显示输出') }}</span>
        <AppSelect
          v-model="output"
          width="100%"
          :disabled="locked"
          :placeholder="t('扫描并选择本机共用外接输出')"
          :options="outputOptions"
        />
      </div>
      <p v-if="selected && outputUnavailableReason(state, selected)" class="validation-error">
        {{ outputUnavailableReason(state, selected) }}
      </p>
      <button
        class="button secondary compact"
        type="button"
        :disabled="locked || dirty || !output"
        @click="$emit('action', { type: 'checkOutput' })"
      >
        {{ t('检测输出控制条件') }}
      </button>
      <p v-if="check" :class="check.available ? 'hint' : 'validation-error'" role="status">
        {{ check.detail }}
      </p>
    </template>
  </div>
</template>
