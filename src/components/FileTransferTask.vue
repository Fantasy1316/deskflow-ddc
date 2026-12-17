<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import { t } from '../i18n'
import {
  formatBytes,
  transferActive,
  transferLabels,
  transferProgress,
  type FileAction,
  type FileTransfer,
} from '../shared/transfers'
const props = defineProps<{ job: FileTransfer; busy: boolean; speed: number; connected: boolean }>()
defineEmits<{ action: [action: FileAction] }>()
const active = computed(() => transferActive(props.job))
const finished = computed(() => ['complete', 'cancelled'].includes(props.job.status))
const progress = computed(() => transferProgress(props.job))
function conflictAction(decision: 'replace' | 'keepBoth' | 'stop'): FileAction {
  return { type: 'resolveConflict', id: props.job.id, token: props.job.conflict!.token, decision }
}
</script>
<template>
  <article :class="['panel', 'transfer-task', { finished }]">
    <div class="task-heading">
      <span class="section-icon"
        ><AppIcon :name="job.direction === 'send' ? 'arrow' : 'download'"
      /></span>
      <div class="task-title">
        <h2>{{ job.label }}</h2>
        <p>
          {{ job.direction === 'send' ? t('发送至') : t('来自') }} {{ job.peerName }} ·
          {{ t('{count} 项', { count: job.entries }) }} · {{ formatBytes(job.totalBytes) }}
        </p>
      </div>
      <div class="task-heading-right">
        <button
          v-if="job.direction === 'receive' && job.status === 'complete'"
          class="button secondary compact"
          :disabled="busy"
          @click="$emit('action', { type: 'open', id: job.id })"
        >
          <AppIcon name="folder" :size="15" />{{ t('打开接收目录') }}
        </button>
        <button
          v-if="finished"
          class="text-button"
          :disabled="busy"
          @click="$emit('action', { type: 'remove', id: job.id })"
        >
          {{ t('移除记录') }}
        </button>
        <span :class="['badge', job.status === 'complete' ? 'success' : 'neutral']">{{
          t(transferLabels[job.status])
        }}</span>
      </div>
    </div>
    <template v-if="!['pending', 'complete', 'cancelled'].includes(job.status)">
      <progress :value="progress" max="100" :aria-label="t('文件传输进度')"></progress>
      <div class="task-progress">
        <span>{{
          t('已处理 {completed} / {total}', {
            completed: formatBytes(job.completedBytes),
            total: formatBytes(job.totalBytes),
          })
        }}</span>
        <span>{{ speed > 0 ? `${formatBytes(Math.round(speed))}/s · ` : '' }}{{ progress }}%</span>
      </div>
    </template>
    <p v-if="job.currentFile && active" class="file-path copyable-text">{{ job.currentFile }}</p>
    <p v-if="job.destination" class="file-path copyable-text">
      {{ t('保存位置：{destination}', { destination: job.destination }) }}
    </p>
    <p v-if="job.error" class="task-error copyable-text" role="status">{{ job.error }}</p>
    <div
      v-if="job.status === 'conflict' && job.conflict"
      class="conflict-choice"
      role="alertdialog"
      :aria-labelledby="`conflict-${job.id}`"
    >
      <h3 :id="`conflict-${job.id}`">
        {{
          job.conflict.existingDirectory
            ? t('目标位置已有同名目录')
            : t('目标位置已有同名文件')
        }}
      </h3>
      <p class="copyable-text">{{ job.conflict.name }}</p>
      <p>
        {{
          job.conflict.existingDirectory
            ? t('替换将移除原目录及其全部内容，使用收到的项目替代，不会合并目录。')
            : t('替换将使用收到的项目覆盖原文件。')
        }}{{ t('保留两者会为收到的项目添加编号。') }}
      </p>
      <p>{{ t('停止操作将保留传输缓存，原有文件和目录不变。') }}</p>
      <div class="task-actions">
        <button
          class="button secondary compact"
          :disabled="busy"
          @click="$emit('action', conflictAction('replace'))"
        >
          {{ t('替换') }}
        </button>
        <button
          class="button primary compact"
          :disabled="busy"
          @click="$emit('action', conflictAction('keepBoth'))"
        >
          {{ t('保留两者') }}
        </button>
        <button
          class="text-button"
          :disabled="busy"
          @click="$emit('action', conflictAction('stop'))"
        >
          {{ t('停止操作') }}
        </button>
      </div>
    </div>
    <div v-if="!finished" class="task-actions">
      <button
        v-if="job.direction === 'receive' && ['pending', 'paused'].includes(job.status)"
        class="button primary compact"
        :disabled="busy"
        @click="$emit('action', { type: 'accept', id: job.id })"
      >
        {{ job.completedBytes ? t('继续接收') : t('接收并保存') }}
      </button>
      <button
        v-if="job.direction === 'send' && ['paused', 'waiting'].includes(job.status)"
        class="button primary compact"
        :disabled="busy || !connected"
        @click="$emit('action', { type: 'resume', id: job.id })"
      >
        {{ t('重新发送此任务') }}
      </button>
      <button
        v-if="active"
        class="button secondary compact"
        :disabled="busy"
        @click="$emit('action', { type: 'pause', id: job.id })"
      >
        {{ t('暂停') }}
      </button>
      <button
        class="text-button"
        :disabled="busy"
        @click="$emit('action', { type: 'cancel', id: job.id })"
      >
        {{ job.direction === 'receive' && job.status === 'pending' ? t('拒绝接收') : t('取消任务') }}
      </button>
    </div>
  </article>
</template>
<style scoped>
.transfer-task.finished {
  padding: 14px 18px;
  margin-bottom: 10px;
}
.transfer-task.finished .task-heading {
  align-items: center;
  margin-bottom: 0;
}
.transfer-task.finished .task-title h2 {
  font-size: 14px;
}
.transfer-task.finished .task-title p {
  margin-top: 2px;
}
.transfer-task.finished .file-path {
  margin-top: 8px;
  padding-left: 48px;
}
.task-heading {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 18px;
}
.task-heading-right {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}
.task-title {
  flex: 1;
  min-width: 0;
}
.task-title h2 {
  overflow-wrap: anywhere;
}
.task-title p,
.task-progress,
.file-path {
  color: var(--muted);
  font-size: 12px;
}
.task-title p {
  margin-top: 5px;
}
progress {
  display: block;
  width: 100%;
  height: 7px;
  border: 0;
  border-radius: 5px;
  overflow: hidden;
  accent-color: var(--green);
}
progress::-webkit-progress-bar {
  background: #eef1ef;
}
progress::-webkit-progress-value {
  background: var(--green);
  border-radius: 5px;
}
.task-progress {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  margin-top: 8px;
}
.file-path {
  margin-top: 12px;
  overflow-wrap: anywhere;
}
.task-error {
  color: #a15d45;
  font-size: 12px;
  margin-top: 12px;
  overflow-wrap: anywhere;
}
.task-actions {
  display: flex;
  gap: 14px;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 18px;
}
.conflict-choice {
  margin-top: 16px;
  padding: 16px;
  background: var(--surface, #f5f7f5);
  border: 1px solid var(--line, #dce3df);
  border-radius: 10px;
}
.conflict-choice h3 {
  font-size: 14px;
}
.conflict-choice p {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.7;
  overflow-wrap: anywhere;
}
</style>
