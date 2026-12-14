<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import { useUpdateCheck } from '../composables/useUpdateCheck'
import { projectLinks } from '../transport/project-links'
import { formatBytes } from '../shared/transfers'
import { locale, t } from '../i18n'

const props = defineProps<{ currentVersion: string }>()
const emit = defineEmits<{ openReleases: [event: MouseEvent] }>()
const { state, check, install } = useUpdateCheck(props.currentVersion)
const result = computed(() =>
  state.value.status === 'checked' || state.value.status === 'installing'
    ? state.value.result
    : null,
)
const busy = computed(() => state.value.status === 'checking' || state.value.status === 'installing')
const installProgress = computed(() =>
  state.value.status === 'installing' ? state.value.progress : null,
)
const percent = computed(() => {
  const p = installProgress.value
  if (!p) return 0
  if (p.phase === 'installing') return 100
  return p.total ? Math.min(99, Math.floor((p.downloaded / p.total) * 100)) : 0
})
const title = computed(() => {
  if (state.value.status === 'checking') return t('正在检查最新正式版…')
  if (state.value.status === 'installing')
    return state.value.progress.phase === 'installing'
      ? t('正在安装更新并重启…')
      : t('正在下载 v{version}…', { version: state.value.result.version })
  if (state.value.status === 'error') return t('暂时无法检查更新')
  if (result.value?.status === 'available')
    return t('发现新版本 v{version}', { version: result.value.version })
  if (result.value?.status === 'current') return t('当前已是最新正式版')
  if (result.value?.status === 'ahead') return t('当前版本高于最新正式版')
  return t('检查版本更新')
})
const description = computed(() => {
  if (state.value.status === 'error') return state.value.message
  if (state.value.status === 'installing')
    return state.value.progress.phase === 'installing'
      ? t('安装完成后应用将自动重启，请稍候。')
      : t('下载并校验签名后将自动停止共享并安装更新。')
  if (result.value?.status === 'available')
    return result.value.canInstall
      ? t('支持应用内直接下载并安装，升级后两端请保持相同版本。')
      : t('升级后可体验最新改进，两端请使用相同版本。')
  if (result.value) return t('GitHub 最新正式版：v{version}', { version: result.value.version })
  return t('点击检查，从 GitHub 获取最新正式版信息。')
})
const publishedDate = computed(() =>
  result.value?.publishedAt
    ? new Date(result.value.publishedAt).toLocaleDateString(locale.value)
    : '',
)
</script>

<template>
  <section
    class="panel update-panel"
    aria-labelledby="update-title"
    :aria-busy="busy"
  >
    <div class="update-row">
      <span class="section-icon"
        ><AppIcon name="refresh" :size="20" :class="{ spinning: busy }"
      /></span>
      <div class="update-text" aria-live="polite" aria-atomic="true">
        <h2 id="update-title">{{ title }}</h2>
        <p>{{ description }}</p>
      </div>
      <div class="update-actions">
        <button
          v-if="result?.status === 'available' && result.canInstall"
          class="button primary update-install"
          :disabled="busy"
          @click="install"
        >
          {{ state.status === 'installing' ? t('正在更新…') : t('立即更新') }}
        </button>
        <button
          v-else
          class="button secondary update-check"
          :disabled="busy"
          @click="check"
        >
          {{
            state.status === 'checking'
              ? t('正在检查…')
              : state.status === 'error'
                ? t('重新检查')
                : t('检查更新')
          }}
        </button>
      </div>
    </div>
    <div v-if="installProgress" class="update-progress">
      <progress
        :value="installProgress.total || installProgress.phase === 'installing' ? percent : undefined"
        max="100"
        :aria-label="t('更新下载进度')"
      ></progress>
      <div class="update-progress-meta">
        <span>
          {{
            installProgress.phase === 'installing'
              ? t('校验完成，正在安装…')
              : installProgress.total
                ? t('已下载 {downloaded} / {total}', {
                    downloaded: formatBytes(installProgress.downloaded),
                    total: formatBytes(installProgress.total),
                  })
                : t('已下载 {downloaded}', {
                    downloaded: formatBytes(installProgress.downloaded),
                  })
          }}
        </span>
        <span v-if="installProgress.total || installProgress.phase === 'installing'">
          {{ percent }}%
        </span>
      </div>
    </div>
    <div v-if="result || state.status === 'error'" class="update-result">
      <div class="update-meta">
        <span v-if="publishedDate">{{ t('发布于 {date}', { date: publishedDate }) }}</span>
        <span v-else>{{ t('当前版本 v{version}', { version: currentVersion }) }}</span>
        <a
          class="text-button update-download"
          :href="projectLinks.releases"
          target="_blank"
          rel="noopener noreferrer"
          @click="emit('openReleases', $event)"
        >
          {{ result?.status === 'available' && !result.canInstall ? t('前往下载') : t('查看版本页面') }}
          <AppIcon name="external" :size="13" />
        </a>
      </div>
      <details v-if="result?.status === 'available' && result.notes" class="update-notes">
        <summary>{{ t('更新说明') }}</summary>
        <p>{{ result.notes }}</p>
      </details>
    </div>
  </section>
</template>

<style scoped>
.update-panel {
  margin-top: 20px;
  padding: 23px 25px;
}
.update-row {
  display: flex;
  align-items: center;
  gap: 13px;
}
.update-row .section-icon {
  flex-shrink: 0;
}
.update-text {
  flex: 1;
  min-width: 0;
}
.update-text h2 {
  font-size: 15px;
  overflow-wrap: anywhere;
}
.update-text p {
  margin-top: 5px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
}
.update-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.update-check,
.update-install {
  flex-shrink: 0;
}
.update-progress {
  margin-top: 14px;
}
.update-progress progress {
  width: 100%;
  height: 6px;
  accent-color: var(--green);
}
.update-progress-meta {
  display: flex;
  justify-content: space-between;
  margin-top: 6px;
  color: var(--muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.update-result {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}
.update-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  color: var(--muted);
  font-size: 12px;
}
.update-download {
  cursor: pointer;
  text-decoration: none;
}
.update-notes {
  margin-top: 14px;
  font-size: 12px;
  color: #53655b;
}
.update-notes summary {
  width: fit-content;
  cursor: pointer;
  color: var(--green);
}
.update-notes p {
  margin-top: 12px;
  max-height: 250px;
  overflow-y: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.8;
}
.update-panel :is(a, button, summary):focus-visible {
  outline: 3px solid #bdd2c2;
  outline-offset: 3px;
}
.spinning {
  animation: update-spin 1s linear infinite;
}
@keyframes update-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 600px) {
  .update-panel {
    padding: 22px;
  }
  .update-row {
    flex-wrap: wrap;
  }
  .update-check {
    margin-left: 51px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .spinning {
    animation: none;
  }
}
</style>
