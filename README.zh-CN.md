<div align="center">
  <img src="resources/icons/app.png" width="88" alt="Deskflow DDC" />
  <h1>Deskflow DDC</h1>
  <p><strong>一块显示器，两台电脑，一套键盘鼠标。</strong></p>
  <p>用内置 Deskflow 共享键鼠、剪贴板与文件，用 DDC/CI 一键切换显示器输入源。</p>
  <p>
    <a href="https://github.com/Fantasy1316/deskflow-ddc/releases/latest">
      <img src="https://img.shields.io/github/v/release/Fantasy1316/deskflow-ddc?style=flat-square&color=1a1b1f" alt="Latest Release" />
    </a>
    <a href="https://github.com/Fantasy1316/deskflow-ddc/releases">
      <img src="https://img.shields.io/github/downloads/Fantasy1316/deskflow-ddc/total?style=flat-square&color=16a34a" alt="Downloads" />
    </a>
    <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Ubuntu%20Beta-4e4d4a?style=flat-square" alt="Platforms" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/license-MIT-787774?style=flat-square" alt="MIT License" />
    </a>
  </p>
  <p>
    <a href="README.md">English</a> ·
    <strong>简体中文</strong> ·
    <a href="https://fantasy1316.github.io/deskflow-ddc/">官方文档</a> ·
    <a href="https://github.com/Fantasy1316/deskflow-ddc/releases">下载安装包</a> ·
    <a href="docs/COMPATIBILITY.md">显示器兼容性清单</a> ·
    <a href="CHANGELOG.md">更新记录</a> ·
    <a href="https://github.com/Fantasy1316/deskflow-ddc/issues">反馈问题</a>
  </p>
</div>

<p align="center">
  <img src="docs/images/dashboard.jpg" alt="Deskflow DDC 控制中心界面" width="860" />
</p>

Deskflow DDC 面向两台电脑共用一块显示器的日常工作场景，内置 **Deskflow 1.27.0**，开箱即用，无需另行安装键鼠共享引擎。实体键鼠可接在任意一端，按「提供端 / 接收端」配置，不绑定操作系统（支持 Mac + Windows、双 Mac、双 Windows 等组合）。

> 本项目为独立社区项目，与 [Deskflow](https://github.com/deskflow/deskflow) 官方无隶属关系。应用基于 Rust、Tauri 2 与 React 19 构建，完整支持中英文界面与浅色/深色主题。

---

## 核心特性

- **多策略显示器与键鼠协同切换**：快捷键、控制中心按钮或托盘菜单一键同步切换显示器输入源与键鼠焦点；支持 **DDC/CI**、**对端代理 DDC（Peer DDC Proxy）** 与 **Signal Switch 信号切屏** 两端自由组合，也支持「仅切换显示器」单机模式。
- **全平台 MCCS Capabilities 探测**：Apple Silicon Mac、Intel Mac、Windows 与 Ubuntu 均支持直接读取显示器固件上报的输入源列表，一键点选映射，告别盲猜数字。
- **6 位短配对码与端到端加密**：首次配对使用 6 位临时数字短码（3 分钟有效、连续输错 5 次自动作废重生成），验证后自动下发 256 位长期密钥；兼容旧版 `SB1-` 完整密钥。
- **跨端文件复制粘贴与高速直传**：macOS 与 Windows 之间直接 `Cmd/Ctrl+C` → 跨屏 → `Cmd/Ctrl+V` 拷贝文件与文件夹；大文件与目录直传采用 `ring` AES-256-GCM 硬件加速与后台流量优先级（DSCP CS1），传大文件不拖慢鼠标响应。
- **跨设备低延迟加密音频转发**：免第三方虚拟声卡，基于 macOS 14.2+ Core Audio Process Tap 与 Windows WASAPI Loopback，通过独立 AES-256-GCM 加密 UDP 通道转发 48 kHz 立体声系统声音，控制中心支持一键收发、静音与音量调节。
- **原生桌面体验与高可用**：全新控制中心 UI（沉浸式无边框标题栏 + 浅色/深色主题 + 中英文双语）、应用内签名自动更新、跨系统快捷键映射（Mac `Command` ↔ Windows `Ctrl`）、休眠唤醒自动重连与 Windows 锁屏安全桌面服务。

---

## 与同类软件对比

| 对比维度 | **Deskflow DDC** | Deskflow / Synergy / Input Leap | BetterDisplay / MonitorControl | Logitech Flow / Dell DDM | 硬件 KVM 切换器 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **核心定位** | 一屏双机：画面切源 + 键鼠共享一体化 | 多屏软件键鼠共享 | 单机亮度与 DDC 切源工具 | 品牌硬件生态联动 | 物理视频 + USB 切换 |
| **快捷键同步切画面与键鼠** | ✅ 一键同步切换画面与键鼠焦点 | ❌ 仅切键鼠（需手动按显示器按键） | ❌ 仅切画面（无键鼠共享） | ⚠️ 强绑定特定品牌外设/显示器 | ✅ 硬件物理切换 |
| **单端不支持 DDC（HDMI / 扩展坞）** | ✅ 支持对端代理 DDC 与信号切屏混合模式 | 不适用 | ❌ 依赖本机硬件支持 DDC | ❌ 依赖特定硬件支持 | ✅ 硬件绕过 DDC |
| **跨系统剪贴板与文件传输** | ✅ 文字/图片、剪贴板文件复制粘贴与 >4 GiB 局域网直传 | ⚠️ 仅文字/图片剪贴板（Synergy 传文件需付费） | ❌ 无 | ⚠️ 受限/仅限同品牌生态 | ❌ 无剪贴板与文件互通 |
| **桌面线缆成本** | ✅ 复用现有视频线，零额外线材 | ✅ 局域网直连 | ✅ 单机使用 | ✅ 局域网/USB | ❌ 需额外多组视频线与 USB 线 |
| **支持平台** | macOS（Apple Silicon & Intel）· Windows · Ubuntu（Beta） | macOS · Windows · Linux | 仅 macOS（或仅 Windows） | macOS · Windows | 系统无关 |
| **价格与协议** | 免费开源（MIT） | 免费（Deskflow / Input Leap）/ 付费（Synergy） | 免费增值 / 开源 | 免费（需购买对应品牌硬件） | ¥300–¥2000+ 硬件成本 |

---

## 最新特性亮点（v0.6.0）

- **跨设备低延迟加密音频转发（免虚拟声卡）**：macOS 14.2+ 原生 Core Audio Process Tap（自动排除本进程防啸叫）+ `AudioUnit` 播放，Windows 原生 WASAPI Loopback 采集与多级端点回退；独立 48 kHz 立体声 AES-256-GCM 加密 UDP 通道与键鼠完全隔离，控制中心支持一键收发、静音与 Radix UI 无闪烁音量滑块。
- **显示器硬件指纹绑定与防误切保护**：持久化保存显示器硬件级 `displayIdentity`，当 Windows 重装驱动或重启导致 `DISPLAY1`/`DISPLAY2` 互换时自动无感重绑定；若原共享屏断开而其他屏幕顶替旧编号，写入前直接拦截并告警，杜绝误切旁边主屏。
- **DDC 单次写入学习持久化与失效告警**：跨重启保留已验证的单次 DDC 写入学习结果，重启后首次切屏即可跳过多余的 250ms 二次补发；控制中心自动检测失效或硬件指纹不匹配的显示器配置并一键引导修复。
- **GitHub Actions 云端自动发布**：推送 `v*` tag 自动完成 macOS / Windows / Ubuntu 构建、归整签名、生成 `latest.json` / `SHA256SUMS` 并直接发布 GitHub Release。

更多历史变更见 [更新记录](CHANGELOG.md)。

---

## 支持范围

| 平台    | 系统要求                                             | 安装包与状态                                         |
| ------- | ---------------------------------------------------- | ---------------------------------------------------- |
| macOS   | Apple Silicon / Intel，macOS 14+                     | 分架构 `.zip` 压缩包（Intel 为实验性支持，待实机验证） |
| Windows | Windows 10 / 11 x64，Microsoft Edge WebView2 Runtime | NSIS `.exe` 安装程序                                 |
| Ubuntu  | Ubuntu 24.04，x86_64 / ARM64，X11                    | **Beta（实验性）**，`.deb` 安装包                    |

---

## 快速开始（3 步上手）

### 1. 安装应用
1. 从 [Releases](https://github.com/Fantasy1316/deskflow-ddc/releases) 下载对应平台与架构的安装包，**完整共享的两端建议使用相同版本**。
2. 升级前先停止共享并退出两端旧版应用及独立 Deskflow 进程（后续可在应用内「关于 → 检查更新」一键更新）。
   - **macOS**：解压后将 `Deskflow DDC.app` 拖入「应用程序」打开，按提示授予「辅助功能」与「输入监控」权限。
   - **Windows**：运行安装程序，允许防火墙放行局域网通信；如启用了安全桌面后台服务，升级后请在「偏好设置」中点击 **更新后台服务**。

> 升级完整保留原有配置、设备身份与配对凭据，无需重新配置。

### 2. 配置两端显示器输入源
1. 在显示器实体菜单（OSD）中开启 **DDC/CI**。
2. 两端分别打开 **显示器切屏 → 扫描显示器**，选中共用显示器，点击 **开始检测** 读取推荐协议与固件声明的输入源（macOS 除标准 `VCP 0x60` 外，还支持部分 LG 使用的 `input-alt / VCP 0xF4`）。
3. 点选或填写「本机输入源」与「另一台输入源」数值并保存，使用下方 **测试并确认实际画面** 实测双向切换（若单端硬件不支持 DDC，可改用 **由对端代理 DDC 切屏** 或 **Signal Switch 信号切屏**）。

| 电脑 | 本机输入源（示例） | 另一台输入源（示例） |
| ---- | ------------------ | -------------------- |
| A    | 3                  | 1                    |
| B    | 1                  | 3                    |

### 3. 配对并开始共享
1. 在 **设备配对** 中，实体键鼠所连电脑选 **提供端（连接在这台电脑）**，点击 **开始等待连接** 获取 **6 位数字短配对码**；另一台选 **接收端**，点击 **查找设备**（或手动填主机名 / 备用 IP）并输入 6 位短码（亦兼容旧版 `SB1-` 完整密钥）开始共享。
2. 控制中心显示「已连接」后，即可使用默认快捷键切换画面与键鼠：
   - **macOS**：`Ctrl + Option + F10`（视功能键设置可能需要 `Fn`）
   - **Windows**：`Ctrl + Alt + F10`
3. 也可直接点击控制中心按钮、托盘右键菜单，或在 **偏好设置** 中拖动屏幕布局配置鼠标跨屏方向。

> **仅切换显示器模式**：如无需共享键鼠，可在 **偏好设置 → 运行模式** 选择「仅切换显示器」，单机即可用快捷键通过本机 DDC 切源，无需网络或配对。

---

## 剪贴板文件同步与文件传输

### 跨端文件复制粘贴（macOS ↔ Windows）
- 共享连接就绪且开启剪贴板共享时，在 Finder 或 Windows 资源管理器按 **`Cmd/Ctrl+C`** 复制文件或文件夹，鼠标跨到另一台电脑后直接 **`Cmd/Ctrl+V`** 即可粘贴。
- 后台自动走独立加密流式通道传输，不阻塞键鼠操作；大文件同步期间顶部/菜单栏会显示实时进度，如需中断误复制的大文件，可在**系统托盘右键菜单 → 取消剪贴板文件同步**一键取消。
- 单次复制超过 **100 MB** 的文件或目录会提示改用下方的文件发送面板，避免自动占用大量磁盘与带宽。

### 大文件与目录手动发送
- 进入 **文件传输** 页面拖入或选择文件/目录（支持超过 4 GiB、单批最多 100,000 项、最多 4 个并发任务）。
- macOS 支持直接将文件拖到**菜单栏图标**打开迷你发送面板；Windows 可从托盘右键点击 **发送文件…** 快捷打开。
- 接收端确认后按原名直存，支持重名处理（替换 / 保留两者 / 停止）、SHA-256 校验、断点续传（重启后选择「重新发送此任务 / 继续接收」即可续传），并在网络延迟升高时自动降速保护键鼠流畅度。

> 当前不支持拖着文件直接跨屏幕边缘松手放下；不支持符号链接、目录联接等特殊文件系统对象。

---

## 进阶配置与兼容模式

<details>
<summary><strong>不支持 DDC 时的兼容模式（对端代理 DDC / Signal Switch 信号切屏）</strong></summary>

如果某一台电脑或线缆不支持 DDC/CI，可根据情况选用以下两种方案：
- **由对端代理 DDC 切屏（Peer DDC Proxy）**：只要另一台电脑支持 DDC，本机可免配显示器，直接委托对端统一执行双向切屏（需显示器支持从非活动输入口接收 DDC，可在 OSD 中关闭 DP Deep Sleep）。
- **Signal Switch 信号切屏**：通过短暂断开本机视频输出触发显示器的「自动选源」功能：
  1. 在显示器菜单中开启「自动选择输入源」。
  2. 进入 **显示器切屏 → 切屏方式** 选择 **Signal Switch 信号切屏** 并选中共用输出。
  3. 两端可独立选择切屏方式（例如 Windows 用 DDC/CI + Mac 用 Signal Switch 混合切屏）。

| 平台                          | Signal Switch 条件与限制                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| macOS（Apple Silicon / Intel）| 无需 BetterDisplay；必须保留内置屏或另一块活动屏幕，不支持镜像输出。                |
| Windows                       | 仅支持单块活动外接显示输出；多屏、镜像或内置屏场景不支持。                          |
| Ubuntu                        | 暂不支持 Signal Switch，请使用 DDC 或由对端代理 DDC 切屏。                          |

切屏异常时，主应用与独立守护进程均会自动尝试恢复输出；主界面和托盘也始终保留 **恢复本机显示输出** 入口。

</details>

<details>
<summary><strong>Windows 锁屏与安全桌面控制（后台服务）</strong></summary>

普通模式无需管理员权限，但无法在 Windows 锁屏密码 / PIN 界面输入。如需支持：
1. 在 Windows 接收端停止共享，进入 **偏好设置 → 锁屏与登录界面控制**；
2. 点击安装后台服务并允许管理员授权，开启 **允许控制安全桌面** 后保存并重新开始共享；
3. 锁屏快捷键：在键鼠位于 Windows 时按提供端的 **`Ctrl + Alt + Shift + L`**（Mac 为 `Option`），或从控制中心 / 托盘菜单点击锁定。

> 后台服务仅覆盖已登录用户锁屏后的控制，不保存密码，不支持开机首次登录或 `Ctrl + Alt + Delete`。应用每次升级后需重新点击「更新后台服务」。

</details>

<details>
<summary><strong>跨系统快捷键、休眠恢复与后台运行</strong></summary>

- **跨系统修饰键**：在 **偏好设置** 中启用「统一常用快捷键」后，Mac `Command` 自动对应 Windows `Ctrl`（仅作用于发往接收端的输入，本机操作不变）。
- **休眠与显示恢复**：接入原生系统休眠、唤醒与显示拓扑变化通知；唤醒后优先尝试已验证 IP 并自动重连，DDC 模式会重新读取当前输入源。
- **登录启动与自动共享**：两项独立配置，默认关闭。关闭窗口默认最小化到托盘（macOS 同时隐藏 Dock 图标），彻底退出请使用托盘菜单。

</details>

<details>
<summary><strong>Ubuntu 24.04 Beta 使用说明</strong></summary>

目标环境为 Ubuntu 24.04 `x86_64` / `ARM64` + **X11**（暂不支持 Wayland / XWayland 完整共享）：

```sh
sudo add-apt-repository -y universe
sudo apt update
sudo apt install ./Deskflow-DDC-0.6.0-ubuntu24.04-x64-beta.deb
deskflow-ddc
```

- 请以普通用户启动，不要使用 `sudo`；GNOME 托盘需安装 AppIndicator 扩展。
- 物理 DDC 需要 `ddcutil` 及 I²C 权限：
  ```sh
  sudo modprobe i2c-dev
  sudo usermod -aG i2c "$USER"
  # 注销并重新登录后验证：
  ddcutil detect && ddcutil getvcp 60
  ```

</details>

---

## 常见问题排查（FAQ）

<details>
<summary><strong>1. DDC 只能单向切换（A 切 B 正常，B 切 A 失败）怎么办？</strong></summary>

- **优先直连线缆**：很多转接坞、分线器、无源转接头或部分 Apple Silicon Mac 的内置 HDMI 口会屏蔽 DDC/CI 信号，请尽量用直连 DP / HDMI 或 USB-C 转 DP 线。
- **关闭冲突软件**：临时退出 Monitorian、Twinkle Tray、BetterDisplay、MonitorControl 或显示器官方管理软件（Dell Display Manager / LG OnScreen Control 等）后再测。
- **检查显示器 OSD**：开启 DDC/CI，并关闭「深度睡眠 / Eco 省电」；部分显示器只接受当前活动画面所在电脑发出的 DDC 指令，请确保两端分别实测通过。
- 应用内置了 **DDC 失败自助诊断卡片**（在「显示器切屏 → 测试」下方失败时自动出现），若硬件链路确实不支持，可切换为 **由对端代理 DDC 切屏** 或 **Signal Switch 信号切屏**。

</details>

<details>
<summary><strong>2. 提示「引擎证书校验失败」或「server is not responding」怎么办？</strong></summary>

- **排查残留进程**：确认两端已彻底退出旧版 Deskflow DDC 以及任何独立安装的 Deskflow / Synergy（避免占用默认端口或返回旧证书）。
- **检查防火墙与网络**：确认两端位于同一局域网且防火墙放行应用与内置 `deskflow-core`；如 IP 变化或跨网段，可在「设备配对」填写备用 IP。
- 若仍反复报证书错误，可在两端取消配对后重新配对一次。

</details>

<details>
<summary><strong>3. 鼠标卡住、能动不能点或键盘无响应如何紧急恢复？</strong></summary>

- 在提供端按紧急回切键：**Windows `Ctrl + Alt + Esc`** / **macOS `Ctrl + Command + Esc`** 立即将键鼠切回提供端。
- 也可在仍可操作的一端点击主界面或托盘的 **停止共享** / **恢复本机显示输出**；极端情况下直接使用显示器实体按键切回输入源。

</details>

<details>
<summary><strong>4. 升级后 Windows 后台服务无法使用？</strong></summary>

- 每次升级应用后，安全桌面后台服务会校验新版本与补丁版引擎哈希。请先停止共享，前往 **偏好设置 → 锁屏与登录界面控制** 点击 **安装 / 更新后台服务** 即可恢复。

</details>

---

## 网络、隐私与问题反馈

- **端口说明**：控制通道 `TCP 49729`、键鼠共享 `TCP 24801`、局域网发现 `UDP 5353`；文件传输与剪贴板文件同步会使用临时分配的 TCP 端口，请在防火墙中按应用放行。所有共享均在局域网点对点完成，不经过云端中转。
- **隐私边界**：配对密钥存于系统凭据库，引擎私钥存于本机应用数据目录；诊断日志**不记录**按键内容、鼠标轨迹或剪贴板正文。
- **检查更新**：在 **关于 → 检查更新** 可在应用内检查、下载并校验签名一键更新至最新正式版。
- **反馈问题**：请从两端的 **诊断日志 → 导出诊断日志** 导出日志，并附上系统版本、角色、接线方式与复现步骤提交 [Issue](https://github.com/Fantasy1316/deskflow-ddc/issues)（分享前请确认不含私密信息，切勿公开配对码或私钥）。

## 许可证与致谢

本项目原创代码采用 [MIT License](LICENSE) 开源；内置 Deskflow（1.27.0 固定源码 + 可重现补丁）及其他第三方组件保留各自许可证，详见 [第三方声明](THIRD_PARTY_NOTICES.md)。

感谢 [Deskflow](https://github.com/deskflow/deskflow)、[m1ddc](https://github.com/waydabber/m1ddc)、[MonitorControl](https://github.com/MonitorControl/MonitorControl)、[Tauri](https://tauri.app/)、[React](https://react.dev/)、[Radix UI](https://www.radix-ui.com/) 和 [Lucide](https://lucide.dev/)。
