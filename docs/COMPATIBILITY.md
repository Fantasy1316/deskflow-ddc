# Monitor Compatibility List / 显示器切源兼容性清单

> 整理社区实测过的显示器切源协议、输入源数值与避坑指南。  
> Community-verified monitor input switching protocols, VCP codes, and troubleshooting notes.
>
> **Submit your monitor / 提交你的显示器**：[Open a Monitor Compatibility Issue](https://github.com/Fantasy1316/deskflow-ddc/issues/new?template=monitor-compatibility.yml)

---

## 1. Brand Quick-Reference / 品牌通用规律速查

| Brand / 品牌 | Recommended Protocol / 优先协议 | Required OSD Settings / 必调 OSD 选项 | Known Caveats / 常见注意点 |
| :--- | :--- | :--- | :--- |
| **Dell / 戴尔** | Standard `VCP 0x60` | Enable `DDC/CI`; disable `Auto-Select` when using DDC | USB-C often maps to `27 (0x1B)` or `15 (0x0F)`. Quit Dell Display Manager while testing. |
| **LG** | Standard `VCP 0x60` or `input-alt (0xF4)` on macOS | Enable `DDC/CI`; disable `Deep Sleep` / `Smart Energy Saving` | Many UltraGear / UltraFine / 27UP/32UN models use `input-alt` (`144/145/208/209/210`) on Mac and standard `0x60` on Windows. Quit LG OnScreen Control while testing. |
| **Samsung / 三星** | Standard `VCP 0x60`, fallback to `Signal` / `Hybrid` | Enable `DDC/CI`; turn off `Auto Source Switch+` for pure DDC (turn ON for Signal/Hybrid) | Some Odyssey / Smart Monitor models ignore DDC when inactive or do not expose `0x60` in firmware — use **Hybrid** or **Signal** mode. |
| **BenQ / 明基** | Standard `VCP 0x60` | Enable `DDC/CI`; disable `Auto Power Off` | USB-C / DP generally works reliably via direct cables. |
| **ASUS / 华硕 & MSI / 微星** | Standard `VCP 0x60` | Enable `DDC/CI`; disable `Deep Sleep` | Some gaming monitors stop accepting DDC from the inactive port — test both directions or use **Hybrid** mode. |
| **AOC / Philips / 飞利浦** | Standard `VCP 0x60` | Enable `DDC/CI` | Generally follows standard MCCS codes (`15/16/17/18/27`). |
| **Apple Studio Display / Pro Display XDR** | ❌ Not supported for input switching | N/A | Single Thunderbolt video input only (no multi-input switcher). Deskflow DDC can still share keyboard, mouse, clipboard, and files across two computers, but cannot switch display inputs on a single-input monitor. |

### Cable & Port Tips / 线缆与接口避坑
- **Apple Silicon Mac (M1/M2/M3/M4)**：优先使用 **USB-C / Thunderbolt 转 DisplayPort 直连线**；部分机型内置 HDMI 口或扩展坞会屏蔽 DDC 通道。若单端无法 DDC，可启用 **混合切屏**（Mac 端选「自动选源」，Windows 端选「DDC」）。
- **Windows**：避开无源转接头、廉价扩展坞和物理 KVM；测试前临时退出 Monitorian、Twinkle Tray、ClickMonitorDDC 及显示器官方控制软件。
- **Linux (Ubuntu)**：需安装 `ddcutil`、加载 `i2c-dev` 内核模块并将当前用户加入 `i2c` 组后重新登录。

---

## 2. Verified Monitors / 社区实测型号清单

> 状态说明 / Legend：
> - `✅ Bidirectional`：两端 DDC 双向切换正常
> - `⚠️ Hybrid / Signal`：需使用「混合切屏（一端 DDC + 一端信号切屏）」或「双端信号切屏」
> - `❌ Unsupported`：硬件单输入或固件完全不支持切源

| Monitor Model / 型号 | OS Setup / 系统组合 | Ports & Cables / 接口与线缆 | Method & Protocol / 方式与协议 | Verified Codes / 实测数值 | Status / 状态 | Notes / 备注 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| *Waiting for community reports — click the link at the top to submit yours!* | — | — | — | — | — | 使用应用内「开始检测」即可直接读取本机 Capabilities 与当前输入值 |

---

## 3. Common VCP Input Codes / 常见输入源编码对照

### Standard `VCP 0x60` / 标准输入控制

| Port / 接口 | Decimal / 十进制 | Hex / 十六进制 |
| :--- | :---: | :---: |
| VGA 1 | `1` | `0x01` |
| DVI 1 | `3` | `0x03` |
| DVI 2 | `4` | `0x04` |
| DisplayPort 1 | `15` | `0x0F` |
| DisplayPort 2 | `16` | `0x10` |
| HDMI 1 | `17` | `0x11` |
| HDMI 2 | `18` | `0x12` |
| USB-C (common) | `27` | `0x1B` |

### Compatible `input-alt (VCP 0xF4)` / 兼容输入控制（部分 LG，macOS）

| Port / 接口 | Decimal / 十进制 | Hex / 十六进制 |
| :--- | :---: | :---: |
| HDMI 1 | `144` | `0x90` |
| HDMI 2 | `145` | `0x91` |
| DisplayPort 1 | `208` | `0xD0` |
| DisplayPort 2 | `209` | `0xD1` |
| USB-C / DisplayPort 3 | `210` | `0xD2` |

> **Tip**：在 Deskflow DDC 的 **「显示器与输入 → 输入控制方式」** 点击 **「开始检测」**，Windows 和 Linux 会自动探测显示器固件上报的 `vcp(60(...))` 枚举值，无需手动猜数。
