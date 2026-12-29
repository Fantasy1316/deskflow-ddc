<div align="center">
  <img src="resources/icons/app.png" width="88" alt="Deskflow DDC" />
  <h1>Deskflow DDC</h1>
  <p><strong>One monitor. Two computers. One keyboard and mouse.</strong></p>
  <p>Share input, clipboard and files with bundled Deskflow, and switch monitor inputs with DDC/CI.</p>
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
    <strong>English</strong> ·
    <a href="README.zh-CN.md">简体中文</a> ·
    <a href="https://fantasy1316.github.io/deskflow-ddc/en/">Website & Docs</a> ·
    <a href="https://github.com/Fantasy1316/deskflow-ddc/releases">Downloads</a> ·
    <a href="docs/COMPATIBILITY.md">Monitor Compatibility</a> ·
    <a href="CHANGELOG.md">Changelog (ZH)</a> ·
    <a href="https://github.com/Fantasy1316/deskflow-ddc/issues">Report an issue</a>
  </p>
</div>

<p align="center">
  <img src="docs/images/dashboard-en.jpg" alt="Deskflow DDC Control Center" width="860" />
</p>

Deskflow DDC is built for two computers sharing a single monitor. It bundles **Deskflow 1.27.0**, so no separate input-sharing installation is needed. Either computer can host the physical keyboard and mouse; roles are independent of the OS (Mac + Windows, Mac + Mac, Windows + Windows, etc.).

> This is an independent community project, not affiliated with the [Deskflow](https://github.com/deskflow/deskflow) maintainers. Built with Rust, Tauri 2, and React 19. Supports English & Chinese UI with Light/Dark themes.

---

## Key Features

- **Flexible coordinated switching:** switch both monitor input and keyboard/mouse via hotkey, Control Center, or tray menu; mix **DDC/CI**, **Peer DDC Proxy**, and **Signal Switch** independently across peers, or run locally in **Display-Only Mode**.
- **Cross-platform MCCS Capabilities probing:** Apple Silicon Mac, Intel Mac, Windows, and Ubuntu all read firmware-declared input codes (`vcp(60(...))`) so you can click instead of guessing numbers.
- **6-digit short pairing codes:** ephemeral 6-digit codes (3-min TTL, 5-attempt lockout) automatically provision a 256-bit long-term key over AES-256-GCM; 100% compatible with legacy `SB1-` keys.
- **Cross-machine file copy/paste & accelerated transfers:** copy files or folders between macOS and Windows with `Cmd/Ctrl+C` → cross screen → `Cmd/Ctrl+V`; large transfers use hardware-accelerated `ring` AES-256-GCM with background QoS (DSCP CS1) so bulk sends never stall mouse movement.
- **Cross-device encrypted audio forwarding:** stream 48 kHz stereo system audio over LAN with zero third-party virtual audio drivers (macOS 14.2+ Core Audio Process Tap + Windows WASAPI Loopback) on an isolated AES-256-GCM UDP channel with mute and volume controls.
- **Native desktop polish:** redesigned Control Center (immersive frameless titlebar, Light/Dark themes, full EN/ZH localization), signed in-app auto-updater, cross-OS modifier remapping, sleep/wake auto-reconnection, and Windows secure-desktop service.

---

## Comparison with Similar Tools

| Feature | **Deskflow DDC** | Deskflow / Synergy / Input Leap | BetterDisplay / MonitorControl | Logitech Flow / Dell DDM | Hardware KVM Switch |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Primary Scenario** | 1 shared monitor + 2 computers (synced video + input) | Multi-monitor software input sharing | Single-computer brightness & DDC control | Vendor-specific peripherals / monitors | Physical video + USB switching |
| **Synced Monitor Input + Input Focus** | ✅ One hotkey switches both together | ❌ Input only (manual monitor switch) | ❌ Display only (no input sharing) | ⚠️ Vendor-locked hardware only | ✅ Hardware switch |
| **One Side Lacks DDC (HDMI / Dock)** | ✅ Peer DDC Proxy & Signal Switch hybrid | N/A | ❌ Requires local DDC | ❌ Requires supported hardware | ✅ Hardware bypasses DDC |
| **Cross-OS Clipboard & File Transfer** | ✅ Text, images, clipboard file copy/paste & >4 GiB LAN transfer | ⚠️ Text/image clipboard (files paid in Synergy) | ❌ None | ⚠️ Limited / vendor-only | ❌ No clipboard or file sync |
| **Zero Extra Cables / Desk Clutter** | ✅ Direct LAN over existing cables | ✅ Direct LAN | ✅ Single host | ✅ Direct LAN / USB | ❌ Extra HDMI/DP + USB cables |
| **Platforms** | macOS (Apple Silicon & Intel) · Windows · Ubuntu (Beta) | macOS · Windows · Linux | macOS only (or Windows-only tools) | macOS · Windows | OS-agnostic |
| **Cost & License** | Free & Open Source (MIT) | Free (Deskflow / Input Leap) / Paid (Synergy) | Freemium / Open Source | Free (requires vendor hardware) | $50–$300+ hardware |

---

## Latest Highlights (v0.6.0)

- **Cross-Device Low-Latency Encrypted Audio Forwarding:** stream 48 kHz stereo system audio between Mac and Windows with zero third-party virtual audio drivers (macOS 14.2+ Core Audio Process Tap excluding self-PID + `AudioUnit` playback; Windows WASAPI Loopback & Render with multi-endpoint fallback) over an isolated HKDF/AES-256-GCM UDP channel, with a monochrome Control Center audio card, mute toggle, and flicker-free Radix UI volume slider.
- **Hardware-Fingerprint Display Binding & Anti-Mis-Switch Guard:** persists each monitor's hardware `displayIdentity` (Windows hardware/EDID hash, macOS display UUID); automatically rebinds `displayId` when Windows swaps `DISPLAY1`/`DISPLAY2` after driver updates or reboots, and blocks DDC writes if a different physical monitor takes over the old slot.
- **Persistent DDC Single-Write Learning & Stale Display Alerts:** remembers verified single-write DDC monitors across restarts to skip redundant 250 ms supplementary writes on the first switch, and surfaces one-click rebind / Peer DDC Proxy alerts when a saved display is missing or mismatched.
- **Automated Cloud Release Pipeline:** GitHub Actions `release.yml` automatically builds macOS, Windows, and Ubuntu artifacts, generates `latest.json` and `SHA256SUMS`, and publishes GitHub Releases on tag push.

See [CHANGELOG.md](CHANGELOG.md) for earlier releases.

---

## Supported Platforms

| Platform | Requirements                                         | Packages & Status                                              |
| -------- | ---------------------------------------------------- | -------------------------------------------------------------- |
| macOS    | Apple Silicon / Intel, macOS 14+                     | Per-arch `.zip` archives (Intel is experimental)               |
| Windows  | Windows 10 / 11 x64, Microsoft Edge WebView2 Runtime | NSIS `.exe` installer                                          |
| Ubuntu   | Ubuntu 24.04, x86_64 / ARM64, X11                    | **Beta / experimental**, `.deb` packages                       |

---

## Quick Start (3 Steps)

### 1. Install
1. Download the matching package from [Releases](https://github.com/Fantasy1316/deskflow-ddc/releases). **Use the same version on both computers** for full sharing.
2. Before upgrading, stop sharing and quit any older Deskflow DDC or standalone Deskflow processes on both machines (future releases can be installed via **About → Check for Updates**).
   - **macOS:** extract `Deskflow DDC.app` into `/Applications`, open it, and grant Accessibility & Input Monitoring permissions.
   - **Windows:** run the installer and allow LAN firewall access; if using the secure-desktop background service, click **Install / Update Service** in Preferences after upgrading.

> Existing configuration, device identity, and pairing credentials are preserved across upgrades.

### 2. Configure Monitor Inputs
1. Enable **DDC/CI** in your monitor's OSD menu.
2. On both computers, open **Display Switching → Scan Displays**, select the shared monitor, and click **Detect Protocol** to probe recommended protocols and firmware-declared inputs (macOS supports both standard `VCP 0x60` and LG `input-alt / VCP 0xF4`).
3. Click or enter local and peer input values, save, and verify both directions with **Test & Confirm Picture** (if one side lacks DDC, choose **Peer DDC Proxy** or **Signal Switch** instead).

| Computer | Local input (example) | Peer input (example) |
| -------- | --------------------- | -------------------- |
| A        | 3                     | 1                    |
| B        | 1                     | 3                    |

### 3. Pair & Start Sharing
1. In **Device Pairing**, set the computer with the physical keyboard/mouse as **Provider**, click **Start Waiting** to get a **6-digit pairing code**, then set the other computer as **Receiver**, discover (or enter hostname / backup IP), enter the 6-digit code (legacy `SB1-` keys also work), and connect.
2. Once connected in **Control Center**, switch both display and input with the default hotkey:
   - **macOS:** `Ctrl + Option + F10` (may require `Fn` depending on function-key settings)
   - **Windows:** `Ctrl + Alt + F10`
3. Configure screen edge crossing direction in **Preferences**.

> **Display-Only Mode:** switch monitor inputs via local DDC without a network, pairing, or Deskflow process.

---

## Clipboard File Sync & File Transfers

### Cross-Machine File Copy/Paste (macOS ↔ Windows)
- With clipboard sharing enabled, copy files or folders in Finder or File Explorer (`Cmd/Ctrl+C`), move the cursor to the other computer, and paste (`Cmd/Ctrl+V`).
- Transfers stream over the encrypted file channel without blocking mouse/keyboard input. Large files show native progress indicators and can be aborted anytime via **Tray Menu → Cancel Clipboard File Sync**.
- Copies larger than **100 MB** prompt you to use the manual File Send panel instead.

### Manual Large File & Folder Transfers
- Drop or select files/folders in **File Transfer** (supports >4 GiB files, up to 100,000 entries per batch, up to 4 concurrent tasks).
- On macOS, drag files directly onto the **menu bar icon** to open the mini send panel; on Windows, use **Tray Menu → Send Files…**.
- Supports receiver approval, conflict handling (replace / keep both / stop), SHA-256 verification, pause/resume across restarts, and automatic congestion pacing.

---

## Advanced Options & Compatibility

<details>
<summary><strong>Fallback without DDC (Peer DDC Proxy / Signal Switch)</strong></summary>

If one computer or cable blocks DDC/CI, two fallbacks are available:
- **Peer DDC Proxy:** when the other computer supports DDC, skip local monitor setup and delegate bidirectional DDC switching over LAN to the DDC-capable peer (requires the monitor to accept DDC on inactive inputs; disable DP Deep Sleep in OSD if needed).
- **Signal Switch:** briefly disables the active video output to trigger the monitor's auto-input selection. Enable Auto Input Select in the monitor's OSD, select **Signal Switch** in Display Switching, and pick the shared output. Each peer can choose its own switching method independently.

| Platform                      | Signal Switch Requirements & Limitations                                             |
| ----------------------------- | ------------------------------------------------------------------------------------ |
| macOS (Apple Silicon / Intel) | No BetterDisplay required; requires a built-in or second active screen (no mirroring). |
| Windows                       | Single active external display only; multi-monitor/mirror/built-in screens unsupported. |
| Ubuntu                        | Signal Switch not supported; use DDC or Peer DDC Proxy.                              |

</details>

<details>
<summary><strong>Windows Lock Screen / Secure Desktop Service</strong></summary>

Standard mode requires no admin rights but cannot control Windows password/PIN prompts. To enable it:
1. On the Windows receiver, stop sharing and open **Preferences → Lock Screen & Login Control**.
2. Install the background service (UAC prompt), enable **Allow Secure Desktop Control**, save, and restart sharing.
3. Lock Windows remotely via **`Ctrl + Alt + Shift + L`** (Mac `Option`) or from Control Center / tray.

</details>

<details>
<summary><strong>Ubuntu 24.04 Beta Notes</strong></summary>

Targets Ubuntu 24.04 `x86_64` / `ARM64` under **X11** (Wayland/XWayland full sharing not supported):

```sh
sudo add-apt-repository -y universe
sudo apt update
sudo apt install ./Deskflow-DDC-0.6.0-ubuntu24.04-x64-beta.deb
deskflow-ddc
```

Run as a regular user (not `sudo`). For physical DDC, grant I²C access (`sudo modprobe i2c-dev && sudo usermod -aG i2c "$USER"`), then log out and back in.

</details>

---

## Troubleshooting (FAQ)

<details>
<summary><strong>1. DDC switches in one direction only (A → B works, B → A fails)</strong></summary>

- Use direct DP/HDMI or USB-C-to-DP cables; many docks, adapters, and some Apple Silicon built-in HDMI ports block DDC/CI.
- Temporarily quit competing display tools (Monitorian, Twinkle Tray, BetterDisplay, MonitorControl, Dell Display Manager, LG OnScreen Control).
- Enable DDC/CI and disable Deep Sleep / Eco standby in the monitor's OSD. If hardware still rejects writes, try **Peer DDC Proxy** or **Signal Switch**.

</details>

<details>
<summary><strong>2. "Engine certificate verification failed" or "server is not responding"</strong></summary>

- Quit any leftover Deskflow DDC or standalone Deskflow/Synergy processes on both computers.
- Verify both machines are on the same LAN and allowed through the firewall; add backup IPs if mDNS is blocked.
- If certificate errors persist, unpair and re-pair both sides.

</details>

<details>
<summary><strong>3. Emergency input recovery</strong></summary>

- Press **`Ctrl + Alt + Esc`** (Windows provider) or **`Ctrl + Command + Esc`** (macOS provider) to force input back to the provider.
- Use **Stop Sharing** or **Restore Local Output** from the app or tray, or switch inputs with the monitor's physical buttons.

</details>

---

## Network, Privacy & License

- **Ports:** Control `TCP 49729`, Input `TCP 24801`, Discovery `UDP 5353`, plus ephemeral TCP ports for file transfers. All traffic stays peer-to-peer on your LAN.
- **Privacy:** Pairing keys are stored in the OS credential store. Diagnostic logs never record keystrokes, pointer trails, or clipboard contents.
- **License:** Original project code is [MIT licensed](LICENSE). Bundled Deskflow 1.27.0 and third-party components retain their respective licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Thanks to [Deskflow](https://github.com/deskflow/deskflow), [m1ddc](https://github.com/waydabber/m1ddc), [MonitorControl](https://github.com/MonitorControl/MonitorControl), [Tauri](https://tauri.app/), [React](https://react.dev/), [Radix UI](https://www.radix-ui.com/), and [Lucide](https://lucide.dev/).
