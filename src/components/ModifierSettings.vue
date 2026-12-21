<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import HelpTip from './HelpTip.vue'
import AppSelect from './AppSelect.vue'
import { t } from '../i18n'
import type { ModifierMapping } from '../shared/types'

const props = defineProps<{
  locked: boolean
  isHost: boolean
  connected: boolean
  hostMapping?: ModifierMapping
}>()
const mapping = defineModel<ModifierMapping>({ required: true })
const displayedMapping = computed({
  get: () => (props.isHost ? mapping.value : (props.hostMapping ?? 'original')),
  set: (value) => {
    if (props.isHost) mapping.value = value
  },
})
const mappingOptions = computed(() => [
  { value: 'original', label: t('保持原始按键（默认）') },
  { value: 'common', label: t('统一常用快捷键（Command ↔ Ctrl）') },
])
</script>

<template>
  <div class="panel">
    <div class="panel-heading">
      <span class="section-icon"><AppIcon name="keyboard" /></span>
      <div>
        <h2>
          {{ t('跨系统修饰键映射') }}
          <HelpTip :label="t('映射规则说明')">
            <p v-if="displayedMapping === 'common'">
              {{
                t(
                  'Mac 提供键鼠：Command → Ctrl，Control → Win / Super。Windows 提供键鼠：Ctrl → Command，Win → Control；Linux 提供键鼠：Ctrl → Command，Super → Control。 例如在 Mac 键盘上按 Command + C / V，可在 Windows / Linux 中复制 / 粘贴。',
                )
              }}
            </p>
            <p v-else>
              {{ t('跨系统时保留 Command ↔ Win / Super、Control ↔ Ctrl 的原始对应关系。') }}
            </p>
            <p>
              {{
                t(
                  '同系统共享及本机操作保持原样。开启后会交换所有相关组合键；应用切换等组合不同的快捷键仍按目标系统规则使用。 请先停止共享，修改并保存后重新开始共享。',
                )
              }}
            </p>
          </HelpTip>
        </h2>
        <p>{{ t('统一 Mac 与 Windows / Linux 的常用编辑快捷键，仅作用于发往接收端的键盘输入。') }}</p>
      </div>
    </div>
    <p v-if="!isHost" class="hint">
      {{ t('此设置由键鼠提供端管理。')
      }}{{ connected ? t('下方显示提供端的设置。') : t('连接后自动显示提供端的设置。') }}
    </p>
    <div class="field">
      <span>{{ t('修饰键映射模式') }}</span>
      <AppSelect
        :model-value="displayedMapping"
        width="100%"
        :disabled="locked || !isHost"
        :options="mappingOptions"
        @update:model-value="displayedMapping = $event as ModifierMapping"
      />
    </div>
  </div>
</template>
