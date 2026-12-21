<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useTemplateRef } from 'vue'
import { Check, ChevronDown } from 'lucide-vue-next'
import { t } from '../i18n'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    options: SelectOption[]
    disabled?: boolean
    width?: string
    placeholder?: string
    emptyText?: string
  }>(),
  {
    disabled: false,
    width: '236px',
    placeholder: '',
    emptyText: '',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const open = ref(false)
const root = useTemplateRef<HTMLDivElement>('root')

const currentLabel = computed(
  () =>
    props.options.find((opt) => opt.value === props.modelValue)?.label ??
    (props.modelValue || props.placeholder),
)

function toggle() {
  if (props.disabled) return
  open.value = !open.value
}

function select(option: SelectOption) {
  if (option.disabled) return
  emit('update:modelValue', option.value)
  open.value = false
}

function close() {
  open.value = false
}

function onOutside(event: Event) {
  if (open.value && event.target instanceof Node && !root.value?.contains(event.target)) {
    open.value = false
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onOutside, true)
  window.addEventListener('blur', close)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', onOutside, true)
  window.removeEventListener('blur', close)
})
</script>

<template>
  <div
    ref="root"
    :class="['app-select', { open, disabled }]"
    :style="{ width }"
    :data-value="modelValue"
    :data-disabled-options="
      options
        .filter((o) => o.disabled)
        .map((o) => o.value)
        .join(',')
    "
    @keydown.esc.stop="close"
  >
    <button
      type="button"
      class="app-select-trigger"
      :disabled="disabled"
      :aria-expanded="open"
      aria-haspopup="listbox"
      :title="currentLabel"
      @click="toggle"
    >
      <span class="app-select-value">{{ currentLabel }}</span>
      <ChevronDown class="app-select-chevron" :size="14" :stroke-width="1.8" />
    </button>

    <Transition name="app-select-pop">
      <div v-show="open" class="app-select-menu" role="listbox">
        <div v-if="!options.length" class="app-select-empty">
          {{ emptyText || t('暂无可选项') }}
        </div>
        <button
          v-for="opt in options"
          :key="opt.value"
          type="button"
          role="option"
          :aria-selected="opt.value === modelValue"
          :disabled="opt.disabled"
          :class="['app-select-option', { selected: opt.value === modelValue }]"
          @click="select(opt)"
        >
          <span class="app-select-option-label">{{ opt.label }}</span>
          <Check
            v-if="opt.value === modelValue"
            class="app-select-check"
            :size="14"
            :stroke-width="2"
          />
        </button>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.app-select {
  position: relative;
  flex-shrink: 0;
  max-width: 100%;
}

.app-select-trigger {
  width: 100%;
  height: 34px;
  padding: 0 10px 0 12px;
  border-radius: 8px;
  border: 1px solid var(--line-strong);
  background: var(--surface-subtle);
  color: var(--ink);
  font-family: inherit;
  font-size: var(--text-sm);
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  cursor: pointer;
  outline: none;
  box-shadow: none;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease;
}

.app-select-trigger:hover:not(:disabled) {
  background: var(--surface);
  border-color: var(--ink);
}

.app-select.open .app-select-trigger,
.app-select-trigger:focus-visible {
  background: var(--surface);
  border-color: var(--ink);
  box-shadow: none;
}

.app-select-trigger:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.app-select-value {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}

.app-select-chevron {
  color: var(--muted);
  flex-shrink: 0;
  transition: transform 0.16s ease, color 0.14s ease;
}

.app-select.open .app-select-chevron {
  transform: rotate(180deg);
  color: var(--green);
}

.app-select-menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  min-width: 100%;
  width: max-content;
  max-width: 320px;
  padding: 4px;
  border-radius: 10px;
  border: 1px solid var(--line-strong);
  background: var(--surface);
  box-shadow: none;
  z-index: 60;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.app-select-empty {
  padding: 10px 12px;
  font-size: var(--text-xs, 12px);
  color: var(--muted);
  text-align: center;
  user-select: none;
}

.app-select-option {
  width: 100%;
  min-height: 32px;
  padding: 6px 10px;
  border-radius: 7px;
  border: none;
  background: transparent;
  color: var(--ink-secondary);
  font-family: inherit;
  font-size: var(--text-sm);
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;
}

.app-select-option:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--ink);
}

.app-select-option.selected {
  background: var(--soft);
  color: var(--green);
}

.app-select-option:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.app-select-option-label {
  white-space: nowrap;
}

.app-select-check {
  color: var(--green);
  flex-shrink: 0;
}

.app-select-pop-enter-active,
.app-select-pop-leave-active {
  transition: opacity 0.12s ease, transform 0.12s ease;
  transform-origin: top right;
}

.app-select-pop-enter-from,
.app-select-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.98);
}
</style>
