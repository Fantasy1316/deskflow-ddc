# Troubleshooting

## 1. Monitor Not Found or DDC Commands Ignored

- Confirm **DDC/CI** is enabled in your monitor's OSD menu.
- Prefer direct DP / HDMI or USB-C-to-DP cables — many USB-C hubs and adapters strip I²C/DDC traffic.
- Quit conflicting DDC tools (Monitorian, Twinkle Tray, BetterDisplay, MonitorControl, or vendor utilities).
- If one computer's port blocks DDC hardware-wise, switch just that side to **Signal Switch**.

## 2. Cursor Cannot Cross Screen Edge

- On the Host, open **Sharing Settings → Screen Layout** and verify the layout side is not set to **Off**, then save and restart sharing.
- In manual video mode without an independent second screen on the target, edge crossing is intentionally blocked when the shared monitor is showing the local computer — switch video with your hotkey first.

## 3. Cross-Device Audio Receiving or Sending Fails (No Output Device on Windows)

### Case A: Windows reports "No enabled audio output device detected" or `0x80070490`

Windows native system audio capture (**WASAPI Loopback**) requires at least one **active playback (render) endpoint**. If your Windows desktop has no speakers or headphones plugged in and your monitor has no built-in audio (the taskbar speaker icon shows no output device), the Windows audio engine does not render audio, so WASAPI Loopback cannot capture or play back sound.

Pick any of the following quick fixes:

1. **Check for an onboard digital output (no install needed):**
   - Press `Win + R`, run `mmsys.cpl`, open the **Playback** tab, and right-click empty space to enable **Show Disabled Devices**.
   - If **Realtek Digital Output (S/PDIF)** or **Steam Streaming Speakers** appears, right-click to **Enable** it and set it as default (no physical cable required).
   - If **Realtek Audio Console** is available, enabling **Disable front panel jack detection** also keeps the onboard speaker endpoint active.
2. **Install a lightweight free virtual audio sink (recommended for speakerless PCs):**
   - Download **[VB-CABLE](https://vb-audio.com/Cable/)** (~1 MB), extract it, right-click `VBCABLE_Setup_x64.exe` → **Run as administrator** → **Install Driver**.
   - Set the newly added **CABLE Input** as your Windows default playback device in `mmsys.cpl`, then click **Receive Peer Audio** on your Mac.
3. **Physical dummy plug:** plug a spare 3.5 mm audio adapter or inexpensive USB audio dongle into the PC so the onboard audio jack stays active.

### Case B: macOS cannot send local audio

- **OS requirement:** capturing system audio on macOS uses Core Audio Process Tap, which requires **macOS 14.2 or later** (older macOS 14.x can still **receive** audio from Windows).
- **Permission:** grant **System Settings → Privacy & Security → Screen & System Audio Recording → System Audio Recording Only** for Deskflow DDC when prompted.

### Case C: Shows "Receiving" with no sound

- Verify audio is playing on the sender and the volume slider in Control Center is not muted or at `0%`.
- Audio uses a dedicated encrypted LAN UDP channel — ensure Windows Firewall allows Deskflow DDC over your private LAN.

## 4. Resetting Local Configuration

Quit Deskflow DDC completely on both machines (including the tray icon), then remove the app data directory:

- **macOS**:
  ```bash
  rm -rf ~/Library/Application\ Support/app.deskflow-ddc.preview
  ```
- **Windows (PowerShell)**:
  ```powershell
  Remove-Item -Recurse -Force "$env:APPDATA\app.deskflow-ddc.preview" -ErrorAction SilentlyContinue
  ```

## 5. Reporting Issues

Open **Activity Log → Export Diagnostic Logs** on both machines (pairing keys and private certificates are automatically redacted) and attach them when opening a [GitHub Issue](https://github.com/Fantasy1316/deskflow-ddc/issues).
