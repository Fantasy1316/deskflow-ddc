<div align="center">
  <img src="resources/icons/app.png" width="88" alt="Deskflow DDC" />
  <h1>Deskflow DDC</h1>
  <p><strong>One monitor. Two computers. One keyboard and mouse.</strong></p>
  <p>Share input, clipboard and files with bundled Deskflow, and switch monitor inputs with DDC/CI.</p>
  <p>
    <a href="https://github.com/Fantasy1316/deskflow-ddc/releases/latest">
      <img src="https://img.shields.io/github/v/release/Fantasy1316/deskflow-ddc?style=flat-square&color=2d5a43" alt="Latest Release" />
    </a>
    <a href="https://github.com/Fantasy1316/deskflow-ddc/releases">
      <img src="https://img.shields.io/github/downloads/Fantasy1316/deskflow-ddc/total?style=flat-square&color=3b6b52" alt="Downloads" />
    </a>
    <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Ubuntu%20Beta-4a6b5a?style=flat-square" alt="Platforms" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/license-MIT-5b7a69?style=flat-square" alt="MIT License" />
    </a>
  </p>
  <p>
    <a href="README.md">简体中文</a> ·
    <strong>English</strong> ·
    <a href="https://github.com/Fantasy1316/deskflow-ddc/releases">Downloads</a> ·
    <a href="docs/COMPATIBILITY.md">Monitor Compatibility</a> ·
    <a href="CHANGELOG.md">Changelog (ZH)</a> ·
    <a href="https://github.com/Fantasy1316/deskflow-ddc/issues">Report an issue</a>
  </p>
</div>

<p align="center">
  <img src="docs/images/dashboard.jpg" alt="Deskflow DDC v0.4.0 Dashboard" width="860" />
</p>

Deskflow DDC is built for two computers sharing a single monitor. It bundles **Deskflow 1.27.0**, so no separate input-sharing installation is needed. Either computer can host the physical keyboard and mouse; roles are independent of the OS (Mac + Windows, Mac + Mac, Windows + Windows, etc.).

> This is an independent community project, not affiliated with the [Deskflow](https://github.com/deskflow/deskflow) maintainers. Built with Rust, Tauri 2 and Vue 3. Supports English and Chinese UI.

---

## Key Features

- **Coordinated monitor & input switching:** switch both the monitor input and keyboard/mouse via hotkey, dashboard button, or tray menu; also supports **Display-Only Mode** (no network or pairing required).
- **Cross-machine file copy/paste (new in v0.4.0):** copy files or folders between macOS and Windows with `Cmd/Ctrl+C` → cross screen → `Cmd/Ctrl+V` over the encrypted transfer wire, with native sync progress indicators and one-click tray cancellation.
- **Large file & directory transfers:** encrypted streaming transfers for files >4 GiB, full folders, and archives with receiver approval, pause/resume, SHA-256 verification, and conflict handling.
- **Flexible cross-screen policies:** manual monitor switching by default (hitting an edge will not accidentally flip the screen); optionally enable picture-follow or move input between separate displays while keeping the shared monitor unchanged.
- **Native desktop polish:** cross-OS modifier mapping (Mac `Command` ↔ Windows `Ctrl`), native sleep/wake reconnection, launch at login, Windows secure-desktop service, and experimental output-disconnection fallback for monitors without DDC.

---

## What's New in v0.4.0

- **Cross-machine file copy/paste:** system clipboard file/folder sync between macOS and Windows, native progress HUD (macOS menu bar / Windows rounded toast), and tray menu cancellation.
- **Fixed Windows-provider → Mac-receiver cursor jumps:** both Windows and macOS now build Deskflow 1.27.0 from the pinned source with reproducible patches, eliminating post-`leave()` phantom warp deltas on dual-4K / high-DPI setups, backed by CI DLL and hash gates.
- **DDC failure self-diagnosis:** automatically shows platform-specific troubleshooting checklists when DDC tests or switches fail or mismatch.
- **UI polish, slimmer packages & quieter logs:** refined typography and spacing; removed large upstream source tarballs from end-user installers (**~26 MB** on Windows, **~30 MB** on macOS ARM64, while keeping full licenses, patch recipes and verified upstream URLs); deduplicated high-frequency offline retry and background scan traces.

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
1. Download the matching package from [Releases](https://github.com/Fantasy1316/deskflow-ddc/releases). **Use 0.4.0 on both computers** for full sharing.
2. Before upgrading, stop sharing and quit any older Deskflow DDC or standalone Deskflow processes on both machines.
   - **macOS:** extract `Deskflow DDC.app` into `/Applications`, open it, and grant Accessibility & Input Monitoring permissions.
   - **Windows:** run the installer and allow LAN firewall access; if using the secure-desktop background service, click **Install / Update Service** in Sharing Settings after upgrading.

> v0.4.0 preserves 0.2 / 0.3 configuration, device identity, and pairing credentials. Releases are currently unsigned/unnotarized; verify downloads come from official Releases.

### 2. Configure Monitor Inputs
1. Enable **DDC/CI** in your monitor's OSD menu.
2. On both computers, open **Display & Input (`显示器与输入`) → Scan Displays**, select the shared monitor, and optionally run read-only protocol detection (macOS supports both standard `VCP 0x60` and LG `input-alt / VCP 0xF4`).
3. Enter local and peer input values, save, and verify both directions with **Test & Confirm Picture** (do not guess values from HDMI/DP labels alone).

| Computer | Local input (example) | Peer input (example) |
| -------- | --------------------- | -------------------- |
| A        | 3                     | 1                    |
| B        | 1                     | 3                    |

### 3. Pair & Start Sharing
1. In **Devices & Pairing (`设备与配对`)**, set the computer with the physical keyboard/mouse as **Provider**, click **Start Waiting**, then set the other computer as **Receiver**, discover (or enter hostname / backup IP), enter the pairing code, and connect.
2. Once connected, switch both display and input with the default hotkey:
   - **macOS:** `Ctrl + Option + F10` (may require `Fn` depending on function-key settings)
   - **Windows:** `Ctrl + Alt + F10`
3. Configure screen edge crossing direction in **Sharing Settings (`共享设置`)**.

> **Display-Only Mode:** switch monitor inputs via local DDC without a network, pairing, or Deskflow process.

---

## Clipboard File Sync & File Transfers

### Cross-Machine File Copy/Paste (macOS ↔ Windows)
- With clipboard sharing enabled, copy files or folders in Finder or File Explorer (`Cmd/Ctrl+C`), move the cursor to the other computer, and paste (`Cmd/Ctrl+V`).
- Transfers stream over the encrypted file channel without blocking mouse/keyboard input. Large files show native progress indicators and can be aborted anytime via **Tray Menu → Cancel Clipboard File Sync**.
- Copies larger than **100 MB** prompt you to use the manual File Send panel instead.

### Manual Large File & Folder Transfers
- Drop or select files/folders in **File Transfer (`文件传输`)** (supports >4 GiB files, up to 100,000 entries per batch, up to 4 concurrent tasks).
- On macOS, drag files directly onto the **menu bar icon** to open the mini send panel; on Windows, use **Tray Menu → Send Files…**.
- Supports receiver approval, conflict handling (replace / keep both / stop), SHA-256 verification, pause/resume across restarts, and automatic congestion pacing.

---

## Advanced Options & Compatibility

<details>
<summary><strong>Fallback without DDC (Output Disconnection · Experimental)</strong></summary>

If your monitor or cable blocks DDC/CI, you can disable the active video output to trigger the monitor's auto-input selection:
1. Enable Auto Input Select in the monitor's OSD menu.
2. On both computers, select **Disconnect output to trigger monitor auto-select** in Display Settings and pick the shared output.
3. Confirm the current picture after connecting, then switch via hotkey or button.

| Platform            | Requirements & Limitations                                                           |
| ------------------- | ------------------------------------------------------------------------------------ |
| macOS (Apple Silicon / Intel) | No BetterDisplay required; requires a built-in or second active screen (no mirroring). |
| Windows             | Single active external display only; multi-monitor/mirror/built-in screens unsupported. |
| Intel macOS / Ubuntu | Not supported; use DDC mode.                                                        |

</details>

<details>
<summary><strong>Windows Lock Screen / Secure Desktop Service</strong></summary>

Standard mode requires no admin rights but cannot control Windows password/PIN prompts. To enable it:
1. On the Windows receiver, stop sharing and open **Sharing Settings → Lock Screen & Login Control**.
2. Install the background service (UAC prompt), enable **Allow Secure Desktop Control**, save, and restart sharing.
3. Lock Windows remotely via **`Ctrl + Alt + Shift + L`** (Mac `Option`) or from the dashboard/tray.

</details>

<details>
<summary><strong>Ubuntu 24.04 Beta Notes</strong></summary>

Targets Ubuntu 24.04 `x86_64` / `ARM64` under **X11** (Wayland/XWayland full sharing not supported):

```sh
sudo add-apt-repository -y universe
sudo apt update
sudo apt install ./Deskflow-DDC-0.4.0-ubuntu24.04-x64-beta.deb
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
- Enable DDC/CI and disable Deep Sleep / Eco standby in the monitor's OSD. If hardware still rejects writes, try the experimental output-disconnection fallback.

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

Thanks to [Deskflow](https://github.com/deskflow/deskflow), [m1ddc](https://github.com/waydabber/m1ddc), [MonitorControl](https://github.com/MonitorControl/MonitorControl), [Tauri](https://tauri.app/), [Vue](https://vuejs.org/), and [Lucide](https://lucide.dev/).
