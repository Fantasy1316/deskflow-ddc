---
title: Getting Started
description: Set up Deskflow DDC in 5 minutes across macOS, Windows, and Ubuntu for synced monitor input switching and encrypted LAN keyboard, mouse, and file sharing.
---

# Getting Started

Deskflow DDC lets you share **one external monitor + one keyboard & mouse** across two computers (macOS, Windows, or Ubuntu) over your local network.

## 1. Download & Install

Grab the latest build from [GitHub Releases](https://github.com/Fantasy1316/deskflow-ddc/releases/latest):

| Platform | Requirements | Package |
| --- | --- | --- |
| **macOS** | Apple Silicon or Intel, macOS 14+ | Per-architecture `.zip` archive |
| **Windows** | Windows 10 / 11 (x64) | `setup.exe` installer or portable `.zip` |
| **Ubuntu** | Ubuntu 24.04 x86_64 / ARM64 (X11) | `.deb` package (requires `ddcutil`) |

> [!TIP]
> Deskflow 1.27.0 is bundled offline — **no separate Deskflow installation is needed**. Quit any standalone Deskflow instance before starting sharing.

## 2. Grant Required Permissions

### macOS
- Open **System Settings → Privacy & Security → Accessibility** and enable **Deskflow DDC**.
- Switch back to the Deskflow DDC window — permission status refreshes automatically.

### Windows
- Allow private/LAN network access when prompted by Windows Defender Firewall.
- To control the lock screen and UAC prompts on a Windows Client, install the optional Windows Background Service under **Sharing Settings**.

## 3. Pair Both Computers

Make sure both machines are on the same LAN:

1. **Host (Keyboard & Mouse connected here)**: Choose **Connected to this computer**, save, and click **Wait for Connection**. A **6-digit pairing code** (valid for 3 minutes, refreshable anytime) appears automatically.
2. **Client (Receiving control)**: Choose **Connected to another computer**, click **Find Devices** (or enter hostname/IP manually), enter the **6-digit code** (legacy `SB1-` keys are also supported), and click **Pair & Start Sharing**.

Once verified, the Host automatically provisions a 256-bit long-term encryption key stored in your OS keychain / Credential Manager for seamless future reconnects.

## 4. Configure Display Switching

Open **Display & Input**:

1. Click **Scan Displays** and pick your shared external monitor.
2. Click **Detect Protocol** — if your monitor reports MCCS Capabilities, clickable **Set Local / Set Peer** chips appear automatically.
3. Save the mapping and visually verify both switch directions.

> If **Detect Protocol** cannot read a local input source, a guidance card appears right below with one-click buttons to switch to **Auto Switch (Signal Fallback)** (auto-selecting your external output if only one is available) or **Peer DDC Proxy** — see [Display Switching & Hybrid Mode](/en/guide/display-switching).

## 5. Default Hotkeys

| Hotkey | Action |
| --- | --- |
| `Ctrl + Alt + F10` (customizable) | Switch monitor input and keyboard/mouse together |
| `Ctrl + Alt + Esc` | Emergency return input to Host |
| `Ctrl + Alt + Shift + L` | Lock Windows Client screen |

> On macOS, `Alt` corresponds to `Option`.
