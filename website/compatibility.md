---
title: 显示器切源兼容性清单
description: Deskflow DDC 社区实测显示器切源协议、VCP 0x60 / 0xF4 输入源数值、各品牌 OSD 设置规律与混合切屏避坑指南。
---

# 显示器切源兼容性清单

整理社区实测过的显示器切源协议、输入源数值与避坑指南。

> 欢迎补充你的显示器型号：[提交显示器兼容性报告](https://github.com/Fantasy1316/deskflow-ddc/issues/new?template=monitor-compatibility.yml)

---

## 1. 品牌通用规律速查

| 品牌 | 优先协议 | 必调 OSD 选项 | 常见注意点 |
| :--- | :--- | :--- | :--- |
| **戴尔（Dell）** | 标准 `VCP 0x60` | 开启 `DDC/CI`；纯 DDC 模式下关闭自动选源 | USB-C 常映射为 `27 (0x1B)` 或 `15 (0x0F)`。测试时请先退出 Dell Display Manager。 |
| **LG** | 标准 `VCP 0x60` 或 macOS 兼容 `input-alt (0xF4)` | 开启 `DDC/CI`；关闭深度休眠（Deep Sleep）与智能节能 | 不少 UltraGear / UltraFine / 27UP / 32UN 机型在 Mac 上需用 `input-alt`（`144/145/208/209/210`），Windows 上用标准 `0x60`。测试时请退出 LG OnScreen Control。 |
| **三星（Samsung）** | 标准 `VCP 0x60`，必要时改用混合 / 信号切屏 | 开启 `DDC/CI`；纯 DDC 关闭 `Auto Source Switch+`（信号/混合模式则开启） | 部分 Odyssey / Smart Monitor 机型在非活动输入端会忽略 DDC 或固件未开放 `0x60`，建议改用**混合切屏**或 **Signal Switch 信号切屏**。 |
| **明基（BenQ）** | 标准 `VCP 0x60` | 开启 `DDC/CI`；关闭自动关机 | 直连 USB-C / DP 线通常表现稳定。 |
| **华硕（ASUS）/ 微星（MSI）** | 标准 `VCP 0x60` | 开启 `DDC/CI`；关闭深度休眠 | 部分电竞屏仅接受当前活动输入端的 DDC 指令，请实测双向切换或使用**混合切屏**。 |
| **AOC / 飞利浦（Philips）** | 标准 `VCP 0x60` | 开启 `DDC/CI` | 多数遵循标准 MCCS 数值（`15/16/17/18/27`）。 |
| **Apple Studio Display / Pro Display XDR** | 不支持视频源切换 | — | 机身仅单雷电视频输入口，无多源切换硬件；但仍可使用键鼠共享、剪贴板与文件传输。 |

### 线缆与接口避坑

- **macOS（Apple Silicon & Intel）**：优先使用 **USB-C / Thunderbolt 转 DisplayPort 直连线**；部分机型内置 HDMI 口或扩展坞会屏蔽 DDC 通道。若单端无法 DDC，可启用**混合切屏**（Mac 端选「Signal Switch 信号切屏」，Windows 端选「DDC/CI」）。
- **Windows**：避开无源转接头、廉价扩展坞和物理 KVM；测试前临时退出 Monitorian、Twinkle Tray、ClickMonitorDDC 及显示器官方控制软件。
- **Ubuntu Linux**：需安装 `ddcutil`、加载 `i2c-dev` 内核模块，并将当前用户加入 `i2c` 用户组后重新登录。

---

## 2. 社区实测型号清单

> 状态说明：
> - **双向 DDC**：两端 DDC 双向切换正常
> - **混合 / 信号切屏**：需使用「一端 DDC + 一端 Signal Switch 信号切屏」或双端信号切屏
> - **不支持切源**：硬件单输入或固件完全不支持切源

| 显示器型号 | 系统组合 | 接口与线缆 | 方式与协议 | 实测数值 | 状态 | 备注 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Lenovo T2224r** | macOS (Apple Silicon) + Windows | DP / VGA | 标准 `VCP 0x60` | `1` / `3` | 双向 DDC | 支持 MCCS Capabilities 上报 `vcp(60(01 03))` |
| *更多型号持续收集中* | — | — | — | — | — | 点击顶部链接提交你的实测结果 |

---

## 3. 常见输入源编码对照

### 标准输入控制（`VCP 0x60`）

| 接口 | 十进制 | 十六进制 |
| :--- | :---: | :---: |
| VGA 1 | `1` | `0x01` |
| DVI 1 | `3` | `0x03` |
| DVI 2 | `4` | `0x04` |
| DisplayPort 1 | `15` | `0x0F` |
| DisplayPort 2 | `16` | `0x10` |
| HDMI 1 | `17` | `0x11` |
| HDMI 2 | `18` | `0x12` |
| USB-C（常见） | `27` | `0x1B` |

### 兼容输入控制（`input-alt / VCP 0xF4`，部分 LG · macOS）

| 接口 | 十进制 | 十六进制 |
| :--- | :---: | :---: |
| HDMI 1 | `144` | `0x90` |
| HDMI 2 | `145` | `0x91` |
| DisplayPort 1 | `208` | `0xD0` |
| DisplayPort 2 | `209` | `0xD1` |
| USB-C / DisplayPort 3 | `210` | `0xD2` |

> [!TIP]
> 在 Deskflow DDC 的 **显示器与输入 → 输入控制方式** 点击 **开始检测**，macOS（Apple Silicon & Intel）、Windows 和 Linux 均会自动探测显示器固件上报的 `vcp(60(...))` 枚举值，点选即可填入，无需手动猜数。
