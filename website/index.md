---
layout: home

hero:
  name: Deskflow DDC
  text: 一屏双机，自由切换
  tagline: 用一套键盘鼠标控制两台电脑，按一个快捷键同时切换显示器输入源与键鼠焦点。开源免费，局域网加密直连。
  image:
    src: /logo.png
    alt: Deskflow DDC
  actions:
    - theme: brand
      text: 下载最新版
      link: https://github.com/Fantasy1316/deskflow-ddc/releases/latest
    - theme: alt
      text: 快速上手
      link: /guide/getting-started
    - theme: alt
      text: 显示器兼容性清单
      link: /compatibility

features:
  - title: DDC/CI + Auto Switch 混合切屏
    details: 优先通过标准 VCP 0x60 / 兼容 0xF4 切换显示器输入源；遇不支持 DDC 的接口可自动改用 Auto Switch 信号切屏，支持两端独立选择混合模式。
  - title: 固件 Capabilities 智能探测
    details: macOS（Apple Silicon & Intel）、Windows 与 Linux 三端支持读取显示器固件声明的输入源枚举，点选即填入，告别盲猜数字。
  - title: 键鼠共享与边缘跨屏
    details: 内置 Deskflow 1.27.0 核心，离线可用、无需另行安装。支持快捷键协同切屏、独立屏幕鼠标边缘自由跨屏及跨系统修饰键映射。
  - title: 剪贴板与局域网文件传输
    details: 支持跨设备同步文字、图片与剪贴板文件，并内置加密点对点大文件传输与托盘拖放发送，数据全程留在局域网内。
  - title: 端到端加密与应用内更新
    details: 采用 256 位预共享配对密钥与 AES-256-GCM 加密控制信道 + TLS 证书指纹锁定，内置签名自动更新与一键诊断日志导出。
  - title: 仅切屏独立模式
    details: 不想共享键鼠或目标设备未安装 App？开启「仅切换显示器」模式，单机直接用快捷键在多个输入源之间秒切画面。
---

<div class="home-showcase">
  <div class="home-showcase-card">
    <img src="/dashboard.jpg" alt="Deskflow DDC 工作台界面" />
    <div class="home-showcase-caption">
      Deskflow DDC 工作台 —— 实时查看双机连接状态、局域网延迟、键鼠归属与当前显示器画面来源
    </div>
  </div>
</div>

<div class="platform-grid">
  <div class="platform-card">
    <h3>macOS 14+</h3>
    <p>原生支持 Apple Silicon 与 Intel 架构。内置原生 DDC/CI 桥、MCCS Capabilities 探测与 Auto Switch 信号切屏，无需安装 BetterDisplay。</p>
  </div>
  <div class="platform-card">
    <h3>Windows 10 / 11 (x64)</h3>
    <p>提供安装版与免安装便携版。支持 DXVA2 DDC/CI 探测、Auto Switch 信号切屏及可选后台服务（支持操作锁屏与 UAC 界面）。</p>
  </div>
  <div class="platform-card">
    <h3>Ubuntu 24.04 (Beta)</h3>
    <p>支持 x86_64 与 ARM64（X11 会话），通过 ddcutil 驱动显示器切源与 Capabilities 探测，提供 .deb 安装包。</p>
  </div>
</div>
