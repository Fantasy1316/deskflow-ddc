---
title: 显示器切屏与混合模式
description: 了解 Deskflow DDC 的 DDC/CI 输入源切换、MCCS Capabilities 探测、Auto Switch 信号切屏以及一端 DDC + 一端信号切屏的混合模式。
---

# 显示器切屏与混合模式

不同品牌和接口的显示器对 DDC/CI 的支持差异很大。Deskflow DDC 提供两种切屏方式，并且**允许两台电脑独立选择**（混合模式）。

## 方式一：DDC/CI 输入源切换（默认推荐）

软件直接通过视频线（I²C 通道）向显示器发送输入源切换指令：

- **标准协议（VCP `0x60`）**：绝大多数 Dell、BenQ、HP、Lenovo、ASUS、MSI 等显示器均支持。
- **兼容协议（VCP `0xF4` / `input-alt`）**：部分 LG 显示器在 macOS 上需要使用此协议。
- **Capabilities 智能探测**：点击「开始检测」时，macOS（Apple Silicon & Intel）、Windows 与 Linux 都会尝试读取显示器固件声明的 `vcp(60(...))` 输入列表，并生成可一键填入的按钮；若固件未声明 `0x60`，界面会直接提示改用 Auto Switch 信号切屏。

### 常见标准输入源参考值

| 接口 | 常见数值（十进制） | 十六进制 |
| --- | --- | --- |
| DisplayPort 1 / 2 | `15` / `16` | `0x0F` / `0x10` |
| HDMI 1 / 2 | `17` / `18` | `0x11` / `0x12` |
| USB-C / DP Alt Mode | `27`（或 `15` / `16` / `26`） | `0x1B` |

> 实际数值以显示器固件为准，请务必在「显示器与输入」页面实测两个方向。

## 方式二：Auto Switch 信号切屏

当某些设备（例如部分笔记本内置 HDMI 口、转接坞或固件屏蔽了 DDC 写入的显示器）无法响应 DDC 指令时，可切换为 **Auto Switch 信号切屏**：

- **原理**：切屏时先确保目标电脑输出在线、转移键鼠，再软断开当前电脑的外接显示输出，触发显示器自身的「自动选源（Auto Input Switch）」自动跳到另一台电脑。
- **前提条件**：
  1. 在显示器 OSD 菜单中开启 **自动检测信号源（Auto Switch / Auto Input）**。
  2. 本机需保留另一块活动屏幕（如 MacBook 内置屏或副屏），不支持镜像模式。
  3. 支持 **macOS（Apple Silicon & Intel）** 与 **Windows 10/11**。

## 混合切屏模式（一端 DDC + 一端信号切屏）

高频痛点是「单向 DDC 失败」——比如 Windows DP 口能顺利切到 Mac，但 Mac 内置 HDMI 口不支持 DDC 切回 Windows。

在 Deskflow DDC 中，**两端无需使用相同的切屏方式**：
- 能正常发 DDC 的一端保持 **DDC/CI 输入源切换**；
- 写不动 DDC 的一端改为 **Auto Switch 信号切屏**。

两端在连接后会自动协商协同切换流程，兼顾速度与兼容性。

## 仅切换显示器模式（Display Only）

如果你只需要单机用快捷键切换同一块显示器的不同输入源（例如电脑 + 游戏主机），不想共享键鼠或连接局域网，可在 **共享设置 → 运行模式** 中切换为 **仅切换显示器**。
