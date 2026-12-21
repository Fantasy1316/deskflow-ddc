<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import { actionLabels, type ActionFailure } from '../shared/workspace'
import { errorGuidance } from '../shared/error-guidance'
import { t } from '../i18n'
import { translateRuntimeMessage } from '../i18n/runtime-messages'
import type { Action } from '../shared/types'
const props = defineProps<{
  failure: ActionFailure
  busy: boolean
  running: boolean
  preview: boolean
  displayOnly?: boolean
  emergencyBusy?: boolean
  restoreToken?: string
}>()
defineEmits<{
  dismiss: []
  export: []
  stop: []
  navigate: [page: string]
  action: [action: Action]
}>()
const stage = computed(() =>
  props.displayOnly
    ? props.failure.action === 'start'
      ? t('启用显示器切换')
      : props.failure.action === 'switch'
        ? t('切换显示器输入')
        : t(actionLabels[props.failure.action] || '运行显示器切换')
    : t(actionLabels[props.failure.action] || '运行共享功能'),
)
const guidance = computed(() => errorGuidance(props.failure))
const destination = computed(() =>
  props.displayOnly && guidance.value.destination === 'pairing'
    ? 'display'
    : guidance.value.destination,
)
</script>
<template>
  <Teleport to="body">
    <div class="runtime-error-layer">
      <section class="runtime-error" aria-labelledby="error-title" role="alert">
        <div class="error-body">
          <div class="error-head">
            <div class="error-title-row">
              <span class="error-icon-badge" aria-hidden="true">
                <AppIcon name="alert" :size="15" />
              </span>
              <h2 id="error-title">{{ t('{stage}遇到问题', { stage }) }}</h2>
            </div>
            <button
              class="icon-button dismiss-error"
              :aria-label="t('关闭错误提示')"
              @click="$emit('dismiss')"
            >
              <AppIcon name="close" :size="15" />
            </button>
          </div>
          <p class="error-reason copyable-text">{{ guidance.summary }}</p>
          <p class="error-advice">{{ guidance.advice }}</p>
          <details class="error-details">
            <summary>{{ t('查看错误详情') }}</summary>
            <pre class="copyable-text">{{ translateRuntimeMessage(failure.message) }}</pre>
          </details>
          <div class="error-footer">
            <div class="error-primary-actions">
              <button
                v-if="failure.retry"
                class="button primary compact"
                :disabled="busy || preview"
                @click="$emit('action', failure.retry)"
              >
                {{ t('重试此操作') }}
              </button>
              <button
                v-if="restoreToken && failure.action !== 'restoreOutput'"
                class="button secondary compact"
                :disabled="busy || preview"
                @click="$emit('action', { type: 'restoreOutput', token: restoreToken })"
              >
                {{ t('恢复输出') }}
              </button>
              <button
                class="button secondary compact"
                :disabled="busy || preview"
                @click="$emit('export')"
              >
                {{ t('导出诊断日志') }}
              </button>
            </div>
            <div class="error-links">
              <button class="text-button" @click="$emit('navigate', destination)">
                {{
                  displayOnly && guidance.destination === 'pairing'
                    ? t('检查显示器配置')
                    : guidance.label
                }}
              </button>
              <button
                v-if="running"
                class="text-button"
                :disabled="emergencyBusy"
                @click="$emit('stop')"
              >
                {{
                  emergencyBusy
                    ? t('正在恢复…')
                    : displayOnly
                      ? t('停用显示器切换')
                      : t('停止共享并恢复输出')
                }}
              </button>
              <button
                v-if="destination !== 'activity'"
                class="text-button"
                @click="$emit('navigate', 'activity')"
              >
                {{ t('查看活动记录') }}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.runtime-error-layer {
  position: fixed;
  z-index: 90;
  top: 64px;
  right: 20px;
  width: min(468px, calc(100vw - 36px));
  max-height: calc(100dvh - 88px);
  overflow-y: auto;
  border-radius: 12px;
  box-shadow: none;
  animation: error-appear 0.18s ease-out;
}
@keyframes error-appear {
  from {
    opacity: 0;
    transform: translateY(-6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
@media (prefers-reduced-motion: reduce) {
  .runtime-error-layer {
    animation: none;
  }
}
</style>
