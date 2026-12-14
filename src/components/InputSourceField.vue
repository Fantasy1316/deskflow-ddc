<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { inputPresets } from '../shared/ddc'
import type { InputProtocol } from '../shared/types'
import { t } from '../i18n'
const props = defineProps<{
  modelValue: number | null
  disabled: boolean
  name: string
  protocol?: InputProtocol
}>()
const emit = defineEmits<{ 'update:modelValue': [value: number | null] }>()
const presets = computed(() => inputPresets(props.protocol ?? 'standard'))
const custom = shallowRef(false)
watch(
  () => props.modelValue,
  () => {
    if (props.modelValue === null) custom.value = false
  },
)
const choice = computed(() =>
  custom.value ||
  (props.modelValue !== null && !presets.value.some((p) => p.value === props.modelValue))
    ? 'custom'
    : props.modelValue === null
      ? ''
      : String(props.modelValue),
)
function choose(event: Event) {
  const choice = (event.target as HTMLSelectElement).value
  custom.value = choice === 'custom'
  if (choice !== 'custom') emit('update:modelValue', choice === '' ? null : Number(choice))
}
function update(event: Event) {
  const raw = (event.target as HTMLInputElement).value
  emit('update:modelValue', raw === '' ? null : Number(raw))
}
</script>
<template>
  <label class="field"
    ><span>{{ t('{name}的接口', { name }) }}</span
    ><select :value="choice" :disabled="disabled" @change="choose">
      <option value="" disabled>{{ t('选择接口参考值或自定义') }}</option>
      <option v-for="preset in presets" :key="preset.value" :value="String(preset.value)">
        {{ t('{name}（参考值 {value}）', { name: preset.name, value: preset.value }) }}
      </option>
      <option value="custom">{{ t('自定义数值') }}</option>
    </select></label
  >
  <label v-if="choice === 'custom'" class="field"
    ><span>{{ t('{name}的输入源数值', { name }) }}</span
    ><input
      :value="modelValue ?? ''"
      type="number"
      min="0"
      max="65535"
      step="1"
      :disabled="disabled"
      :placeholder="t('以显示器实测为准')"
      @input="update"
  /></label>
</template>
