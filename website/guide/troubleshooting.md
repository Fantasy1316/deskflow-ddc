# 常见问题排查

## 1. 扫描不到显示器，或 DDC 写入无反应

- **检查显示器 OSD**：确认显示器菜单中 **DDC/CI** 已开启。
- **更换直连线缆**：很多 USB-C 扩展坞、分线器或无源转接头会过滤 DDC 信号，优先使用直连 DP / HDMI 或 USB-C 转 DP 线。
- **关闭冲突软件**：Windows 上的 Monitorian / Twinkle Tray / 显示器官方控制软件，或 macOS 上的 BetterDisplay / MonitorControl 可能抢占 I²C 通道。
- **改用混合切屏**：如果某一台电脑的接口本身硬件屏蔽 DDC，可仅在该端切换为 **Signal Switch 信号切屏**。

## 2. 连上之后鼠标无法跨屏

- 进入键鼠提供端的 **共享设置 → 电脑屏幕布局**，确认相对位置没有处于「关闭」状态，保存后重新开始共享。
- 如果采用「手动切画面」模式且另一端没有独立副屏，当系统判定当前共用显示器显示的是本机画面时，边缘跨屏会被拦截以防鼠标掉进黑屏——请先按快捷键切画面，或在工作台点击「确认当前画面」。

## 3. macOS 提示未检测到辅助功能权限

- 在 **系统设置 → 隐私与安全性 → 辅助功能** 中，先将旧的 Deskflow DDC 条目选中点 `-` 移除，再重新点 `+` 添加当前安装路径的应用。
- 重新勾选后直接切回 Deskflow DDC 主窗口，应用会自动重新检测。

## 4. 跨设备音频接收或发送失败（无音频输出设备怎么办？）

### 情况 A：Windows 提示「未检测到已启用的音频输出设备」或 `0x80070490`

Windows 原生音频采集（WASAPI Loopback）依赖系统中至少存在一个处于**已就绪**状态的**播放（输出）设备**。如果你的 Windows 台式机没有插耳机/音箱，且显示器本身不带内置音箱（任务栏右下角喇叭无可用输出），Windows 音频引擎不会渲染声音，因此无法采集或播放。

可按以下任一方式快速解决（推荐方案 1 或 2）：

1. **优先检查主板自带数字输出（零安装）**：
   - 按 `Win + R` 输入 `mmsys.cpl` 回车，切到「**播放**」标签页，在空白处右键勾选「显示已禁用的设备」。
   - 若看到 **Realtek Digital Output（S/PDIF）** 或 **Steam Streaming Speakers**，右键**启用**并设为默认设备即可（无需插实体线）。
   - 如果装了 **Realtek Audio Console**，也可在设备高级设置中开启「禁用前面板插孔检测」，让板载扬声器保持常驻就绪。
2. **安装免费轻量虚拟声卡（最通用，1 分钟一劳永逸）**：
   - 下载免费的 **[VB-CABLE](https://vb-audio.com/Cable/)**（约 1 MB），解压后右键以管理员身份运行 `VBCABLE_Setup_x64.exe` → 点击 **Install Driver**。
   - 装完后系统会出现一个常驻就绪的 **CABLE Input**，在 `mmsys.cpl` 中将其设为默认播放设备，即可把无音箱 Windows 的所有系统声音实时转发到 Mac 播放。
3. **物理占位**：往主板 3.5mm 音频口插一个闲置耳机转接头或 USB 小声卡，让板载声卡进入「已插入」状态。

### 情况 B：macOS 无法发送本机声音

- **系统版本要求**：macOS 端**发送**系统音频基于 Core Audio Process Tap，需要 **macOS 14.2 及以上**（macOS 14.0 / 14.1 仍支持**接收**对端声音）。
- **权限授权**：首次发送时系统会弹出权限提示，请在 **系统设置 → 隐私与安全性 → 录屏与系统录音 → 仅系统音频录制** 中允许 Deskflow DDC。

### 情况 C：状态显示「接收中」但没有声音

- 确认对端确实正在播放声音，且音频卡片未处于静音或 0% 音量状态。
- 跨设备音频走独立的加密局域网 UDP 通道，请确认 Windows 防火墙或杀毒软件未拦截 Deskflow DDC 的局域网 UDP 通信。

## 5. 如何重置本地配置重新配对？

先完全退出两端的 Deskflow DDC（含托盘图标），再删除配置目录：

- **macOS**：
  ```bash
  rm -rf ~/Library/Application\ Support/app.deskflow-ddc.preview
  ```
- **Windows (PowerShell)**：
  ```powershell
  Remove-Item -Recurse -Force "$env:APPDATA\app.deskflow-ddc.preview" -ErrorAction SilentlyContinue
  ```

## 6. 反馈问题时请附带诊断日志

在 **活动记录** 页面点击 **导出诊断日志**（自动过滤配对密钥与证书私钥，不记录按键或剪贴板内容），将两端导出的 `.json` 日志一并提交到 [GitHub Issues](https://github.com/Fantasy1316/deskflow-ddc/issues)。
