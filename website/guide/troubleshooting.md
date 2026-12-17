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

## 4. 如何重置本地配置重新配对？

先完全退出两端的 Deskflow DDC（含托盘图标），再删除配置目录：

- **macOS**：
  ```bash
  rm -rf ~/Library/Application\ Support/app.deskflow-ddc.preview
  ```
- **Windows (PowerShell)**：
  ```powershell
  Remove-Item -Recurse -Force "$env:APPDATA\app.deskflow-ddc.preview" -ErrorAction SilentlyContinue
  ```

## 5. 反馈问题时请附带诊断日志

在 **活动记录** 页面点击 **导出诊断日志**（自动过滤配对密钥与证书私钥，不记录按键或剪贴板内容），将两端导出的 `.json` 日志一并提交到 [GitHub Issues](https://github.com/Fantasy1316/deskflow-ddc/issues)。
