import type { Action, Config, Snapshot } from './types'
import { t } from '../i18n'

export function platformLabel(platform: string): string {
  return (
    ({ darwin: 'macOS', win32: 'Windows', linux: 'Ubuntu / Linux' } as Record<string, string>)[
      platform
    ] ?? t('浏览器预览')
  )
}

export type ActionRunner = (action: Action) => Promise<boolean>
export interface ActionFailure {
  action: Action['type'] | 'snapshot' | 'runtime'
  message: string
  retry?: Action
}
export const actionLabels: Partial<Record<ActionFailure['action'], string>> = {
  saveStartup: '保存启动设置',
  checkStartup: '检测登录启动项',
  save: '保存设置',
  start: '建立共享连接',
  switch: '切换画面与键鼠',
  confirmDisplaySource: '确认当前画面来源',
  detectDisplaySource: '检测当前输入源',
  testInput: '测试显示器输入',
  detectDdc: '检测输入控制方式',
  rememberDdcProfile: '记住已验证的输入配置',
  checkOutput: '检测显示输出',
  restoreOutput: '恢复显示输出',
  emergencyStop: '停止共享并恢复输出',
  scanDisplays: '扫描显示器',
  scan: '扫描显示器',
  snapshot: '读取设备状态',
  discover: '发现局域网设备',
  checkAccessibility: '检测辅助功能权限',
}
export function shortDeviceName(name: string | null | undefined): string {
  if (!name) return ''
  return name.replace(/\.local$/i, '')
}
export function deviceName(state: Snapshot, id: string | null | undefined): string {
  if (!id) return t('未知设备')
  if (id === state.deviceId) return shortDeviceName(state.config.deviceName)
  if (id === state.peer?.id) return shortDeviceName(state.peer.name)
  return t('另一台电脑（当前离线）')
}
export function pictureCommandLabel(state: Snapshot): string {
  const source = state.displaySource
  if (source?.kind === 'checking') return t('正在识别当前输入源…')
  if (
    state.displayStatus === 'commanded' &&
    (source?.kind === 'ddc' || source?.kind === 'manual') &&
    source.device === state.displayDeviceId
  )
    return t('当前来源：{device}（{method}）', {
      device: deviceName(state, source.device),
      method: source.kind === 'ddc' ? t('DDC 读取') : t('用户确认'),
    })
  if (source?.kind === 'unknown') return t('请选择当前画面来源')
  if (
    state.config.displayMethod === 'signal' &&
    state.displayDeviceId &&
    state.displayStatus === 'commanded'
  )
    return t('最近切换至 {device}', { device: deviceName(state, state.displayDeviceId) })
  if (state.displayStatus === 'uncertain') return t('画面来源待确认')
  if (state.config.mode === 'display-only') {
    if (state.displayStatus !== 'commanded' || !state.displayTarget)
      return t('尚无已记录的画面指令')
    return state.displayTarget === 'local'
      ? t('最近指令切到 {device} 的输入', { device: state.config.deviceName })
      : t('最近指令切到另一输入（{input}）', { input: state.config.peerInput ?? '' })
  }
  if (state.displayStatus !== 'commanded' || !state.displayDeviceId)
    return t('尚无已记录的画面指令')
  return t('最近指令切到 {device}', { device: deviceName(state, state.displayDeviceId) })
}
export function displayMappingValid(config: Config): boolean {
  if (config.displayMethod === 'peer-ddc') return config.mode === 'sharing'
  if (config.displayMethod === 'signal')
    return (
      config.mode === 'sharing' && !!config.outputId.trim() && config.crossScreenVideo === 'manual'
    )
  return (
    !!config.displayId &&
    config.localInput !== null &&
    config.peerInput !== null &&
    config.localInput !== config.peerInput &&
    [config.localInput, config.peerInput].every((n) => Number.isInteger(n) && n >= 0 && n <= 65535)
  )
}
// Keep save and start ordered, including when the native save rejects.
export async function saveThenStart(
  run: ActionRunner,
  config: Config,
  pairingCode?: string,
): Promise<boolean> {
  if (!(await run({ type: 'save', config }))) return false
  return run({ type: 'start', pairingCode })
}
