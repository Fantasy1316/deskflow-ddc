<script setup lang="ts">
import { computed } from 'vue'
import type { Snapshot, OperationMode } from '../shared/types'
import type { ActionRunner } from '../shared/workspace'
import AppIcon from './AppIcon.vue'
import { t } from '../i18n'
defineProps<{ state: Snapshot; busy: boolean; execute: ActionRunner }>()
const modes = computed<
  { id: OperationMode; title: string; description: string; icon: 'link' | 'monitor' }[]
>(() => [
  {
    id: 'sharing',
    title: t('完整共享'),
    description: t('局域网连接，同步键鼠、剪贴板与文件'),
    icon: 'link',
  },
  {
    id: 'display-only',
    title: t('仅切换显示器'),
    description: t('无需局域网或配对，仅发送输入源指令'),
    icon: 'monitor',
  },
])
</script>
<template>
  <section class="mode-picker" :aria-label="t('运行模式')">
    <div class="mode-options">
      <button
        v-for="mode in modes"
        :key="mode.id"
        :class="['mode-option', { selected: state.config.mode === mode.id }]"
        :aria-pressed="state.config.mode === mode.id"
        :disabled="busy || state.running"
        @click="
          state.config.mode !== mode.id &&
          execute({
            type: 'save',
            config: {
              ...state.config,
              mode: mode.id,
              displayMethod: mode.id === 'display-only' ? 'ddc' : state.config.displayMethod,
            },
          })
        "
      >
        <AppIcon :name="mode.icon" :size="21" /><span
          ><strong>{{ mode.title }}</strong
          ><small>{{ mode.description }}</small></span
        ><AppIcon v-if="state.config.mode === mode.id" name="tick" :size="18" />
      </button>
    </div>
    <p v-if="state.running" class="hint">
      {{
        state.config.mode === 'display-only'
          ? t('停用显示器切换后可更换模式。')
          : t('停止共享后可更换模式。')
      }}
    </p>
  </section>
</template>
<style scoped>
.mode-picker {
  margin-bottom: 16px;
}
.mode-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.mode-option {
  display: flex;
  gap: 12px;
  align-items: center;
  text-align: left;
  padding: 16px 20px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  min-width: 0;
  transition:
    background-color var(--t-fast) var(--ease-out),
    border-color var(--t-fast) var(--ease-out);
}
.mode-option:hover:not(:disabled) {
  background: var(--surface-subtle);
  border-color: var(--line-strong);
}
.mode-option.selected {
  background: var(--soft);
  border-color: var(--soft-border);
}
.mode-option > svg {
  flex-shrink: 0;
  color: var(--green);
}
.mode-option > svg:last-child {
  margin-left: auto;
}
.mode-option strong {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
}
.mode-option small {
  display: block;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.6;
  margin-top: 4px;
}
.mode-option:disabled {
  opacity: 0.65;
}
@media (max-width: 760px) {
  .mode-options {
    grid-template-columns: 1fr;
  }
}
</style>
