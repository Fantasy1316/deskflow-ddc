---
title: Frequently Asked Questions (FAQ)
description: Common questions about Deskflow DDC — Apple Studio Display, DDC/CI vs Signal Switch hybrid mode, Intel Mac support, Windows lock screen control, and LAN encryption.
---

# Frequently Asked Questions (FAQ)

Answers to the most common questions about Deskflow DDC. For step-by-step error recovery, see [Troubleshooting](/en/guide/troubleshooting).

---

## Hardware & Monitors

### Q: Does Deskflow DDC work with Apple Studio Display or Pro Display XDR?
**No for input switching.** Both displays only have a single Thunderbolt video input, so they cannot switch between two hosts. (You can still use Deskflow DDC for input sharing, clipboard sync, and file transfer, or switch inputs on another multi-input monitor.)

### Q: My monitor can read the current input value, so why doesn't switching work?
Three common reasons:
1. **Firmware blocks DDC writes**: Some monitors allow reading VCP `0x60` but reject write commands. Click **Detect Protocol** to inspect its Capabilities string.
2. **Active-input-only DDC**: Some monitors only accept DDC commands from whichever computer is currently displayed.
3. **Cable or dock filtering**: USB-C hubs and passive adapters often strip I²C packets. Try a direct DP / HDMI / USB-C-to-DP cable, or switch that side to **Signal Switch**.

### Q: What if reading the current input fails — can DDC switching still work?
**Often yes.** Many monitors do not support reading `0x60` but still honor write commands. Enter the port codes manually (e.g. DP1=`15`, HDMI1=`17`, USB-C=`27`) and visually test both directions in **Display & Input**.

### Q: One computer switches fine via DDC, but the other cannot switch back. What should I do?
You have two built-in options depending on your monitor firmware:
1. **Peer DDC Proxy (Recommended first)**: On the non-DDC computer, choose **Peer DDC Proxy** (no local display setup needed). Once connected over LAN, both switch directions are delegated to the DDC-capable peer — faster switching with no window rearrangement.
2. **Hybrid Mode (Signal Switch fallback)**: If your monitor ignores DDC commands on inactive ports or bounces back, switch the non-DDC side to **Signal Switch** (Deskflow DDC also offers a one-click revert banner on the Dashboard and remembers your preference per peer).

### Q: Does Intel Mac support DDC Capabilities probing and Signal Switch signal fallback?
**Yes.** Both Apple Silicon and Intel Macs (macOS 14+) include native DDC/CI, MCCS `0xF3` Capabilities probing, and Signal Switch signal fallback with no BetterDisplay required.

---

## Features & Usage

### Q: How is Deskflow DDC different from upstream Deskflow / Barrier / Synergy?
Upstream Deskflow shares your keyboard, mouse, and clipboard, but does **not** switch monitor inputs. Deskflow DDC bundles Deskflow 1.27.0 offline and coordinates monitor switching (DDC/CI & Signal Switch), encrypted LAN file transfer, clipboard file copy/paste, and cross-OS modifier remapping in one app.

### Q: Do I have to install Deskflow DDC on both computers?
- **Full Sharing mode** (display + input + clipboard + file transfer): **Yes**, install on both computers.
- **Display Only mode**: **No** — install on one computer to switch monitor inputs via hotkey (great for PC + game console or locked-down work laptops).

### Q: Why can't I control the Windows lock screen or UAC prompts?
Windows isolates the Secure Desktop from normal user processes. On a Windows Client, install the optional **Windows Background Service** in **Sharing Settings** and enable **Allow Secure Desktop control**.

### Q: Why doesn't my mouse cross the screen edge?
Edge crossing defaults to **Off** on fresh installs. Stop sharing on the Host, open **Sharing Settings → Screen Layout**, place the two screens relative to each other, save, and restart sharing.

### Q: My Windows PC has no speakers or headphones — can it still forward audio to my Mac?
**Yes, as long as Windows has at least one active playback endpoint** (otherwise Windows does not render audio and WASAPI Loopback fails with `0x80070490`). Press `Win + R` → `mmsys.cpl` to see if you can enable onboard **Realtek Digital Output**; if only unplugged speakers appear, install the free ~1 MB **[VB-CABLE](https://vb-audio.com/Cable/)** driver and set `CABLE Input` as your default playback device. See [Audio Troubleshooting](/en/guide/troubleshooting#_3-cross-device-audio-receiving-or-sending-fails-no-output-device-on-windows) for step-by-step instructions.

---

## Security & Updates

### Q: Is the 6-digit short pairing code secure?
**Yes.** The 6-digit code is strictly ephemeral for initial pairing (3-minute TTL, auto-invalidated and regenerated after 5 consecutive wrong attempts, using 10,000-round SHA-256 key stretching with mutual AES-256-GCM verification). Once verified, the Host automatically provisions a full **256-bit long-term key (`SB1-`)** stored in each OS keychain/Credential Manager for all subsequent sessions.

### Q: Do my keystrokes, clipboard, or files go through any cloud server?
**Never.** Everything runs strictly peer-to-peer over your local network. The control channel uses 256-bit pre-shared keys with AES-256-GCM encryption, and the input engine verifies pinned TLS fingerprints.

### Q: Do exported diagnostic logs leak pairing codes or clipboard contents?
**No.** Pairing keys and TLS private keys are automatically redacted, and keystrokes or clipboard payloads are never logged.

### Q: How do I update to a new version?
Open **About → Check for Updates** to download, verify the signature, and install in-app automatically (or download manually from [GitHub Releases](https://github.com/Fantasy1316/deskflow-ddc/releases/latest)).
