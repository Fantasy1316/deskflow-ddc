export const enMessages: Record<string, string> = {
  // Navigation, lookup maps & common labels
  '工作台': 'Dashboard',
  '设备与配对': 'Devices & Pairing',
  '显示器与输入': 'Display & Input',
  '共享设置': 'Sharing Settings',
  '切换设置': 'Switch Settings',
  '文件传输': 'File Transfer',
  '活动记录': 'Activity Log',
  '关于我们': 'About',

  // Action labels (src/shared/workspace.ts & RuntimeError.vue)
  '保存启动设置': 'Save startup settings',
  '检测登录启动项': 'Check login item',
  '保存设置': 'Save settings',
  '建立共享连接': 'Start sharing',
  '切换画面与键鼠': 'Switch display & input',
  '确认当前画面来源': 'Confirm display source',
  '检测当前输入源': 'Detect current input',
  '测试显示器输入': 'Test display input',
  '检测输入控制方式': 'Detect input protocol',
  '记住已验证的输入配置': 'Remember verified input profile',
  '检测显示输出': 'Check display output',
  '恢复显示输出': 'Restore display output',
  '停止共享并恢复输出': 'Stop sharing & restore output',
  '扫描显示器': 'Scan displays',
  '读取设备状态': 'Read device status',
  '发现局域网设备': 'Discover LAN devices',
  '检测辅助功能权限': 'Check Accessibility permission',
  '运行显示器切换': 'Display switching',
  '运行共享功能': 'Sharing',

  // Switch stage labels (src/shared/switch-progress.ts)
  '恢复目标输出': 'Restoring target output',
  '转移键鼠': 'Transferring keyboard & mouse',
  '停用原输出': 'Disabling previous output',
  '保留输出状态': 'Committing output state',
  '发送输入源指令': 'Sending input source command',
  '等待显示器稳定': 'Waiting for display to settle',

  // Transfer status labels (src/shared/transfers.ts)
  '等待接收确认': 'Waiting for acceptance',
  '等待对端接收或继续': 'Waiting for peer to accept or resume',
  '正在连接': 'Connecting',
  '传输与校验中': 'Transferring & verifying',
  '等待处理同名项目': 'Waiting to resolve name conflict',
  '已暂停': 'Paused',
  '已完成': 'Completed',
  '已取消': 'Cancelled',

  // About links & error (src/components/AboutPanel.vue)
  '开源仓库': 'Source Repository',
  '查看源代码，参与项目建设': 'Browse source code and contribute',
  '使用指南': 'User Guide',
  '从首次配对到显示器配置': 'From first pairing to display setup',
  '版本更新': 'Releases',
  '查看更新内容与下载安装包': 'View release notes and download installers',
  '反馈与建议': 'Feedback & Issues',
  '报告问题，分享你的使用体验': 'Report bugs or share suggestions',
  '暂时无法打开浏览器，请复制下方链接后访问。':
    'Unable to open your browser. Copy the link below to open it manually.',

  // DisplayTestStep status labels
  '尚未测试': 'Not tested yet',
  '正在发送指令…': 'Sending command…',
  '指令已发送，等待你确认画面': 'Command sent — waiting for your confirmation',
  '本页已由你确认画面正确': 'Confirmed on this page',
  '画面未切到预期电脑，请检查数值或连接':
    'Display did not switch as expected — check input value or cable',
  '指令发送失败，请查看上方错误详情': 'Failed to send command — see error details above',

  // App shell, header, sidebar & notices
  '仅切换显示器': 'Display Only',
  '完整共享 · {role}': 'Full Sharing · {role}',
  '提供键鼠': 'Host',
  '接收键鼠': 'Client',
  '显示器切换已启用': 'Display Switch Active',
  '仅切换显示器 · 未启用': 'Display Only · Inactive',
  '引擎连接失败': 'Engine Error',
  '共享已连接': 'Connected',
  '引擎连接中': 'Connecting Engine',
  '等待连接': 'Waiting',
  '尚未连接': 'Disconnected',
  '一屏双机 · 自由切换': 'One Monitor · Two Computers',
  '工作空间': 'Workspace',
  '主导航': 'Main navigation',
  '有新的错误记录': 'New error logged',
  '本机': 'This PC',
  '切换界面语言': 'Switch language',
  '停用显示器切换': 'Disable Display Switch',
  '正在恢复…': 'Restoring…',
  '停用切换': 'Disable',
  '停止共享': 'Stop Sharing',
  '浏览器预览 · 显示器、网络与键鼠操作需要打开桌面 App':
    'Browser Preview · Display, network, and input controls require the desktop app',
  '正在读取设备状态…': 'Loading device status…',
  '本机 DDC 控制 · 无需网络连接': 'Local DDC Control · No Network Required',
  '局域网直连 · 数据留在你的设备之间': 'Direct LAN · Data Stays Between Your Devices',
  '一个工作空间，两台电脑': 'One workspace, two computers',
  '关闭提示': 'Dismiss notice',
  '无法连接应用后端：{error}': 'Unable to connect to app backend: {error}',
  '我的电脑': 'My Computer',
  '已更新预览配置。硬件功能请在桌面 App 中使用。':
    'Preview config updated. Use the desktop app for hardware features.',
  '当前为浏览器预览，请打开桌面 App 执行此操作。':
    'Browser preview mode — open the desktop app to perform this action.',
  '共享已停止，已请求恢复输出': 'Sharing stopped; output restore requested',
  '设置已保存': 'Settings saved',
  '启动设置已保存，下次启动应用时生效': 'Startup settings saved; takes effect on next launch',
  '登录启动项检测已完成': 'Login item check completed',
  '配对码已复制': 'Pairing code copied',
  '权限检测已完成': 'Permission check completed',
  '后台服务已安装，请启用安全桌面控制并保存设置':
    'Background service installed. Enable Secure Desktop control and save settings.',
  '后台服务已移除，已恢复普通共享模式':
    'Background service removed; reverted to standard sharing mode',
  '后台服务检测已完成': 'Background service check completed',
  'Windows 已接受锁屏请求': 'Windows accepted the lock request',
  '未收到错误详情，请导出诊断日志。': 'No error details received. Please export diagnostic logs.',
  '无法启用拖放，可点击选择文件：{error}':
    'Drag-and-drop unavailable; click to choose files instead: {error}',
  '浏览器预览，发送文件请使用桌面 App': 'Browser preview — use the desktop app to send files',
  '正在读取连接状态…': 'Loading connection status…',
  '无法读取发送面板状态：{error}': 'Unable to read send panel status: {error}',
  '检查更新失败，请稍后重试。': 'Update check failed. Please try again later.',
  '未知的项目链接': 'Unknown project link',
  '无法识别版本号': 'Unrecognized version number',
  '已取消检查': 'Update check cancelled',
  'GitHub 暂时限制了查询，请稍后重试，或直接查看版本页面。':
    'GitHub rate-limited the request. Try again later or open the releases page.',
  '暂未找到公开的正式版本，请前往版本页面查看。':
    'No public stable release found yet. Check the releases page.',
  '查询失败（HTTP {status}），请稍后重试。':
    'Request failed (HTTP {status}). Please try again later.',
  '版本信息格式异常，请前往版本页面查看。':
    'Unexpected release response format. Check the releases page.',
  '未获取到有效的正式版本信息，请前往版本页面查看。':
    'No valid stable release info returned. Check the releases page.',
  '不是正式版本': 'Not a stable release',
  '无法识别最新正式版本，请前往版本页面查看。':
    'Could not parse the latest release version. Check the releases page.',
  '检查更新超时，请检查网络后重试。': 'Update check timed out. Check your network and try again.',
  '无法连接 GitHub，请检查网络后重试，或直接查看版本页面。':
    'Cannot reach GitHub. Check your network or open the releases page.',
  '自动选源兜底需要联网共享，画面仅由快捷键或按钮切换':
    'Auto-source fallback requires network sharing with manual hotkey/button display switching',
  '控制端口和键鼠端口必须不同': 'Control port and keyboard/mouse port must be different',
  '两台电脑的输入源数值必须不同': 'The two computers must use different input source values',

  // DDC diagnosis
  '指令已发送，但画面未切到预期电脑': 'Command sent, but display did not switch as expected',
  '说明链路可以发送指令，但输入源编号或显示器切源规则与当前映射不一致。':
    'Commands can reach the monitor, but the input code or monitor switching behavior does not match your mapping.',
  '核对实际输入值：先手动把显示器切到另一台电脑，点击右上角「扫描显示器」读取其当前输入值，再将两端数值对应填写。':
    'Verify actual input codes: manually switch the monitor to the other computer, click "Scan Displays" to read its current input value, and enter matching values on both ends.',
  '尝试厂商协议：部分显示器（如 LG / 三星 / 戴尔 USB-C）使用扩展 VCP 编码，可在上方切换 DDC 协议后重新测试。':
    'Try vendor protocol: some monitors (e.g. LG, Samsung, Dell USB-C) use extended VCP codes. Switch the DDC protocol above and re-test.',
  '确认两端分别生效：部分显示器只接受当前活动画面所在电脑发出的指令；若单端硬件确实不支持 DDC，可改用上方的「信号切屏」。':
    'Verify both sides: some monitors only accept DDC commands from the currently active input. If one side does not support DDC, try "Auto-source fallback" above.',
  'Windows 端 DDC 指令发送失败': 'Windows DDC command failed',
  '系统或显示链路拒绝了 VCP 输入源写入（常见于转接坞/线缆不支持 DDC/CI、显示器深度休眠或被其他控制软件占用）。':
    'Windows or the display link rejected the VCP write (commonly caused by docks/cables without DDC/CI, deep sleep, or conflicting monitor utilities).',
  '检查视频链路：优先使用直连 DisplayPort 或 HDMI 线，避开无源转接头、扩展坞或 KVM 切换器。':
    'Check video cable: use a direct DisplayPort or HDMI connection and avoid passive adapters, docks, or KVM switches.',
  '关闭冲突软件：临时退出 Monitorian、Twinkle Tray、ClickMonitorDDC 及显示器官方管理软件（如 Dell Display Manager、LG OnScreen Control）后重试。':
    'Close conflicting apps: temporarily quit Monitorian, Twinkle Tray, ClickMonitorDDC, Dell Display Manager, or LG OnScreen Control and retry.',
  '核对显示器菜单与驱动：确认显示器 OSD 已开启 DDC/CI、关闭「深度睡眠 / 省电模式」，并确保显卡驱动为最新正式版；若仍不可用，可改用「信号切屏」。':
    'Check OSD & drivers: enable DDC/CI in the monitor OSD, disable Deep Sleep / Eco Mode, and update your GPU driver. Otherwise, try "Auto-source fallback".',
  'macOS 端 DDC 指令发送失败': 'macOS DDC command failed',
  '当前视频接口或显示器未响应 DDC/CI 写入（部分 Apple Silicon Mac 的内置 HDMI 口或扩展坞会屏蔽 DDC 通道）。':
    'The video port or monitor did not respond to DDC/CI writes (some Apple Silicon built-in HDMI ports or docks block DDC).',
  '优先改用 USB-C / Thunderbolt 转 DP 直连线，尽量避开不支持 DDC 透传的扩展坞或 HDMI 转接器。':
    'Prefer a direct USB-C / Thunderbolt to DisplayPort cable and avoid docks or HDMI adapters that block DDC.',
  '关闭冲突软件：临时退出 BetterDisplay、MonitorControl、Lunar 等调光/切源工具后重试。':
    'Close conflicting apps: temporarily quit BetterDisplay, MonitorControl, or Lunar and retry.',
  '确认显示器 OSD 已开启 DDC/CI 并关闭深度休眠；若接口本身受限，可在上方改用「信号切屏（无需 DDC）」。':
    'Enable DDC/CI and disable Deep Sleep in the monitor OSD. If the port is hardware-limited, switch to "Auto-source fallback" above.',
  'DDC 输入源指令发送失败': 'DDC input command failed',
  '当前显示链路未响应 DDC/CI 写入请求，请按以下步骤排查。':
    'The display link did not respond to the DDC/CI write. Try these troubleshooting steps.',
  '确认显示器菜单中已开启 DDC/CI，并尝试直连 DP / HDMI 线缆（避开转接坞）。':
    'Confirm DDC/CI is enabled in the monitor OSD and try a direct DP/HDMI cable (bypassing docks).',
  '确认当前用户具备 /dev/i2c-* 权限且未与其他 DDC 工具冲突。':
    'Verify your user has /dev/i2c-* permissions and no other DDC tool is running.',
  '若显示器或线缆不支持 DDC 切源，可在上方切换为「信号切屏」。':
    'If the monitor or cable does not support DDC switching, try "Auto-source fallback" above.',

  // DDC protocol, error guidance & output selection
  '兼容输入控制（部分 LG）': 'Compatible Input Control (some LG)',
  '标准输入控制': 'Standard Input Control',
  '在系统设置中检查辅助功能权限，返回后重新检测；共享连接需保持就绪。':
    'Check Accessibility permission in System Settings, then return and re-check. Keep sharing ready.',
  '检查共享权限': 'Check Permissions',
  '画面未恢复时先停止共享；若提示本机输出待恢复，可从主界面或托盘选择“恢复本机显示输出”重试。必要时用显示器实体按键选回输入。':
    'Stop sharing if the display does not recover. If local output recovery is pending, use "Restore Local Output" from the app or tray, or use the monitor buttons.',
  '检查显示器配置': 'Check Display Setup',
  '检查两端引擎是否就绪及提供端权限；无法恢复控制时，先停止共享并恢复输出。':
    'Check that both engines are ready and host permissions are granted. Stop sharing and restore output if control is stuck.',
  '检查共享设置': 'Check Sharing Settings',
  '确认另一端正在运行、两端位于同一局域网，检查地址及配对状态后重新连接。':
    'Confirm the other computer is running on the same LAN, verify address and pairing, then reconnect.',
  '检查设备连接': 'Check Connection',
  '本机 DDC 指令未被显示器接受：请优先直连 DP/HDMI 线、关闭 Monitorian / BetterDisplay 等冲突软件、确认显示器 OSD 已开启 DDC/CI，或前往“显示器与输入”查看排查建议。':
    'The monitor rejected the local DDC command: use a direct DP/HDMI cable, close Monitorian/BetterDisplay, enable DDC/CI in OSD, or check troubleshooting in Display & Input.',
  '查看 DDC 排查建议': 'View DDC Guide',
  '检查输入源映射、显示器菜单和视频连接。读取失败不能直接判定显示器不支持切换。':
    'Check input mapping, monitor OSD, and video cables. Read failures alone do not mean switching is unsupported.',
  '检查相关设置；仍无法完成时，请导出诊断日志并保留操作步骤。':
    'Review related settings. If the issue persists, export diagnostic logs with your steps.',
  '查看活动记录': 'View Activity Log',
  '内置屏不能作为允许断开的共用输出': 'Built-in display cannot be used as a disconnectable shared output',
  '此屏幕已配置为独立屏幕，请选择另一块共用屏幕':
    'This display is set as an independent screen; choose another shared display',
  '镜像输出暂不支持，请先改为扩展显示':
    'Mirrored output is not supported; switch to Extended display first',
  '输出未启用，请先恢复视频连接': 'Output is inactive; restore video connection first',
  '内置屏': 'Built-in',
  '外接屏': 'External',
  '已配置共用屏': 'Configured Shared Display',
  '不可选：{reason}': 'Unavailable: {reason}',

  // Workspace helpers
  '浏览器预览': 'Browser Preview',
  '未知设备': 'Unknown Device',
  '另一台电脑（当前离线）': 'Other Computer (Offline)',
  '正在识别当前输入源…': 'Detecting current input…',
  '当前来源：{device}（{method}）': 'Current source: {device} ({method})',
  'DDC 读取': 'DDC Read',
  '用户确认': 'Confirmed',
  '请选择当前画面来源': 'Select current display source',
  '最近切换至 {device}': 'Last switched to {device}',
  '画面来源待确认': 'Display source unconfirmed',
  '尚无已记录的画面指令': 'No display command recorded yet',
  '最近指令切到 {device} 的输入': 'Last command switched to {device}',
  '最近指令切到另一输入（{input}）': 'Last command switched to other input ({input})',
  '最近指令切到 {device}': 'Last command switched to {device}',

  // About page
  '让两台电脑，共享一个顺手的工作空间。': 'One seamless workspace shared across two computers.',
  'MIT 开源': 'MIT Open Source',
  '少一次拔插，少一次伸手切换。Deskflow DDC 将显示器输入源切换与键鼠共享放在一起，让你在两台电脑之间更从容地工作。':
    'Less unplugging, less reaching for monitor buttons. Deskflow DDC brings display input switching and keyboard/mouse sharing together so you can move smoothly between two computers.',
  '你可以在局域网内共享键鼠、剪贴板与文件，也可以只用它切换显示器输入源。按你的工作习惯，选择适合自己的方式。':
    'Share keyboard, mouse, clipboard, and files over LAN, or use it solely to switch monitor inputs — choose what fits your workflow.',
  '由 Fantasy1316 发起，感谢每一位反馈、分享与贡献代码的朋友。':
    'Started by Fantasy1316. Thanks to everyone who reports issues, shares feedback, and contributes code.',
  '项目与帮助': 'Project & Help',
  '开源与致谢': 'Open Source & Credits',
  '项目原创代码以 MIT 许可证开放。键鼠共享基于 Deskflow，显示器控制得益于 m1ddc 与 MonitorControl，应用由 Tauri、Rust 与 Vue 构建。感谢这些开源项目和背后的贡献者。':
    'Original code is licensed under MIT. Input sharing is powered by Deskflow, display control draws inspiration from m1ddc and MonitorControl, and the app is built with Tauri, Rust, and Vue. Thanks to all contributors.',
  'Deskflow DDC 是独立社区项目，与 Deskflow 官方无隶属关系。内置引擎及其他第三方组件遵循各自许可证。':
    'Deskflow DDC is an independent community project and is not affiliated with official Deskflow. Bundled engines and third-party components follow their own licenses.',
  'MIT 许可证': 'MIT License',
  '第三方开源声明': 'Third-Party Notices',

  // Activity panel
  '出现错误后，导出两台电脑的诊断日志即可协助排查。':
    'When an issue occurs, export diagnostic logs from both computers to help troubleshoot.',
  '导出诊断日志': 'Export Diagnostic Logs',
  '诊断日志': 'Diagnostic Logs',
  '日志写入失败': 'Log Write Failed',
  '已开启自动日志记录': 'Automatic Logging Enabled',
  '请在桌面 App 中导出诊断日志。': 'Open the desktop app to export diagnostic logs.',
  '部分记录暂存在内存中，请立即导出；退出后内存记录不会保留。':
    'Some entries are held in memory only. Export now before quitting.',
  '日志跨重启保留，最多 5 个文件、每个 2 MB。导出文件包含版本、运行状态与近期日志。':
    'Logs persist across restarts (up to 5 files, 2 MB each). Exports include version, runtime state, and recent logs.',
  '包含设备名和局域网地址；不收集键鼠操作或剪贴板内容，配对码与私钥会过滤。':
    'Includes device names and LAN addresses; never collects keystrokes or clipboard content. Pairing codes and private keys are redacted.',
  '日志目录': 'Log Folder',
  '配置目录': 'Config Folder',
  '还没有活动记录': 'No activity yet',
  '开始配置或共享后，运行结果会显示在这里。':
    'Runtime events will appear here once you configure or start sharing.',

  // Dashboard
  '尚未建立键鼠共享': 'Sharing not connected',
  '配置显示器': 'Configure Display',
  '保存两个输入源，测试往返切换': 'Save both input sources and test round-trip switching',
  '设置切换快捷键': 'Set Switch Hotkey',
  '配置本机快捷键，无需配对': 'Configure a local hotkey — no pairing needed',
  '选择外接屏，测试两台电脑的输入源': 'Select external monitor and test both inputs',
  '配对设备': 'Pair Devices',
  '指定键鼠提供端，建立局域网连接': 'Choose the host computer and connect over LAN',
  '查看快捷键与鼠标跨屏方式': 'Review hotkeys and mouse edge switching',
  '无需网络连接，仅通过本机切换显示器输入源。':
    'Switch monitor inputs directly from this computer — no network needed.',
  '查看设备状态，切换共享显示器和键鼠。':
    'View device status and switch your shared display and keyboard/mouse.',
  '管理设备': 'Manage Devices',
  '无需局域网，无需配对；只切换画面，键鼠保持原样。请先验证两个方向都能切换。':
    'No LAN or pairing required — switches display only while keeping keyboard and mouse untouched. Verify both directions first.',
  '启用显示器切换': 'Enable Display Switch',
  '连接准备': 'Setup Checklist',
  '开始使用': 'Get Started',
  '完成配置后，点击上方启用显示器切换': 'Once configured, click Enable Display Switch above',
  '完成配置后，在设备页开始共享': 'Once configured, start sharing from Devices & Pairing',
  '映射已保存 · 画面需实测': 'Mapping saved · test display',
  '已就绪': 'Ready',
  '前往配置': 'Configure',
  '控制方式': 'Control Mode',
  '设备连接': 'Connection',
  '本机直接发送 DDC': 'Local DDC Direct',
  '对端已连接': 'Peer Connected',
  '等待对端连接': 'Waiting for Peer',
  '不建立网络连接，不启动 Deskflow': 'No network connection; Deskflow engine not started',
  '控制连接与键鼠引擎已就绪': 'Control link and input engine ready',
  '控制连接已认证，键鼠引擎未就绪': 'Control link authenticated; input engine not ready',
  '请保持两台电脑位于同一局域网': 'Keep both computers on the same LAN',
  '键鼠当前归属': 'Active Keyboard & Mouse',
  '不转移键鼠': 'Input stays local',
  '正在协调切换…': 'Coordinating switch…',
  '键盘鼠标继续由当前系统或其他软件管理。':
    'Keyboard and mouse remain managed by the OS or other software.',
  '键鼠可独立跨屏，不代表显示器画面已切换。':
    'Keyboard and mouse can cross screens independently of display input switching.',
  '画面来源状态': 'Display Source Status',
  '软件未确认物理画面，请以显示器实际显示为准。':
    'Physical screen output is not verified; go by what the monitor actually shows.',
  '切换快捷键': 'Switch Hotkey',
  '快捷键由键鼠提供端设置': 'Hotkey is managed by the host computer',
  '查看切换设置': 'View Switch Settings',
  '查看共享设置': 'View Sharing Settings',
  'Mac 上 Alt 对应 Option；F 功能键可能需要同时按 Fn。异常时可尝试 Ctrl + Alt + Esc 恢复键鼠。':
    'On Mac, Alt is Option; F-keys may require Fn. Press Ctrl + Alt + Esc to recover input if needed.',

  // Device discovery & display method
  '附近的键鼠提供端': 'Nearby Host Computers',
  '提供端开始等待连接后可被发现，选择后仍需配对码认证。':
    'Hosts appear once waiting for connections. Pairing code authentication is still required.',
  '正在查找…': 'Scanning…',
  '查找设备': 'Find Devices',
  '选择': 'Select',
  '未发现设备时，可手动填写主机名和备用 IP。跨子网或禁用组播的网络可能无法发现。':
    'If no device is found, enter the hostname and fallback IP manually. Cross-subnet or multicast-blocked networks may prevent discovery.',
  '切屏方式': 'Display Switching Method',
  '支持 DDC 时优先使用 DDC。两端可独立选择 DDC 或自动选源（支持一端 DDC + 一端信号切屏的混合模式）。':
    'Prefer DDC when supported. Each computer can independently use DDC or Auto-Source (hybrid DDC + Signal switching is supported).',
  '如何切换共用显示器': 'How to switch the shared display',
  'DDC/CI 输入源切换（默认）': 'DDC/CI Input Switching (Default)',
  'Signal Switch 信号切屏': 'Signal Switch',
  '请先在显示器菜单开启自动选择输入源。两端需保持联网；目标输出恢复、键鼠归属确认和原输出停用成功后自动完成切换，无需手动确认。失败时会请求恢复输出。软件无法直接读取实际输入源，显示器实体按键改源后请用明确目标的按钮校正。':
    'Enable Auto-Input Select in your monitor OSD first. Both computers must stay connected; switching completes automatically once output and input handoff succeed, and rolls back on failure. Use explicit target buttons to resync after using physical monitor buttons.',
  '允许断开的本机共用显示输出': 'Local shared display output allowed to disconnect',
  '扫描并选择本机共用外接输出': 'Scan and select your local shared external output',
  '已保存的输出（当前未扫描到）': 'Saved output (not currently detected)',
  '点击上方“扫描本机输出”，选择共用屏幕后一次保存即可；扫描不会停用输出或修改已保存配置。':
    'Click "Scan Local Outputs" above, select the shared display, and save. Scanning does not disable outputs or alter saved settings.',
  'macOS 使用内置的原生输出控制，无需安装其他软件。请保留 MacBook 内置屏或另一块活动屏幕；暂不支持镜像输出。':
    'macOS uses built-in native output control with no extra software. Keep the MacBook screen or another active display enabled; mirrored output is unsupported.',
  '多屏或镜像模式请使用 DDC。实体键鼠或其他软件输入可能提前唤醒输出，实际寻源与恢复速度取决于设备。':
    'Use DDC for multi-monitor or mirrored setups. Physical input may wake the output early; switch speed depends on your hardware.',
  '画面仅由快捷键或按钮切换，鼠标边缘不会触发断开输出。停止共享、连接断开或主应用退出时会请求恢复本机输出。':
    'Display switches only via hotkey or button — mouse edges will not disconnect outputs. Stopping sharing, disconnecting, or quitting restores local output.',
  '检测输出控制条件': 'Check Output Conditions',
  '扫描可直接使用当前选择的切屏方式，无需先保存。选好输出后保存，再检测控制条件；扫描与检测都不会断开显示输出。':
    'Scanning uses your currently selected method without saving first. Save your chosen output before checking conditions; neither action disconnects displays.',
  '显示器切换设置': 'Display Switch Settings',
  '仅控制本机连接的显示器，不连接另一台电脑，不同步键鼠。':
    'Controls only the monitor connected to this PC — no network connection or input sharing.',
  '输入源切换快捷键': 'Input Switch Hotkey',
  '启用显示器切换后，在本机按快捷键切换两个已配置输入。':
    'When enabled, press this hotkey locally to toggle between the two configured inputs.',
  '切换两个输入源': 'Toggle between two inputs',
  '（Windows 保留键）': ' (Reserved on Windows)',
  'Mac 上 Alt 对应 Option，F 功能键可能需要 Fn。若当前输入读不到，将按最近发送的指令交替；首次默认切到另一输入。显示器实体按键改变画面后，软件记录可能与实际画面不同，可先用明确目标的按钮校正。':
    'On Mac, Alt is Option and F-keys may require Fn. If the current input cannot be read, toggling alternates from the last sent command (starting with the other input). Use explicit target buttons to resync after using physical monitor buttons.',
  'F12 是 Windows 保留键，请选择 F10 或 F9。':
    'F12 is reserved by Windows. Please choose F10 or F9.',
  '有未保存的修改': 'Unsaved changes',
  '保存并启用显示器切换后生效': 'Takes effect after saving and enabling Display Switch',
  '保存切换设置': 'Save Switch Settings',
  '单机往返切换说明': 'Single-PC Round-Trip Notes',
  '两台电脑分别接入同一块显示器的不同接口。所有指令均从本机发送，部分显示器切走后不再接受本机 DDC 指令，可能只能单向切换；请先测试两个方向，必要时用显示器实体按键恢复。':
    'Both computers connect to different ports on the same monitor. All commands are sent from this PC; some monitors stop accepting DDC from an inactive port, allowing only one-way switching. Test both directions first.',
  '本模式不会启动 Deskflow，不需要另一端运行应用；也可与独立键鼠、USB 切换器或其他键鼠共享软件配合使用。':
    'This mode does not start Deskflow or require the app on the other computer. It pairs well with a USB switch or separate peripherals.',
  '另一输入设备': 'Other Input Device',
  '另一台电脑': 'Other Computer',
  '请先停用显示器切换再测试。': 'Disable Display Switch before testing.',
  '共享运行中，请先停止共享再测试。': 'Stop sharing before testing.',
  '请先保存输入源映射，再测试。': 'Save the input source mapping before testing.',
  '请先选择显示器，为两台电脑填写不同的有效数值。':
    'Select a monitor and enter two different valid input values.',
  '正在处理操作，请稍候。': 'Operation in progress, please wait.',
  '选择切屏方式、扫描并选择共用输出，最后一次保存；自动选源需两端配合。':
    'Choose a switching method, scan and select the shared output, then save. Auto-source requires setup on both computers.',
  '先确认显示器，再设置输入源，最后验证两个方向的实际画面。':
    'Select your monitor, map both input sources, and verify switching in both directions.',
  '扫描本机输出': 'Scan Local Outputs',
  '选择共享显示器': 'Select Shared Monitor',
  '能识别显示器不等于支持 DDC 切换；读取与写入能力需要分别判断。':
    'Detecting a monitor does not guarantee DDC switching; read and write support must be verified separately.',
  '未发现可控制的显示器': 'No controllable monitors found',
  '请确认外接屏已连接并开机，在显示器菜单开启 DDC/CI；转接坞、线缆和连接方式也会影响检测。':
    'Make sure your external monitor is connected and powered on with DDC/CI enabled in OSD. Docks and cables may affect detection.',
  '本机连接的共享显示器': 'Shared monitor connected to this PC',
  '请选择显示器': 'Select a monitor',
  '已保存的显示器（当前未扫描到）': 'Saved monitor (not currently detected)',
  ' · 设备 {index}': ' · Display {index}',
  '已发现显示器': 'Monitor Detected',
  '上次扫描读到输入值 {value}': 'Last scan read input {value}',
  '当前输入值未读到': 'Current input unread',
  '切换能力需实测': 'Switching requires testing',
  '该数值对应上次扫描时的当前输入，不是每个接口的编号。切到另一台电脑的画面后再读取，才能比较两端数值。':
    'This value reflects the active input at scan time, not every port. Switch to the other computer and scan again to compare.',
  '读不到不代表不支持写入。可以参考接口数值并进行下方测试，也可从显示器说明书或其他 DDC 工具获取数值。':
    'Failing to read does not mean writing is unsupported. Try the preset values below or check your monitor manual.',
  '显示器设备标识': 'Monitor Device ID',
  '此标识用于选择设备，不是输入源数值。':
    'Used to identify the monitor — not an input source value.',
  '本机已记住此显示器的双向确认配置。':
    'A verified round-trip profile is saved for this monitor.',
  '恢复已验证配置': 'Restore Verified Profile',
  '把输入源对应到电脑': 'Map Input Sources to Computers',
  '根据线缆所接接口选择参考值。不确定时使用自定义数值，以实际测试为准。':
    'Pick a reference value matching your cable port, or enter a custom value and verify with the test below.',
  '对端': 'Peer',
  'USB-C 常承载 DisplayPort 信号，但对应数值由显示器决定。HDMI / DP 预设仅供参考，不能据此认定已支持。':
    'USB-C often carries DisplayPort, though exact codes vary by monitor. Presets are reference values only.',
  '两台电脑需要不同的输入源数值，请检查接口映射。':
    'Both computers must have different input source values.',
  '两个输入源的对应关系': 'Input Source Mapping',
  '两端分别配置，以各自实测为准': 'Configure and test each computer independently',
  '本机：本机输入 {local} / 对端输入 {peer}。两端使用相同协议时通常反向填写；使用不同协议时，接口数值可能不同，请在各端单独检测与测试。':
    'Local: This PC {local} / Peer {peer}. When both sides use the same protocol, values are usually swapped; otherwise detect and test each side separately.',
  '本机输入 {local} / 另一输入 {peer}。所有指令由本机发送，另一端无需配对。':
    'This PC {local} / Other Input {peer}. All commands are sent locally; no pairing required.',
  '待设置': 'Not set',
  '停用切换后可修改': 'Disable switch to edit',
  '停止共享后可修改': 'Stop sharing to edit',
  '映射已保存，实际切换效果仍需测试': 'Mapping saved — test actual switching below',
  '请选择显示器并填写两个不同的输入值': 'Select a monitor and enter two different input values',
  '保存输入源映射': 'Save Input Mapping',
  '扫描并选择共用输出后，一次保存即可': 'Scan, select the shared output, and save',
  '两端需分别选择各自的共用显示输出': 'Each computer must select its own shared display output',
  '保存切屏设置': 'Save Display Settings',
  '如何判断显示器是否支持 DDC 输入源切换？':
    'How to check if your monitor supports DDC input switching?',
  '1. 查看显示器说明书或菜单，确认 DDC/CI 已开启。':
    '1. Check your monitor manual or OSD and confirm DDC/CI is enabled.',
  '2. 选择显示器；能读取输入值只说明读取成功，读不到也不能直接判断不支持。':
    '2. Select your monitor. Reading a value only confirms read support; failing to read does not rule out write support.',
  '3. 停用显示器切换，分别测试两台电脑的输入值，并亲眼确认画面。两个方向都能切换，才适合用于日常使用。':
    '3. Disable Display Switch, test both inputs, and visually confirm the screen. Both directions should work reliably for daily use.',
  '3. 停止共享，分别测试两台电脑的输入值，并亲眼确认画面。两个方向都能切换，才适合用于日常使用。':
    '3. Stop sharing, test both inputs, and visually confirm the screen. Both directions should work reliably for daily use.',
  '如果只能单向切换，请检查本机发送指令的能力、输入映射、DDC 支持和连接线。显示器可能只接受当前活动输入端发送的指令。':
    'If switching only works one way, check local DDC capability, input mapping, and cables. Some monitors only accept DDC from the active input.',
  '如果只能单向切换，请检查另一端的映射、DDC 支持和连接线。显示器可能只接受当前活动输入端发送的指令。':
    'If switching only works one way, check the other computer’s mapping, DDC support, and cables. Some monitors only accept DDC from the active input.',
  '测试并确认实际画面': 'Test & Confirm Display Switching',
  '先测试另一台输入，再测试切回本机，并分别确认画面。测试状态在当前页面有效；完成往返测试后，可记住本机配置供下次推荐。':
    'Test switching to the other input first, then back to this PC, confirming each time. Once both directions pass, you can save the verified profile.',
  '测试会改变显示器画面。请先停用显示器切换，确认两端开机、线缆已连接；若黑屏或无法切回，请用显示器实体按键恢复。':
    'Testing will change your monitor input. Disable Display Switch first and ensure both PCs are on; use monitor buttons to recover if needed.',
  '测试会改变显示器画面。请先停止共享，确认两端开机、线缆已连接；若黑屏或无法切回，请用显示器实体按键恢复。':
    'Testing will change your monitor input. Stop sharing first and ensure both PCs are on; use monitor buttons to recover if needed.',
  '输入源 {value}': 'Input {value}',
  '未设置': 'Not set',
  '测试此输入': 'Test Input',
  '显示器现在是否显示这台电脑？': 'Is the monitor showing this computer now?',
  '是，画面正确': 'Yes, screen switched',
  '没有切换': 'Did not switch',
  '已记住本机显示器配置；更换线缆或接口后请重新测试':
    'Verified profile saved; re-test if you change cables or ports',
  '两个方向均已由你确认，可保存为这台显示器的优先推荐':
    'Both directions confirmed — save as the recommended profile for this monitor',
  '已记住配置': 'Profile Saved',
  '记住已验证配置': 'Remember Verified Profile',
  '确认测试显示器输入': 'Confirm Display Input Test',
  '即将请求显示 {name}（输入源 {input}）。画面将立即变化。':
    'About to switch to {name} (Input {input}). Your screen will change immediately.',
  '确认发送指令': 'Send Command',
  '取消': 'Cancel',

  // File transfer & mini send panel
  '正在整理，已发现 {count} 项文件与目录': 'Preparing — found {count} files & folders',
  '松手即发送，关闭面板后传输仍会继续':
    'Release to send — transfer continues in background if you close this panel',
  '迷你文件发送面板': 'Quick File Send Panel',
  '关闭发送面板': 'Close send panel',
  '发送文件': 'Send Files',
  '尚未连接设备': 'No device connected',
  '发送至 {name}': 'Send to {name}',
  '正在准备文件…': 'Preparing files…',
  '松开即可发送': 'Drop to send',
  '将文件拖到这里': 'Drop files here',
  '可关闭面板，任务会在后台继续': 'You can close this panel; transfer continues in background',
  '或点击选择文件': 'or click to choose files',
  '支持文件、文件夹与多选': 'Supports files, folders, and multi-select',
  '选择文件夹': 'Choose Folder',
  '局域网加密传输': 'Encrypted LAN Transfer',
  '查看传输': 'View Transfers',
  '打开主界面': 'Open Main Window',
  '{count} 项已发送完成': '{count} item(s) sent',
  '已添加 {count} 项，等待对方接收': 'Added {count} item(s), waiting for peer to accept',
  '正在建立传输连接': 'Establishing transfer connection',
  '发送与校验中 · {progress}%': 'Sending & verifying · {progress}%',
  '发送已暂停': 'Send paused',
  '发送已取消': 'Send cancelled',
  '等待对方处理同名项目': 'Waiting for peer to resolve name conflict',
  '重试': 'Retry',
  '最近发送进度': 'Recent transfer progress',
  '正在处理，请稍候…': 'Processing, please wait…',
  '点击或将文件、目录拖到此处': 'Click or drop files and folders here',
  '点击选择文件，支持多选；文件夹可直接拖入，保留完整目录结构。':
    'Click to choose multiple files, or drag folders here to preserve their structure.',
  '文件与目录，直接送达。': 'Send files and folders directly over LAN.',
  '两端配对连接后选择内容，对端确认保存位置后开始接收。':
    'Once paired and connected, choose items to send; the receiver picks where to save them.',
  '发送文件或整个目录': 'Send Files or Folders',
  '支持大文件、压缩包、子目录和空目录。文件内容在两台电脑间加密直传。':
    'Supports large files, archives, subfolders, and empty folders over encrypted direct transfer.',
  '键鼠优先：检测到连接延迟升高，正在降低文件发送速率；延迟恢复后将逐步提速。':
    'Input priority: higher latency detected, throttling transfer speed until latency recovers.',
  '请在桌面应用中使用文件传输。': 'Use the desktop app for file transfers.',
  '请先在“设备与配对”中连接另一台电脑。': 'Connect to the other computer in Devices & Pairing first.',
  '对端尚不支持文件传输，请更新两端应用。':
    'Peer does not support file transfer yet. Update both apps.',
  '按原名直接保存到所选位置；同名时可选择替换、保留两者或停止。':
    'Saved with original names; choose Replace, Keep Both, or Stop on conflicts.',
  '还没有文件传输任务': 'No file transfers yet',
  '选择要发送的文件或目录，接收端将在这里看到邀请。':
    'Choose files or folders to send; incoming requests will appear here.',
  '暂停或断线会保留已接收部分。应用重启后，由发送端重新发送原任务，再在接收端继续接收。取消接收会清理未完成内容，已完成文件保留。第一版暂不支持符号链接、系统文件剪贴板和跨屏文件拖拽。':
    'Paused or interrupted transfers keep partial data. After a restart, re-send from the sender and resume on the receiver. Cancelling cleans up incomplete files while keeping completed ones. Symlinks and cross-screen drag are not supported yet.',
  '发送至': 'To',
  '来自': 'From',
  '{count} 项': '{count} item(s)',
  '文件传输进度': 'File transfer progress',
  '已处理 {completed} / {total}': 'Transferred {completed} / {total}',
  '保存位置：{destination}': 'Saved to: {destination}',
  '目标位置已有同名目录': 'A folder with the same name already exists',
  '目标位置已有同名文件': 'A file with the same name already exists',
  '替换将移除原目录及其全部内容，使用收到的项目替代，不会合并目录。':
    'Replacing removes the existing folder and all its contents without merging.',
  '替换将使用收到的项目覆盖原文件。': 'Replacing overwrites the existing file.',
  '保留两者会为收到的项目添加编号。': 'Keep Both adds a number suffix to the incoming item.',
  '停止操作将保留传输缓存，原有文件和目录不变。':
    'Stopping keeps partial transfer cache without modifying existing files.',
  '替换': 'Replace',
  '保留两者': 'Keep Both',
  '停止操作': 'Stop',
  '继续接收': 'Resume',
  '接收并保存': 'Accept & Save',
  '重新发送此任务': 'Resend Task',
  '暂停': 'Pause',
  '打开接收目录': 'Open Folder',
  '拒绝接收': 'Decline',
  '取消任务': 'Cancel',
  '移除记录': 'Remove',

  // Input source field
  '{name}的接口': '{name} Port',
  '选择接口参考值或自定义': 'Select port preset or custom value',
  '{name}（参考值 {value}）': '{name} (Ref {value})',
  '自定义数值': 'Custom value',
  '{name}的输入源数值': '{name} Input Source Value',
  '以显示器实测为准': 'Verify with display test',

  // Linux support
  'Ubuntu 兼容性（实验性）': 'Ubuntu Compatibility (Experimental)',
  '完整共享需要 X11；请在登录界面选择 Ubuntu on Xorg。':
    'Full sharing requires X11; select "Ubuntu on Xorg" at the login screen.',
  'X11 键鼠控制': 'X11 Input Control',
  'Wayland / XWayland 暂不支持键鼠共享，也不支持锁屏密码界面控制。':
    'Wayland / XWayland does not support input sharing or lock-screen control yet.',
  'X11 输入桥可用': 'X11 input bridge ready',
  '当前会话或输入桥不可用': 'Session or input bridge unavailable',
  '重新检测': 'Re-check',
  '显示器切换使用 ddcutil。请开启显示器 DDC/CI，加载 i2c-dev，并确认当前用户有 /dev/i2c-* 访问权限；通常需要加入 i2c 组后重新登录。无需以 root 运行应用。 Wayland 可使用“仅切换显示器”，全局快捷键可能不可用，请用界面或托盘按钮。':
    'Display switching uses ddcutil. Enable DDC/CI on your monitor, load i2c-dev, and grant /dev/i2c-* access (usually via the i2c group + re-login). No root required. Wayland supports Display Only mode via UI or tray buttons.',

  // Modifier & operation mode settings
  '跨系统修饰键映射': 'Cross-OS Modifier Mapping',
  '统一 Mac 与 Windows / Linux 的常用编辑快捷键，仅作用于发往接收端的键盘输入。':
    'Align common shortcuts between Mac and Windows/Linux for keyboard input sent to the client.',
  '此设置由键鼠提供端管理。': 'Managed by the host computer.',
  '下方显示提供端的设置。': 'Showing host settings below.',
  '连接后自动显示提供端的设置。': 'Host settings will appear once connected.',
  '修饰键映射模式': 'Modifier Mapping Mode',
  '保持原始按键（默认）': 'Keep original keys (Default)',
  '统一常用快捷键（Command ↔ Ctrl）': 'Unify common shortcuts (Command ↔ Ctrl)',
  'Mac 提供键鼠：Command → Ctrl，Control → Win / Super。Windows 提供键鼠：Ctrl → Command，Win → Control；Linux 提供键鼠：Ctrl → Command，Super → Control。 例如在 Mac 键盘上按 Command + C / V，可在 Windows / Linux 中复制 / 粘贴。':
    'Mac host: Command → Ctrl, Control → Win/Super. Windows/Linux host: Ctrl → Command, Win/Super → Control. For example, Command + C/V on Mac copies/pastes on Windows/Linux.',
  '跨系统时保留 Command ↔ Win / Super、Control ↔ Ctrl 的原始对应关系。':
    'Preserves native Command ↔ Win/Super and Control ↔ Ctrl mapping across operating systems.',
  '同系统共享及本机操作保持原样。开启后会交换所有相关组合键；应用切换等组合不同的快捷键仍按目标系统规则使用。 请先停止共享，修改并保存后重新开始共享。':
    'Same-OS sharing and local input are unaffected. Stop sharing, save changes, and restart sharing to apply.',
  '完整共享': 'Full Sharing',
  '局域网连接，同步键鼠、剪贴板与文件': 'LAN connection with keyboard, mouse, clipboard & files',
  '无需局域网或配对，仅发送输入源指令': 'No LAN or pairing — sends display input commands only',
  '运行模式': 'Operation Mode',
  '停用显示器切换后可更换模式。': 'Disable Display Switch to change mode.',
  '停止共享后可更换模式。': 'Stop sharing to change mode.',

  // Output recovery
  '正在停止共享并恢复输出…': 'Stopping sharing & restoring output…',
  '{stage}…': '{stage}…',
  '切换进度': 'Switch progress',
  '正在停止共享并恢复输出，请稍候；当前系统显示操作结束后会继续恢复。':
    'Stopping sharing and restoring outputs, please wait…',
  '本机显示输出尚未恢复': 'Local display output not restored yet',
  '将停止共享并重试恢复本机输出。': 'Will stop sharing and retry restoring local output.',
  '共享已停止，仍可重试恢复本机输出。': 'Sharing stopped; you can still retry restoring local output.',
  '无需连接另一台电脑；若画面仍未显示，请使用显示器实体按键检查输入。':
    'No peer connection needed. Use physical monitor buttons if the screen stays blank.',
  '恢复本机显示输出': 'Restore Local Display Output',
  '输出恢复尚未完成': 'Output restoration incomplete',
  '部分输出未能恢复，请重试恢复输出，或使用显示器实体按键检查画面。':
    'Some outputs could not be restored. Retry below or use your monitor buttons.',
  '最近切换至 {name}': 'Last switched to {name}',
  '重试切换': 'Retry Switch',
  '恢复输出': 'Restore Output',
  '说明': 'Details',
  '输出与键鼠切换流程已完成，无需手动确认。软件无法直接读取实际输入源；若画面未显示，可重试或恢复输出。':
    'Output and input switch completed with no manual confirmation needed. Retry or restore output if the screen does not appear.',

  // Pairing panel
  '选择键鼠提供端，在同一局域网中连接两台电脑。':
    'Choose which computer shares its keyboard & mouse and connect both over LAN.',
  '本机身份': 'This Computer',
  '名称只用于识别设备，Mac 和 Windows 都可以提供键鼠。':
    'Used only to identify this computer. Either Mac or Windows can act as Host.',
  '设备名称': 'Device Name',
  '例如：工作电脑': 'e.g. Work Laptop',
  '键盘鼠标连接在哪里？': 'Where are your keyboard & mouse connected?',
  '连接在这台电脑': 'Connected to this computer',
  '本机提供键鼠，另一台接收控制': 'This PC shares keyboard & mouse (Host)',
  '连接在另一台电脑': 'Connected to the other computer',
  '本机接收另一台电脑的键鼠控制': 'This PC receives keyboard & mouse (Client)',
  '修改配置前，请先停止共享。': 'Stop sharing before changing configuration.',
  '配置已保存': 'Configuration saved',
  '保存设备设置': 'Save Device Settings',
  '从 0.1 版本迁移配置': 'Migrate Config from v0.1',
  '0.2 的身份和配置独立于 0.1。可导入旧版设备设置，之后需要重新配对。':
    'v0.2+ uses a separate identity and config. You can import legacy settings, then pair again.',
  '导入旧版配置': 'Import Legacy Config',
  '等待另一台电脑加入': 'Waiting for Peer to Join',
  '加入键鼠提供端': 'Join Host Computer',
  '在另一台电脑安装 Deskflow DDC，选择接收键鼠，再填写以下信息。':
    'Install Deskflow DDC on the other computer, choose Client, and enter the details below.',
  '已保存配对，可直接开始共享；需要连接其他电脑时，请填写新地址和配对码。':
    'Pairing saved — start sharing directly, or enter a new address and pairing code to switch hosts.',
  '查找并选择键鼠提供端，或手动填写主机名和备用 IP，再输入配对码。':
    'Find and select your host computer, or enter its hostname/IP and pairing code manually.',
  '已连接': 'Connected',
  '本机主机名': 'Local Hostname',
  '暂未获取': 'Unavailable',
  '备用 IP': 'Fallback IPs',
  '控制端口 {controlPort} · 键鼠端口 {deskflowPort}':
    'Control Port {controlPort} · Input Port {deskflowPort}',
  '配对码': 'Pairing Code',
  '请在桌面 App 中生成': 'Generate in desktop app',
  '隐藏': 'Hide',
  '显示': 'Show',
  '复制': 'Copy',
  '重新生成': 'Regenerate',
  '配对码用于认证这两台设备。请只在你自己的另一台电脑上输入。':
    'Authenticates your two devices. Enter this code only on your own other computer.',
  '提供端主机名（也可填写 IP）': 'Host Hostname (or IP)',
  '例如：工作电脑.local': 'e.g. work-mac.local',
  '配对码（可选）': 'Pairing Code (Optional)',
  '已保存配对，留空复用': 'Pairing saved — leave blank to reuse',
  '粘贴 SB1- 开头的完整配对码': 'Paste full pairing code starting with SB1-',
  '备用 IP（可选，用逗号分隔，最多 8 个）': 'Fallback IPs (Optional, comma-separated, up to 8)',
  '例如：192.168.1.10': 'e.g. 192.168.1.10',
  '每次重连会重新解析主机名；解析失败时尝试发现的地址、备用 IP 和上次已认证地址。':
    'Re-resolves hostname on each reconnect; falls back to discovered, fallback, and last verified IPs.',
  '地址或设备设置已修改；点击下方“保存并连接”会先保存，再建立连接。':
    'Settings changed — clicking "Save & Connect" saves changes first, then connects.',
  '控制连接已认证': 'Control link authenticated',
  '当前离线': 'Offline',
  '首次配对需要填写提供端地址和完整配对码。已保存的配对可以留空复用。':
    'First-time pairing requires host address and full pairing code. Saved pairings can leave it blank.',
  '引擎连接失败，请查看活动记录；处理后停止共享再重试。':
    'Engine connection failed — check Activity Log, then stop sharing and retry.',
  '键鼠引擎已连接': 'Input engine connected',
  '正在连接键鼠引擎…': 'Connecting input engine…',
  '等待对端连接，请保持两端 App 运行。': 'Waiting for peer — keep the app running on both computers.',
  '开始前，请让显示器显示键鼠提供端的画面。':
    'Before starting, make sure the monitor is showing the host computer.',
  '保存并连接': 'Save & Connect',
  '开始等待连接': 'Start Waiting',
  '开始共享': 'Start Sharing',
  '配对并开始共享': 'Pair & Start Sharing',
  '键鼠提供端': 'Host',

  // Pointer & screen layout
  '屏幕布局与鼠标跨屏': 'Screen Layout & Edge Switching',
  '按电脑的相对位置设置跨屏方向，支持相同或不同操作系统。':
    'Arrange how computers sit relative to each other for smooth mouse edge crossing.',
  '布局和跨屏画面行为由键鼠提供端管理。': 'Layout and edge behavior are managed by the host.',
  '下方显示本次连接的布局。': 'Showing active session layout below.',
  '连接后自动显示提供端的布局。': 'Host layout will appear once connected.',
  '本机独立屏幕可在停止共享后设置。': 'Local independent screen can be changed after stopping sharing.',
  '键鼠提供端相对接收端的位置': 'Host position relative to Client',
  '关闭鼠标边缘跨屏，仅使用按钮和快捷键': 'Disable mouse edge crossing (hotkey & buttons only)',
  '左侧': 'Left',
  '右侧': 'Right',
  '上方': 'Top',
  '下方': 'Bottom',
  '鼠标跨屏时，共用显示器如何切换': 'Shared display behavior on mouse edge crossing',
  '画面仅手动切换，边缘只转移键鼠（推荐）':
    'Manual display switch only — edge moves keyboard & mouse (Recommended)',
  '允许边缘跟随键鼠切换画面': 'Follow mouse edge and switch display automatically',
  '目标有独立屏幕时仅转移键鼠，否则允许边缘切换画面':
    'Move input only if target has an independent screen; otherwise switch display',
  '本机独立屏幕（共用显示器显示另一台电脑时仍可见）':
    'Local independent screen (stays visible when shared monitor shows the other PC)',
  '屏幕边缘拖放传文件': 'Screen-edge drag & drop file transfer',
  '已连接且启用跨屏布局时，拖动文件至跨屏边缘自动弹出传输浮窗。':
    'Pop up the file drop panel when dragging files to the shared screen edge.',
  '没有独立屏幕，仅使用共用显示器': 'No independent screen — shared monitor only',
  '原配置的内置屏幕': 'Previously configured built-in display',
  '所选屏幕已断开，请重新选择': 'Selected display disconnected — choose another',
  '每台电脑分别选择自己的独立屏幕。只有共用显示器时请选择“没有独立屏幕”；请勿将共用显示器选作独立屏幕。':
    'Configure each computer’s own independent screen (e.g. laptop lid). Do not select the shared monitor here.',
  '边缘不会切换显示器输入源。目标有独立屏幕或正在显示共用屏幕时，才允许转移键鼠；否则请使用按钮或快捷键切换画面。':
    'Screen edges will not switch display inputs. Crossing is allowed when the target has an independent screen or owns the shared display.',
  '当前允许边缘触发画面切换，碰到指定边缘可能切换显示器输入源。':
    'Edge-triggered display switching is enabled — hitting the edge may switch monitor inputs.',
  '保存并重新开始共享后生效。按钮和切换快捷键始终用于切换共用屏幕画面。':
    'Takes effect after saving and restarting sharing. Hotkeys and buttons always switch the shared monitor.',
  '恢复帮助': 'Recovery Help',
  '画面切换异常？': 'Display switching stuck?',
  '键鼠或画面切换异常？': 'Input or display stuck?',
  '可尝试': 'Try',
  '将键鼠恢复到提供端。Mac 上 Alt 对应 Option。':
    'to return keyboard & mouse to the host. On Mac, Alt is Option.',
  '画面黑屏或无法切回时，可使用显示器实体按键选择输入源。':
    'If the screen stays blank, use your monitor’s physical input buttons.',
  '部分显示器仅接受当前活动输入端的 DDC 指令。':
    'Some monitors only accept DDC commands from the currently active input.',
  '键鼠仍无法恢复时，先停止共享。': 'If input still does not recover, stop sharing first.',
  '切换显示器输入': 'Switch display input',
  '{stage}遇到问题': '{stage} encountered an issue',
  '查看错误详情': 'View error details',
  '重试此操作': 'Retry',
  '关闭错误提示': 'Dismiss error',
  '左': 'Left',
  '右': 'Right',
  '上': 'Top',
  '下': 'Bottom',
  '电脑屏幕布局': 'Screen layout',
  '将键鼠提供端放到接收端{side}': 'Place Host on the {side} of Client',
  '键鼠接收端': 'Client',
  '拖动键鼠提供端，或用方向键调整布局': 'Drag Host or use arrow keys to adjust layout',
  '键鼠提供端 · 拖动调整': 'Host · Drag to position',
  '此处显示键鼠提供端设置的电脑布局。': 'Showing the screen layout configured by the host.',
  '拖动键鼠提供端到接收端的左、右、上、下方，也可点击位置或使用方向键。':
    'Drag Host to the left, right, top, or bottom of Client, or click a slot / use arrow keys.',
  '当前未启用跨屏，连接后显示提供端设置。':
    'Edge crossing disabled; host settings appear once connected.',
  '跨屏尚未启用，选择位置即可启用。': 'Edge crossing disabled — pick a side to enable.',
  '从接收端的{edge}边缘进入提供端，反向滑动返回接收端。':
    'Move past the {edge} edge of Client to enter Host, and back to return.',
  '显示器切换已启用，停用后可编辑设置。': 'Display Switch is active. Disable it to edit settings.',
  '共享运行中，设置暂不可修改。停止共享后即可编辑。':
    'Settings are locked while sharing is running. Stop sharing to edit.',
  '停用切换并解锁设置': 'Disable & Unlock Settings',
  '停止共享并解锁设置': 'Stop Sharing & Unlock Settings',

  // Sharing settings
  '共享方式由你决定，键鼠可以连接在任意一端。':
    'Configure hotkeys, clipboard, layout, and runtime environment.',
  '画面与键鼠一起切换，由键鼠提供端处理全局快捷键。':
    'Switches display and input together; global hotkeys are handled by the host.',
  '本机是接收端，运行时使用提供端的快捷键和剪贴板设置。':
    'This PC is the Client and uses the host’s hotkey and clipboard settings.',
  '在两台电脑之间切换': 'Switch between both computers',
  '停止共享后可修改；保存并开始共享后生效。Mac 上 Alt 对应 Option，F 功能键可能需要 Fn。快捷键被系统或其他应用占用时可能无法响应。':
    'Stop sharing to edit; takes effect on next start. On Mac, Alt is Option and F-keys may need Fn.',
  '恢复到键鼠提供端': 'Return to Host',
  '保留快捷键，出现异常时尝试退回提供端。': 'Reserved recovery hotkey to return input to the host.',
  'F12 是 Windows 保留键。请选择 Ctrl + Alt + F10 或 F9，保存后重新开始共享。':
    'F12 is reserved on Windows. Choose Ctrl + Alt + F10 or F9, save, and restart sharing.',
  '锁定 Windows 接收端': 'Lock Windows Client',
  '键鼠切到 Windows 后使用；也可从工作台或托盘菜单锁屏。Mac 上 Alt 对应 Option。':
    'Use while controlling Windows, or lock from Dashboard / tray menu. On Mac, Alt is Option.',
  '剪贴板共享': 'Clipboard Sharing',
  '由 Deskflow 在设备之间同步支持的文字、图片等格式。':
    'Syncs text, images, and supported formats between devices via Deskflow.',
  '启用跨设备复制与粘贴': 'Enable cross-device copy & paste',
  '与键鼠连接一起启用，App 不记录剪贴板内容。':
    'Active while sharing; the app never logs clipboard content.',
  '启用剪贴板共享': 'Enable clipboard sharing',
  '单次剪贴板传输上限': 'Max clipboard transfer size',
  '局域网连接': 'LAN Connection',
  '同一局域网直连，两端控制端口需要一致。':
    'Direct LAN connection; both computers must use the same control port.',
  '控制连接端口': 'Control Port',
  '键鼠共享端口': 'Input Sharing Port',
  '请先停止共享再修改设置。': 'Stop sharing before editing settings.',
  '使用加密控制连接与 Deskflow TLS': 'Encrypted control channel & Deskflow TLS',
  '保存共享设置': 'Save Sharing Settings',
  '本机运行环境': 'Local Runtime Environment',
  '已内置 Deskflow 1.27.0，无需另行安装。开始共享前请退出其他 Deskflow 实例及旧版共享。':
    'Bundled with Deskflow 1.27.0 — no separate install needed. Quit other Deskflow instances before starting.',
  '键鼠与剪贴板引擎': 'Input & Clipboard Engine',
  '使用内置 Deskflow 1.27.0（离线可用）': 'Using bundled Deskflow 1.27.0 (offline ready)',
  '外部引擎': 'External engine',
  '内置就绪': 'Bundled Ready',
  '引擎未准备': 'Engine Not Ready',
  '选择程序': 'Choose Binary',
  '恢复使用内置引擎': 'Use Bundled Engine',
  '显示器控制组件': 'Display Control Component',
  'macOS 原生 DDC/CI': 'macOS Native DDC/CI',
  '组件可用': 'Available',
  '组件未就绪': 'Unavailable',
  '组件可用不代表显示器支持 DDC 输入切换，请在“显示器与输入”中分别测试两个方向。':
    'Component availability does not guarantee monitor DDC support — test both directions in Display & Input.',
  '辅助功能权限': 'Accessibility Permission',
  '检测本应用的切换权限，返回应用时自动刷新；Deskflow 的键鼠共享权限需单独开启。':
    'Checks hotkey permission for this app (auto-refreshes on return). Deskflow input sharing needs its own permission.',
  '已授权': 'Granted',
  '未检测到授权': 'Not Granted',
  '检测中…': 'Checking…',
  '打开系统设置': 'Open System Settings',

  // Startup & Windows service settings
  '启动与后台运行': 'Startup & Background',
  '两个选项独立生效，共享期间也可以修改。':
    'Both options work independently and can be changed while sharing.',
  '开机自启动': 'Launch at Login',
  '登录系统后在后台启动到托盘，不自动打开主界面。':
    'Start minimized to the system tray when you log in.',
  '启动后自动启用显示器控制': 'Auto-enable Display Switch on launch',
  '启动后自动共享': 'Auto-start sharing on launch',
  '应用启动时按已保存配置启用仅切屏模式，不建立网络连接。':
    'Automatically activates Display Only mode on launch without networking.',
  '完成配对后，应用启动时按已保存配置等待或连接另一台电脑。':
    'Automatically waits for or connects to your paired computer on launch.',
  '手动停止后，本次运行保持停止；权限或配置有问题时会提示处理。':
    'Stays stopped if you manually stop it during this session.',
  '系统登录启动项与保存的设置不一致，可重新保存同步；移动应用后也请重新设置。':
    'System login item differs from saved setting — save again to sync (also after moving the app).',
  '登录启动项尚未检测': 'Login item not checked',
  '系统登录启动项已启用': 'System login item enabled',
  '系统登录启动项未启用': 'System login item disabled',

  // Update panel
  '正在检查最新正式版…': 'Checking for latest release…',
  '暂时无法检查更新': 'Unable to check for updates',
  '发现新版本 v{version}': 'New version available: v{version}',
  '当前已是最新正式版': 'You are up to date',
  '当前版本高于最新正式版': 'Running a newer build than latest release',
  '检查版本更新': 'Check for Updates',
  '升级后可体验最新改进，两端请使用相同版本。':
    'Update to get the latest fixes. Keep both computers on the same version.',
  'GitHub 最新正式版：v{version}': 'Latest GitHub release: v{version}',
  '点击检查，从 GitHub 获取最新正式版信息。':
    'Click to check GitHub for the latest stable release.',
  '正在检查…': 'Checking…',
  '重新检查': 'Check Again',
  '检查更新': 'Check for Updates',
  '发布于 {date}': 'Released {date}',
  '当前版本 v{version}': 'Current version v{version}',
  '前往下载': 'Download Update',
  '查看版本页面': 'View Releases',
  '更新说明': 'Release Notes',
  '请在桌面 App 中安装更新。': 'Open the desktop app to install updates.',
  '安装更新失败：{error}': 'Failed to install update: {error}',
  '安装更新失败，请前往版本页面手动下载。':
    'Failed to install update. Please download manually from the releases page.',
  '正在安装更新并重启…': 'Installing update & restarting…',
  '正在下载 v{version}…': 'Downloading v{version}…',
  '安装完成后应用将自动重启，请稍候。': 'The app will restart automatically once installation finishes.',
  '下载并校验签名后将自动停止共享并安装更新。':
    'After downloading and verifying the signature, sharing will stop automatically to install.',
  '支持应用内直接下载并安装，升级后两端请保持相同版本。':
    'Supports one-click in-app update. Keep both computers on the same version.',
  '正在更新…': 'Updating…',
  '立即更新': 'Install Update',
  '更新下载进度': 'Update download progress',
  '校验完成，正在安装…': 'Verified, installing…',
  '已下载 {downloaded} / {total}': 'Downloaded {downloaded} / {total}',
  '已下载 {downloaded}': 'Downloaded {downloaded}',

  // Windows service
  '锁屏与登录界面控制': 'Lock Screen & UAC Control',
  'Windows 接收键鼠时，可通过后台服务继续操作密码输入界面。':
    'Allows controlling the Windows lock screen and UAC prompts when acting as Client.',
  '允许控制安全桌面': 'Allow Secure Desktop control',
  '仅在本机作为接收端时生效；停止共享或退出后停止引擎。':
    'Active only when this PC is Client; stops when sharing stops or app quits.',
  'Windows 后台服务': 'Windows Background Service',
  '安装、更新和移除需要管理员授权。服务不保存密码，也不会自动恢复旧共享。':
    'Requires administrator privileges to install, update, or remove. Stores no passwords.',
  '服务就绪': 'Service Ready',
  '需要更新': 'Update Required',
  '未安装': 'Not Installed',
  '更新服务': 'Update Service',
  '安装服务': 'Install Service',
  '移除服务': 'Remove Service',
  '保存共享设置后重新开始共享。便携版删除前，请先停止共享并移除服务。':
    'Save and restart sharing to apply. Stop sharing and remove the service before deleting a portable copy.',

  // Dashboard workspace overview & display source picker
  '正在读取共用显示器当前输入源…': 'Reading current monitor input source…',
  '共用显示器现在显示哪台电脑？': 'Which computer is the shared monitor showing now?',
  '按实际画面选择；仅更新来源记录，不切屏、不转移键鼠。':
    'Select what is actually on screen; updates status only without switching.',
  '当前显示本机：{name}': 'Showing this PC: {name}',
  '本机：{name}': 'This PC: {name}',
  '当前显示另一台：{name}': 'Showing other PC: {name}',
  '另一台：{name}': 'Other PC: {name}',
  '画面与记录不一致时，可重新确认。': 'Re-confirm if the screen differs from the recorded source.',
  '确认当前画面': 'Confirm Screen',
  '正在发送输入源指令…': 'Sending display command…',
  '仅切换画面 · 键鼠不转移': 'Display only · input stays local',
  '键鼠：{name}': 'Input: {name}',
  '切到本机输入': 'Switch to This PC',
  '切到 {name}': 'Switch to {name}',
  '切到另一输入': 'Switch to Other Input',
  '已配置的显示器': 'Configured Display',
  '等待选择显示器': 'Select a Display',
  '等待启用显示器切换': 'Display Switch Inactive',
  '共享运行中': 'Sharing Active',
  '键鼠引擎连接中': 'Connecting Engine',
  '等待建立连接': 'Waiting for Peer',
  '尚未开始共享': 'Not Started',
  '共享工作空间': 'Shared Workspace',
  '局域网控制链路延迟': 'LAN control latency',
  '点击切换到 {name}': 'Click to switch to {name}',
  '仅控制输入源': 'Display Input Only',
  '键鼠': 'Input',
  '画面': 'Display',
  '自动选源': 'Auto-Source',
  '待配置': 'Setup Needed',
  '同一块显示器 · 画面以实际显示为准': 'Shared monitor · actual display takes precedence',
  '无需运行对端应用': 'No peer app required',
  '锁定 {name}': 'Lock {name}',
  '所有指令从本机发送，若切走后无法切回，请使用显示器实体按键恢复。':
    'All commands are sent locally. Use physical monitor buttons if you cannot switch back.',
  '控制连接与键鼠引擎就绪后可切换，请先完成配对并开始共享。':
    'Pair and start sharing so both control and input engines are ready.',
  '边缘只转移键鼠，画面由快捷键或按钮切换':
    'Edges move keyboard & mouse only; switch display via hotkey or button',
  '按独立屏幕配置转移键鼠': 'Edges move input according to independent screen setup',
  '已启用鼠标跨屏时跟随切换画面': 'Auto-switch display on mouse edge crossing enabled',

  // DDC protocol settings
  '输入控制方式': 'Input Control Protocol',
  '先只读检测，再测试画面。检测不会切屏，也不会改变已保存的控制方式。':
    'Run a read-only probe first, then test switching. Probing does not change your screen or saved config.',
  '开始检测': 'Detect Protocol',
  '自动配置（推荐）': 'Auto (Recommended)',
  '兼容输入控制（部分 LG / input-alt）': 'Compatible Input Control (some LG / input-alt)',
  '当前采用：{protocol}；未检测或未采用推荐时沿用已保存设置，新安装使用标准协议。':
    'Active: {protocol}. Keeps saved settings until updated; defaults to Standard on new installs.',
  '当前采用：{protocol}。': 'Active: {protocol}.',
  '找到本机此前双向确认的配置': 'Found a previously verified round-trip profile for this monitor',
  '检测到可读取的候选方式，写入仍需实测': 'Found readable protocol candidate; write still needs testing',
  '暂时无法自动判断；读不到不代表不支持写入':
    'Could not auto-detect; unreadable input does not rule out write support',
  '{protocol}：未读到输入值': '{protocol}: input unread',
  '{protocol}：当前输入值 {value}': '{protocol}: current input {value}',
  '推荐：{protocol}': 'Recommended: {protocol}',
  '使用推荐配置': 'Apply Recommended',
  '可手动选择控制方式与接口参考值，再测试两个方向。部分 LG 型号可尝试兼容输入控制。':
    'Choose a protocol and port preset manually, then test both directions. Some LG monitors need Compatible mode.',
  '可手动选择控制方式与接口参考值，再测试两个方向。':
    'Choose a protocol and port preset manually, then test both directions.',
  '此端目前支持标准输入控制。另一端的协议和数值需独立配置，Mac 的兼容数值不能直接照搬。':
    'This platform currently supports Standard Input Control. Configure each side independently.',
  '协议说明': 'Protocol Notes',
  '标准方式使用 VCP 0x60；兼容方式使用 input-alt（VCP 0xF4、扩展寻址）。均需实际测试，品牌、读取成功或指令返回成功都不能单独证明可切屏。':
    'Standard uses VCP 0x60; Compatible uses input-alt (VCP 0xF4 with extended addressing). Always verify by visual testing.',
  '该显示器固件未声明标准输入切换（VCP 0x60）':
    'Monitor firmware does not declare standard input switching (VCP 0x60)',
  '检测到厂商扩展控制（VCP 0xF4），但未声明标准 0x60。若测试无法切换，建议改用上方的「Signal Switch 信号切屏」。':
    'Vendor extended VCP 0xF4 detected, but standard 0x60 is absent. If testing fails, try "Signal Switch" above.',
  '该显示器固件可能不支持标准 DDC 切源；若测试无法切换，建议改用上方的「Signal Switch 信号切屏」。':
    'This monitor firmware may not support standard DDC switching. If testing fails, try "Signal Switch" above.',
  '显示器固件声明支持的输入源（点击快速填入）：':
    'Inputs declared by monitor firmware (click to fill):',
  '设为本机': 'Set Local',
  '设为对端': 'Set Peer',
  '显示器固件已声明支持标准输入切换（VCP 0x60），但未列出具体输入编号。':
    'Monitor firmware declares VCP 0x60 input switching, but did not list specific input codes.',
  '查看显示器切源兼容性清单与品牌避坑指南':
    'View Monitor Compatibility List & Brand Guide',
  '已过期': 'Expired',
  '{time} 后过期': 'Expires in {time}',
  '6 位短配对码（推荐）': '6-Digit Pairing Code (Recommended)',
  '复制短码': 'Copy Code',
  '刷新短码': 'Refresh Code',
  '3 分钟有效，连续输错 5 次自动作废；认证后会自动下发 256 位长期加密密钥。':
    'Valid for 3 minutes; resets after 5 wrong attempts. Provisions a 256-bit long-term key automatically.',
  '完整 256 位配对密钥（兼容旧版 SB1-）': 'Full 256-bit Pairing Key (Legacy SB1-)',
  '输入 6 位数字短码，或粘贴 SB1- 完整密钥': 'Enter 6-digit code or paste full SB1- key',
  '6 位配对码已复制': '6-digit pairing code copied',
  '已生成新的 6 位配对码': 'New 6-digit pairing code generated',
  '最小化': 'Minimize',
  '最大化': 'Maximize',
  '还原窗口': 'Restore Window',
  '关闭窗口': 'Close Window',
  '由对端代理 DDC 切屏仅支持完整共享模式':
    'Peer DDC Proxy switching is only available in Full Sharing mode',
  '支持 DDC 时优先使用 DDC。两端可独立选择 DDC、自动选源或由对端代理 DDC 切屏。':
    'Prefer DDC when supported. Each computer can choose DDC, Signal Switch, or Peer DDC Proxy.',
  '由对端代理 DDC 切屏': 'Peer DDC Proxy (Delegate to Peer)',
  '已就绪，连接后由支持 DDC 的对端执行切屏':
    'Ready — the DDC-capable peer will handle switching once connected',
  '适用于本机不支持 DDC（如 HDMI、扩展坞或驱动受限）的场景。本机免配显示器，两端联网后统一委托另一台支持 DDC 的电脑执行双向切屏。':
    'Ideal when this computer cannot send DDC (e.g. HDMI, dock, or driver limits). Skip local monitor setup and delegate bidirectional DDC switching to the peer over LAN.',
  '注意：需显示器支持从非活动输入口接收 DDC 指令；若切不回来，可尝试关闭显示器 OSD 的 DP Deep Sleep，或改用「Signal Switch 信号切屏」。':
    'Note: requires a monitor that accepts DDC on an inactive input. If switching back fails, disable DP Deep Sleep in your monitor OSD or use "Signal Switch".',
  '本机免配显示器，连接后将由支持 DDC 的对端统一执行双向切屏。':
    'No local monitor setup needed — the DDC-capable peer will handle bidirectional switching once connected.',
  '保存后即可开始共享，连接后由对端执行切屏':
    'Save to start sharing; the DDC-capable peer will handle switching once connected',
  '已启用对端代理 DDC 切屏，请确保另一台电脑已配置 DDC/CI':
    'Peer DDC Proxy enabled — make sure the other computer is configured with DDC/CI',
  '由对端代理 DDC': 'Delegated via Peer DDC',
  '对端代理': 'Peer Proxy',
  '未读取到本机显示器输入源': 'Could not read local monitor input source',
  '可能受线缆、扩展坞或显示器固件限制。建议先改用「Signal Switch 信号切屏」确保两端能连上；连上后若对端支持 DDC，工作台会自动提示一键升级为对端代理 DDC。也可继续手动填写测试。':
    'Likely due to cable, dock, or monitor firmware limits. Switch to "Signal Switch" first so both PCs connect reliably — if the peer supports DDC, the Dashboard will offer a one-click upgrade to Peer DDC Proxy. You can also enter values manually to test.',
  '可能受线缆、扩展坞或显示器固件限制。若另一台电脑支持 DDC/CI，可改用「由对端代理 DDC 切屏」，或继续手动填写测试。':
    'Likely due to cable, dock, or monitor firmware limits. If the other computer supports DDC/CI, switch to "Peer DDC Proxy", or enter values manually to test.',
  '一键改用 Signal Switch 信号切屏': 'Switch to Signal Switch',
  '改用对端代理 DDC 切屏': 'Use Peer DDC Proxy',
  '已切换为「由对端代理 DDC 切屏」并正在重新连接':
    'Switched to Peer DDC Proxy and reconnecting',
  '已改回「Signal Switch 信号切屏」并正在重新连接':
    'Reverted to Signal Switch and reconnecting',
  '可升级为「由对端代理 DDC 切屏」': 'Upgrade available: Peer DDC Proxy',
  '已保存的显示器未在当前设备中检测到': 'Saved display not found on this computer',
  '换线、换扩展坞或更换接口后显示器标识可能变化，请重新绑定显示器或改用对端代理 DDC。':
    'Display IDs can change after switching cables, docks, or ports. Re-bind your display or use Peer DDC Proxy.',
  '重新绑定显示器': 'Re-bind Display',
  '改用对端代理 DDC': 'Use Peer DDC Proxy',
  '检测到对端（{peerName}）已启用 DDC/CI 切屏。改为「由对端代理 DDC 切屏」可缩短切屏黑屏时间并避免窗口重排。':
    '{peerName} already has DDC/CI enabled. Switching to "Peer DDC Proxy" reduces black-screen delay and avoids window rearrangement.',
  '正在切换并重连…': 'Switching & reconnecting…',
  '一键切换并重连': 'Switch & Reconnect',
  '暂不切换': 'Not Now',
  '代理 DDC 切屏未生效？可一键改回 Signal Switch':
    'Peer DDC switch did not take effect? Revert to Signal Switch',
  '检测到代理 DDC 从非活动口切屏失败或显示器回弹到原画面，当前显示器可能不支持非活动口 DDC。你可以直接改回「Signal Switch 信号切屏」。':
    'Detected an inactive-port failure or monitor bounce-back during Peer DDC switching. Your monitor may ignore DDC on inactive inputs — you can revert to "Signal Switch".',
  '改回 Signal Switch 信号切屏': 'Revert to Signal Switch',
  '放弃修改': 'Discard',
  '锁定 Windows': 'Lock Windows',
  '切到本机': 'This PC',
  '切到对端': 'Peer PC',
  '单机 DDC 切屏 · 不启动键鼠共享': 'Standalone DDC switching · no input sharing',
  '确认画面': 'Confirm Screen',
  '显示器配置': 'Display Settings',
  '传输记录': 'Transfer History',
  '全部清除': 'Clear All',
  '查看说明': 'Show details',
  '快捷键说明': 'Shortcut details',
  '切屏方式说明': 'Display switching details',
  '映射规则说明': 'Modifier mapping details',
  '跨屏行为说明': 'Cross-screen behavior details',
  '独立屏幕说明': 'Independent display details',
  '日志说明': 'Diagnostic log details',
  '本机独立屏幕': 'Independent Display',
  '需先在显示器菜单开启自动选择输入源，扫描并选择本机外接输出后保存即可。':
    'Enable Auto Input Selection in your monitor OSD first, then scan, select your external output, and save.',
  '键鼠切到 Windows 后使用；也可从工作台或托盘菜单锁屏。':
    'Use after switching input to Windows; also available on the Dashboard or tray menu.',
  '按钮和切换快捷键始终用于切换共用屏幕画面。':
    'Buttons and the switch shortcut always switch the shared monitor.',
  '控制中心': 'Control Center',
  '设备与屏幕': 'Devices & Display',
  '偏好设置': 'Preferences',
  '显示器切屏': 'Display Switching',
  '设备配对': 'Pairing',
  '常规与快捷键': 'General & Shortcuts',
  '跨屏与键鼠': 'Cross-Screen & Input',
  '关于': 'About',
  '界面与外观': 'Interface & Appearance',
  '界面语言': 'Language',
  '外观主题': 'Appearance',
  '跟随系统': 'System',
  '浅色模式': 'Light',
  '深色模式': 'Dark',
  '有未保存的设置更改': 'You have unsaved settings changes',
  '快捷控制': 'Quick Controls',
  '跨设备音频转发': 'Cross-Device Audio Forwarding',
  '接收中 · 48 kHz': 'Receiving · 48 kHz',
  '发送中 · 48 kHz': 'Sending · 48 kHz',
  '正在通过本机默认音频设备播放对端声音': 'Playing peer system audio through your default output',
  '正在将本机系统声音低延迟转发至对端播放': 'Streaming local system audio to peer with low latency',
  '无需虚拟声卡，低延迟局域网加密转发系统声音':
    'Encrypted low-latency LAN system audio forwarding with no virtual audio driver',
  '取消静音': 'Unmute',
  '静音': 'Mute',
  '转发音量': 'Audio volume',
  '停止音频': 'Stop Audio',
  '接收对端声音': 'Receive Peer Audio',
  '发送本机声音': 'Send Local Audio',
  '连接对端后可用': 'Available once connected to peer',
  '对端系统暂不支持音频采集': 'Peer system does not support audio capture',
  '本机系统暂不支持音频采集（macOS 需 14.2+）':
    'Local system does not support audio capture (macOS 14.2+ required)',
  '常用配置直达': 'Frequently used settings',
  '跨端剪贴板': 'Shared Clipboard',
  '含文件复制粘贴': 'Includes file copy & paste',
  '已关闭': 'Off',
  '边缘鼠标跨屏': 'Edge Mouse Crossing',
  '仅快捷键切换': 'Shortcut only',
  '{side}边缘跨屏': 'Cross via {side} edge',
  '修饰键映射': 'Modifier Mapping',
  '保持原始按键': 'Original keys',
  '校正画面来源': 'Reconcile Screen',
  '局域网链路': 'LAN Link',
  '{peer} · TLS 1.3 直连': '{peer} · TLS 1.3 Direct',
  '等待与对端建立加密连接': 'Waiting for encrypted peer connection',
  '暂无运行记录': 'No activity yet',
  '仅切屏': 'Display Only',
  '已连接 · {ms} ms': 'Connected · {ms} ms',
  '对端代理 DDC': 'Peer DDC Proxy',
  '直发硬件指令切换输入源，最快且不打乱窗口布局。':
    'Sends direct hardware VCP commands — fastest switch with no window rearrangement.',
  '本机免配显示器，联网后委托支持 DDC 的对端执行切屏。':
    'No local monitor setup required — delegates switching to the DDC-capable peer.',
  '断开输出触发显示器自动选源，适合不支持 DDC 的接口。':
    'Triggers monitor Auto-Source by turning off output — works when DDC is blocked.',
  '待命': 'Standby',
  '等待配对设备': 'Waiting for paired device',
  'TLS 1.3 加密直连': 'TLS 1.3 Encrypted Direct',
  '未连接': 'Disconnected',
  '暂无可选项': 'No options available',
}
