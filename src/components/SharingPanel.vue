<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import HelpTip from './HelpTip.vue'
import OperationModePicker from './OperationModePicker.vue'
import SettingsLock from './SettingsLock.vue'
import PointerSettings from './PointerSettings.vue'
import ModifierSettings from './ModifierSettings.vue'
import WindowsServiceSettings from './WindowsServiceSettings.vue'
import LinuxSupport from './LinuxSupport.vue'
import StartupSettings from './StartupSettings.vue'
import { useConfigDraft } from '../composables/useConfigDraft'
import { t } from '../i18n'
import type { Action, Snapshot } from '../shared/types'
import type { ActionRunner } from '../shared/workspace'
const props = defineProps<{
  state: Snapshot
  busy: boolean
  checkingAccessibility: boolean
  execute: ActionRunner
}>()
const emit = defineEmits<{ action: [action: Action] }>()
const { draft, value, reset } = useConfigDraft(() => props.state.config)
const dirty = computed(() => JSON.stringify(value()) !== JSON.stringify(props.state.config))
const locked = computed(() => props.busy || props.state.running)
function submitSave() {
  if (locked.value || !dirty.value) return
  emit('action', { type: 'save', config: value() })
}
const isHost = computed(() => draft.role === 'host')
const windowsHost = computed(() => props.state.platform === 'win32' && isHost.value)
const reservedShortcut = computed(() => windowsHost.value && /\+F12$/.test(draft.shortcut))
const shortcuts = computed(() =>
  windowsHost.value
    ? [
        ...(reservedShortcut.value ? [draft.shortcut] : []),
        'control+alt+F10',
        'control+alt+F9',
        'control+alt+shift+F10',
      ]
    : ['control+alt+F12', 'control+alt+F10', 'control+alt+F9', 'control+alt+shift+F12'],
)
const label = (value: string) =>
  value
    .replace('control', 'Ctrl')
    .replace('alt', 'Alt')
    .replace('shift', 'Shift')
    .replaceAll('+', ' + ')
</script>
<template>
  <section>
    <div class="page-heading">
      <div>
        <h1>{{ t('共享设置') }}</h1>
        <p>{{ t('共享方式由你决定，键鼠可以连接在任意一端。') }}</p>
      </div>
      <button
        type="button"
        class="button primary"
        :disabled="locked || !dirty"
        @click="submitSave"
      >
        {{ t('保存共享设置') }}
      </button>
    </div>
    <OperationModePicker :state="state" :busy="busy" :execute="execute" />
    <StartupSettings :state="state" :busy="busy" @action="emit('action', $event)" />
    <LinuxSupport :state="state" :busy="busy" @action="emit('action', $event)" />
    <SettingsLock v-if="state.running" :busy="busy" @stop="emit('action', { type: 'stop' })" />
    <form id="sharing-settings-form" @submit.prevent="submitSave">
      <div class="panel">
        <div class="panel-heading">
          <span class="section-icon"><AppIcon name="keyboard" /></span>
          <div>
            <h2>
              {{ t('切换快捷键') }}
              <HelpTip :label="t('快捷键说明')">
                <p>
                  {{
                    t(
                      '停止共享后可修改；保存并开始共享后生效。Mac 上 Alt 对应 Option，F 功能键可能需要 Fn。快捷键被系统或其他应用占用时可能无法响应。',
                    )
                  }}
                </p>
              </HelpTip>
            </h2>
            <p>{{ t('画面与键鼠一起切换，由键鼠提供端处理全局快捷键。') }}</p>
          </div>
        </div>
        <p v-if="!isHost" class="hint">
          {{ t('本机是接收端，运行时使用提供端的快捷键和剪贴板设置。') }}
        </p>
        <label class="field"
          ><span>{{ t('在两台电脑之间切换') }}</span
          ><select v-model="draft.shortcut" :disabled="locked || !isHost">
            <option
              v-for="shortcut in shortcuts"
              :key="shortcut"
              :value="shortcut"
              :disabled="windowsHost && /\+F12$/.test(shortcut)"
            >
              {{ label(shortcut)
              }}{{ windowsHost && /\+F12$/.test(shortcut) ? t('（Windows 保留键）') : '' }}
            </option>
          </select></label
        >
        <div class="setting-row">
          <div>
            <strong>{{ t('恢复到键鼠提供端') }}</strong>
            <p>{{ t('保留快捷键，出现异常时尝试退回提供端。') }}</p>
          </div>
          <kbd>Ctrl + Alt + Esc</kbd>
        </div>
        <div class="setting-row">
          <div>
            <strong>{{ t('锁定 Windows 接收端') }}</strong>
            <p>{{ t('键鼠切到 Windows 后使用；也可从工作台或托盘菜单锁屏。') }}</p>
          </div>
          <kbd>Ctrl + Alt + Shift + L</kbd>
        </div>
      </div>
      <div v-if="reservedShortcut" class="inline-info" role="alert">
        {{ t('F12 是 Windows 保留键。请选择 Ctrl + Alt + F10 或 F9，保存后重新开始共享。') }}
      </div>
      <WindowsServiceSettings
        v-model="draft.windowsSecureInput"
        :state="state"
        :busy="busy"
        @action="emit('action', $event)"
      />
      <ModifierSettings
        v-model="draft.modifierMapping"
        :locked="locked"
        :is-host="isHost"
        :connected="state.connected"
        :host-mapping="state.peer?.modifierMapping"
      />
      <PointerSettings
        v-model:side="draft.layoutSide"
        v-model:video="draft.crossScreenVideo"
        v-model:retained="draft.retainedDisplayId"
        :locked="locked"
        :is-host="isHost"
        :state="state"
      />
      <div class="panel">
        <div class="panel-heading">
          <span class="section-icon"><AppIcon name="clipboard" /></span>
          <div>
            <h2>{{ t('剪贴板共享') }}</h2>
            <p>{{ t('由 Deskflow 在设备之间同步支持的文字、图片等格式。') }}</p>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <strong>{{ t('启用跨设备复制与粘贴') }}</strong>
            <p>{{ t('与键鼠连接一起启用，App 不记录剪贴板内容。') }}</p>
          </div>
          <label class="switch-toggle"
            ><input
              v-model="draft.clipboard"
              type="checkbox"
              :disabled="locked || !isHost"
              :aria-label="t('启用剪贴板共享')" /><span></span
          ></label>
        </div>
        <label class="field small-field"
          ><span>{{ t('单次剪贴板传输上限') }}</span
          ><select
            v-model.number="draft.clipboardMegabytes"
            :disabled="locked || !isHost || !draft.clipboard"
          >
            <option :value="1">1 MB</option>
            <option :value="4">4 MB</option>
            <option :value="8">8 MB</option>
            <option :value="16">16 MB</option>
            <option :value="32">32 MB</option>
          </select></label
        >
      </div>
      <div class="panel">
        <div class="panel-heading">
          <span class="section-icon"><AppIcon name="wifi" /></span>
          <div>
            <h2>{{ t('局域网连接') }}</h2>
            <p>{{ t('同一局域网直连，两端控制端口需要一致。') }}</p>
          </div>
        </div>
        <div class="two-fields">
          <label class="field"
            ><span>{{ t('控制连接端口') }}</span
            ><input
              v-model.number="draft.controlPort"
              type="number"
              min="1024"
              max="65535"
              required
              :disabled="locked" /></label
          ><label class="field"
            ><span>{{ t('键鼠共享端口') }}</span
            ><input
              v-model.number="draft.deskflowPort"
              type="number"
              min="1024"
              max="65535"
              required
              :disabled="locked"
          /></label>
        </div>
        <p class="hint">{{ t('使用加密控制连接与 Deskflow TLS') }}</p>
      </div>
    </form>
    <div class="panel">
      <div class="panel-heading">
        <span class="section-icon"><AppIcon name="cable" /></span>
        <div>
          <h2>{{ t('本机运行环境') }}</h2>
          <p>
            {{
              t(
                '已内置 Deskflow 1.27.0，无需另行安装。开始共享前请退出其他 Deskflow 实例及旧版共享。',
              )
            }}
          </p>
        </div>
      </div>
      <div class="dependency-row">
        <div>
          <strong>{{ t('键鼠与剪贴板引擎') }}</strong>
          <p :class="{ 'copyable-text': !!state.config.deskflowPath }">
            {{ state.config.deskflowPath || t('使用内置 Deskflow 1.27.0（离线可用）') }}
          </p>
        </div>
        <span :class="['badge', state.dependencies.deskflow ? 'success' : 'neutral']">{{
          state.dependencies.deskflow
            ? state.engineSource === 'external'
              ? t('外部引擎')
              : t('内置就绪')
            : t('引擎未准备')
        }}</span
        ><button
          class="button secondary compact"
          :disabled="locked"
          @click="emit('action', { type: 'chooseDeskflow' })"
        >
          {{ t('选择程序') }}
        </button>
      </div>
      <button
        v-if="state.config.deskflowPath"
        class="text-button"
        :disabled="locked"
        @click="emit('action', { type: 'useBundledEngine' })"
      >
        {{ t('恢复使用内置引擎') }}
      </button>
      <div class="dependency-row">
        <div>
          <strong>{{ t('显示器控制组件') }}</strong>
          <p>
            {{
              state.platform === 'linux'
                ? 'Linux ddcutil / I²C / DDC/CI'
                : state.platform === 'win32'
                  ? 'Windows DXVA2 / DDC/CI'
                  : t('macOS 原生 DDC/CI')
            }}
          </p>
        </div>
        <span :class="['badge', state.dependencies.displayControl ? 'success' : 'neutral']">{{
          state.dependencies.displayControl ? t('组件可用') : t('组件未就绪')
        }}</span>
      </div>
      <p class="hint">
        {{ t('组件可用不代表显示器支持 DDC 输入切换，请在“显示器与输入”中分别测试两个方向。') }}
      </p>
      <div v-if="state.platform === 'darwin'" class="dependency-row">
        <div>
          <strong>{{ t('辅助功能权限') }}</strong>
          <p>
            {{ t('检测本应用的切换权限，返回应用时自动刷新；Deskflow 的键鼠共享权限需单独开启。') }}
          </p>
        </div>
        <span :class="['badge', state.dependencies.accessibility ? 'success' : 'neutral']">{{
          state.dependencies.accessibility ? t('已授权') : t('未检测到授权')
        }}</span
        ><button
          class="button secondary compact"
          :disabled="busy"
          :aria-busy="checkingAccessibility"
          @click="emit('action', { type: 'checkAccessibility' })"
        >
          {{ checkingAccessibility ? t('检测中…') : t('重新检测') }}</button
        ><button
          class="button secondary compact"
          :disabled="busy"
          @click="emit('action', { type: 'openAccessibility' })"
        >
          {{ t('打开系统设置') }}
        </button>
      </div>
    </div>
    <div v-if="dirty && !state.running" class="sticky-save-bar" role="status" aria-live="polite">
      <span class="sticky-save-label"><i></i>{{ t('有未保存的修改') }}</span>
      <div class="sticky-save-actions">
        <button type="button" class="button secondary compact" :disabled="locked" @click="reset">
          {{ t('放弃修改') }}
        </button>
        <button type="button" class="button primary compact" :disabled="locked" @click="submitSave">
          {{ t('保存共享设置') }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.sticky-save-bar {
  position: sticky;
  bottom: 16px;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 8px;
  padding: 12px 18px;
  border: 1px solid var(--soft-border);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(8px);
  box-shadow: 0 8px 24px rgba(27, 43, 41, 0.1);
}
.sticky-save-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 500;
  color: var(--ink);
}
.sticky-save-label i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--green);
}
.sticky-save-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
