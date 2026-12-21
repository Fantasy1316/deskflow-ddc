import { locale } from './index'

const exactRuntimeMessages: Record<string, string> = {
  '键鼠已切换': 'Keyboard & mouse switched',
  '设置已保存': 'Settings saved',
  '对端连接已断开': 'Peer connection closed',
  '对端已断开': 'Peer disconnected',
  '共享已停止': 'Sharing stopped',
  '共享会话已结束': 'Sharing session ended',
  '配对认证失败': 'Pairing authentication failed',
  '配对超时': 'Pairing timed out',
  '已通过 6 位短配对码完成新设备认证并下发加密密钥':
    'Authenticated new device via 6-digit pairing code and provisioned long-term encryption key',
  '短配对码已过期，请在提供端刷新后重试':
    '6-digit pairing code expired; refresh it on the host and retry',
  '短配对码连续输错 5 次，已自动作废并重新生成':
    '6-digit pairing code failed 5 times in a row; invalidated and regenerated automatically',
  '短配对码错误，请核对提供端显示的 6 位数字':
    'Incorrect 6-digit pairing code; check the code shown on the host',
  '短配对码错误或已失效，请核对提供端显示的 6 位数字':
    'Incorrect or expired 6-digit pairing code; check the code shown on the host',
  '显示连接正在恢复，重新尝试配对': 'Display connection is recovering; retrying pairing',
  '独立屏幕暂不可用，等待恢复后自动重连':
    'Independent screen temporarily unavailable; will reconnect automatically once restored',
  '独立屏幕已恢复，正在自动重连': 'Independent screen restored; reconnecting automatically',
  '共享已停止，已请求恢复显示输出；请以显示器实际画面为准':
    'Sharing stopped and display output restore requested; check your actual monitor screen',
  '已完成输出与键鼠切换，无需手动确认；若显示器未自动选源，可重试或恢复输出。软件无法直接读取实际输入源。':
    'Output and keyboard/mouse switched (no manual confirmation needed). If the monitor did not auto-switch, retry or restore output. Actual input cannot be read directly.',
  '两端输出已请求恢复；当前实际输入未知，请用明确目标的按钮重试或使用显示器实体按键。':
    'Output restore requested on both sides; current input is unknown. Retry with an explicit target button or use your monitor’s physical buttons.',
  '显示器输入指令已发送，请以实际画面为准':
    'Monitor input command sent; check your actual monitor screen',
  '输入切换指令已发送，请以实际画面为准':
    'Input switch command sent; check your actual monitor screen',
  '诊断日志已导出（不包含配对码或证书私钥）':
    'Diagnostic logs exported (pairing codes and private keys excluded)',
  '开始共享前请先停止旧版或独立 Deskflow 的共享。':
    'Please stop any legacy or standalone Deskflow instance before starting sharing.',
  '已取消当前剪贴板文件同步': 'Cancelled current clipboard file sync',
  '引擎状态通道已断开，已停止本次共享': 'Engine status channel disconnected; sharing stopped',
  '引擎连接证书与配对身份不一致，已停止共享':
    'Engine certificate does not match paired identity; sharing stopped',
  '仅切换显示器已启用：不建立局域网连接，不启动 Deskflow，不同步键鼠。输入源指令由本机发送，能否往返切换取决于显示器和连接链路。实际画面未验证。':
    'Display Only mode enabled: no LAN connection, no Deskflow engine, no input sync. Input commands are sent locally; round-trip switching depends on your monitor and cable.',
  '输入源读回值可能滞后，本次按最近已发送的目标反向切换；请以实际画面为准':
    'Read-back input value may lag; toggled opposite to the last sent target. Check your actual monitor screen.',
  '正在切换或等待显示器稳定，请稍后重试':
    'Switching or waiting for monitor to settle; please retry shortly',
  '目标没有可见屏幕，请使用快捷键或按钮切换画面':
    'Target has no visible screen; use the hotkey or button to switch display',
  '由对端代理 DDC 切屏仅支持完整共享模式':
    'Peer DDC Proxy switching is only available in Full Sharing mode',
  '两端都选择了“由对端代理 DDC 切屏”，至少需要一端启用 DDC/CI 切屏':
    'Both computers selected Peer DDC Proxy; at least one side must use DDC/CI',
  '“由对端代理 DDC 切屏”要求对端启用 DDC/CI 切屏，不能与 Signal Switch 信号切屏搭配使用':
    'Peer DDC Proxy requires the peer to use DDC/CI and cannot be paired with Signal Switch',
  '由对端代理 DDC 模式不在本机读取 DDC 输入':
    'Peer DDC Proxy mode does not read DDC input locally',
  '对端身份消息不兼容（可能是版本差异导致，如不支持新的切屏方式），请将两端更新到相同版本':
    'Incompatible peer identity message (likely a version mismatch with a newer display switching mode); please update both computers to the same version',
  '通过 DDC 端从非活动输入口代理切屏失败：当前显示器可能不支持从非活动口接收 DDC，可尝试关闭显示器 OSD 的 DP Deep Sleep，或将无 DDC 一端改为「Signal Switch 信号切屏」启用混合模式':
    'Peer DDC proxy switch from inactive input failed: your monitor may ignore DDC on inactive inputs. Try disabling DP Deep Sleep in the monitor OSD, or switch the non-DDC computer to "Signal Switch" for hybrid mode',
  '通过 DDC 端代理切屏失败：请检查 DDC 端显示器连接与输入源配置；若显示器不支持从非活动口切回，可尝试关闭显示器 OSD 的 DP Deep Sleep，或改用「Signal Switch 信号切屏」':
    'Peer DDC proxy switch failed: check the DDC peer’s monitor connection and input settings. If switching back from an inactive input fails, disable DP Deep Sleep in the monitor OSD or use "Signal Switch"',
  '输入源尚未切到目标电脑：当前显示器可能不支持从非活动口接收 DDC，可尝试关闭显示器 OSD 的 DP Deep Sleep，或将无 DDC 一端改为「Signal Switch 信号切屏」启用混合模式':
    'Monitor input has not switched to the target computer: your monitor may ignore DDC on inactive inputs. Try disabling DP Deep Sleep in the monitor OSD, or switch the non-DDC computer to "Signal Switch" for hybrid mode',
  '输入源指令已发送，稳定等待已超时；暂未确认实际画面，可稍后重试':
    'Input switch command sent, but settling timed out; actual display input is not confirmed yet, please retry shortly',
  '输入源指令已发送，但显示器仍停留在原画面（可能触发了显示器自动选源回弹或目标口暂无信号），已校正当前画面来源':
    'Input switch command sent, but the monitor remained on the previous input (possibly bounced back by monitor Auto-Source or no active signal on the target port); current display source has been reconciled',
  '控制台会话切换后无法重启服务引擎':
    'Failed to restart service engine after Windows console session switch',
  '后台服务只接受用户会话':
    'Background service only accepts interactive user sessions',
}

const patternRuntimeMessages: Array<[RegExp, (...args: string[]) => string]> = [
  [
    /^来自 (.+?) 的连接结束：(.+)$/,
    (_, addr, detail) => `Connection from ${addr} closed: ${translateRuntimeMessage(detail)}`,
  ],
  [
    /^连接 (.+?)（(.+?)）结束：(.+)$/,
    (_, addr, source, detail) =>
      `Connection to ${addr} (${source}) closed: ${translateRuntimeMessage(detail)}`,
  ],
  [/^已与 (.+?) 建立加密连接$/, (_, name) => `Encrypted connection established with ${name}`],
  [/^启动检查：(.+)$/, (_, detail) => `Startup check: ${translateRuntimeMessage(detail)}`],
  [/^控制监听失败：(.+)$/, (_, detail) => `Control listener failed: ${translateRuntimeMessage(detail)}`],
  [/^广播设备失败：(.+)$/, (_, detail) => `Failed to advertise device: ${translateRuntimeMessage(detail)}`],
  [
    /^设备发现不可用，仍可使用主机名或 IP：(.+)$/,
    (_, detail) =>
      `Device discovery unavailable (hostname or IP still works): ${translateRuntimeMessage(detail)}`,
  ],
  [
    /^共享结束后恢复显示输出失败：(.+)$/,
    (_, detail) =>
      `Failed to restore display output after stopping: ${translateRuntimeMessage(detail)}`,
  ],
  [
    /^唤醒后恢复显示输出失败：(.+)$/,
    (_, detail) =>
      `Failed to restore display output after wake: ${translateRuntimeMessage(detail)}`,
  ],
  [
    /^更新本机鼠标落点失败：(.+)$/,
    (_, detail) => `Failed to update local cursor position: ${translateRuntimeMessage(detail)}`,
  ],
  [
    /^更新跨屏边缘时停止引擎失败：(.+)$/,
    (_, detail) =>
      `Failed to stop engine while updating cross-screen edge: ${translateRuntimeMessage(detail)}`,
  ],
  [
    /^更新跨屏边缘时重启引擎失败：(.+)$/,
    (_, detail) =>
      `Failed to restart engine while updating cross-screen edge: ${translateRuntimeMessage(detail)}`,
  ],
  [/^托盘操作失败：(.+)$/, (_, detail) => `Tray action failed: ${translateRuntimeMessage(detail)}`],
  [
    /^快捷键注册失败，将自动重试：(.+)$/,
    (_, detail) => `Failed to register hotkey (will retry): ${translateRuntimeMessage(detail)}`,
  ],
  [
    /^锁屏快捷键注册失败，将自动重试：(.+)$/,
    (_, detail) => `Failed to register lock hotkey (will retry): ${translateRuntimeMessage(detail)}`,
  ],
  [
    /^登录启动项检测失败：(.+)$/,
    (_, detail) => `Failed to check login item: ${translateRuntimeMessage(detail)}`,
  ],
  [/^文件传输：(.+)$/, (_, detail) => `File transfer: ${translateRuntimeMessage(detail)}`],
  [/^托盘文件发送：(.+)$/, (_, detail) => `Tray file send: ${translateRuntimeMessage(detail)}`],
]

export function translateRuntimeMessage(message: string): string {
  if (locale.value !== 'en' || !message) return message
  const exact = exactRuntimeMessages[message]
  if (exact) return exact
  for (const [pattern, formatter] of patternRuntimeMessages) {
    const match = message.match(pattern)
    if (match) return formatter(...match)
  }
  return message
}
