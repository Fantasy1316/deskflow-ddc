<script setup lang="ts">
import { onMounted, onUnmounted, ref, useTemplateRef } from 'vue'
import { t } from '../i18n'

withDefaults(
  defineProps<{
    label?: string
    align?: 'left' | 'right'
  }>(),
  {
    label: '',
    align: 'left',
  },
)

const open = ref(false)
const tip = useTemplateRef<HTMLSpanElement>('tip')
function toggle() {
  open.value = !open.value
}
function close() {
  open.value = false
}
function closeOutside(event: Event) {
  if (open.value && event.target instanceof Node && !tip.value?.contains(event.target)) {
    open.value = false
  }
}
onMounted(() => {
  document.addEventListener('pointerdown', closeOutside, true)
  document.addEventListener('focusin', closeOutside, true)
  window.addEventListener('blur', close)
})
onUnmounted(() => {
  document.removeEventListener('pointerdown', closeOutside, true)
  document.removeEventListener('focusin', closeOutside, true)
  window.removeEventListener('blur', close)
})
</script>

<template>
  <span ref="tip" :class="['help-tip', align, { open }]" @keydown.esc.stop="close">
    <button
      type="button"
      class="help-tip-trigger"
      :aria-expanded="open"
      :aria-label="label || t('查看说明')"
      :title="label || t('查看说明')"
      @click.stop="toggle"
    >
      ?
    </button>
    <span v-show="open" class="help-tip-popover" role="note" @click.stop>
      <slot />
    </span>
  </span>
</template>

<style scoped>
.help-tip {
  position: relative;
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
  margin-left: 6px;
}
.help-tip-trigger {
  list-style: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 17px;
  height: 17px;
  border-radius: 999px;
  border: 1px solid var(--line-strong);
  background: transparent;
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  user-select: none;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}
.help-tip-trigger::-webkit-details-marker {
  display: none;
}
.help-tip-trigger:hover {
  background: var(--surface-hover);
  border-color: var(--ink);
  color: var(--ink);
}
.help-tip.open > .help-tip-trigger {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--surface);
}
.help-tip-popover {
  display: block;
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 45;
  width: min(320px, 76vw);
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--line-strong);
  background: var(--surface);
  box-shadow: none;
  color: var(--ink-secondary);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.65;
  text-align: left;
  white-space: normal;
}
.help-tip.right > .help-tip-popover {
  left: auto;
  right: 0;
}
.help-tip-popover :deep(p) {
  margin: 0;
  color: #46584d;
  font-size: 12px;
  line-height: 1.65;
}
.help-tip-popover :deep(p + p) {
  margin-top: 8px;
}
.help-tip-popover :deep(strong) {
  color: #152822;
  font-weight: 600;
}
</style>
