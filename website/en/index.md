---
layout: home

hero:
  name: Deskflow DDC
  text: One Monitor, Two Computers
  tagline: Control two computers with a single keyboard and mouse. Press one hotkey to switch both your monitor input and input focus together — open-source and encrypted over LAN.
  image:
    src: /logo.png
    alt: Deskflow DDC
  actions:
    - theme: brand
      text: Download Latest
      link: https://github.com/Fantasy1316/deskflow-ddc/releases/latest
    - theme: alt
      text: Get Started
      link: /en/guide/getting-started
    - theme: alt
      text: Monitor Compatibility
      link: /en/compatibility

features:
  - title: DDC/CI + Auto Switch Hybrid Mode
    details: Switch monitor inputs via standard VCP 0x60 or compatible 0xF4. When one computer's port blocks DDC, use Auto Switch signal fallback independently on that side.
  - title: Firmware Capabilities Probing
    details: macOS (Apple Silicon & Intel), Windows, and Linux all probe your monitor's declared VCP 0x60 input list and let you pick inputs with one click.
  - title: Input Sharing & Edge Crossing
    details: Bundles Deskflow 1.27.0 offline with no separate install required. Supports synced hotkey switching, multi-display edge crossing, and cross-OS modifier remapping.
  - title: Clipboard & LAN File Transfer
    details: Sync text, images, and clipboard files between machines, plus encrypted peer-to-peer file transfers and tray drag-and-drop — all strictly over your local network.
  - title: End-to-End Encrypted & Auto-Updating
    details: Protected by 256-bit pre-shared pairing keys, AES-256-GCM control frames, and pinned TLS fingerprints, with signed in-app updates and one-click diagnostic exports.
  - title: Display-Only Standalone Mode
    details: Just want a hotkey to switch monitor inputs without networking or input sharing? Switch to Display Only mode and toggle inputs directly from one computer.
---

<div class="home-showcase">
  <div class="home-showcase-card">
    <img src="/dashboard.jpg" alt="Deskflow DDC Workspace" />
    <div class="home-showcase-caption">
      Deskflow DDC Dashboard — live connection status, LAN latency, input focus, and active monitor source at a glance
    </div>
  </div>
</div>

<div class="platform-grid">
  <div class="platform-card">
    <h3>macOS 14+</h3>
    <p>Native support for both Apple Silicon and Intel Macs. Includes native DDC/CI, MCCS Capabilities probing, and Auto Switch signal fallback without BetterDisplay.</p>
  </div>
  <div class="platform-card">
    <h3>Windows 10 / 11 (x64)</h3>
    <p>Available as installer and portable zip. Includes DXVA2 DDC/CI probing, Auto Switch signal fallback, and optional Windows Service for lock screen & UAC control.</p>
  </div>
  <div class="platform-card">
    <h3>Ubuntu 24.04 (Beta)</h3>
    <p>Supports x86_64 and ARM64 on X11 via ddcutil for input switching and capabilities probing, packaged as .deb installers.</p>
  </div>
</div>
