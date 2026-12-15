# Troubleshooting

## 1. Monitor Not Found or DDC Commands Ignored

- Confirm **DDC/CI** is enabled in your monitor's OSD menu.
- Prefer direct DP / HDMI or USB-C-to-DP cables — many USB-C hubs and adapters strip I²C/DDC traffic.
- Quit conflicting DDC tools (Monitorian, Twinkle Tray, BetterDisplay, MonitorControl, or vendor utilities).
- If one computer's port blocks DDC hardware-wise, switch just that side to **Auto Switch (Signal Fallback)**.

## 2. Cursor Cannot Cross Screen Edge

- On the Host, open **Sharing Settings → Screen Layout** and verify the layout side is not set to **Off**, then save and restart sharing.
- In manual video mode without an independent second screen on the target, edge crossing is intentionally blocked when the shared monitor is showing the local computer — switch video with your hotkey first.

## 3. Resetting Local Configuration

Quit Deskflow DDC completely on both machines (including the tray icon), then remove the app data directory:

- **macOS**:
  ```bash
  rm -rf ~/Library/Application\ Support/app.deskflow-ddc.preview
  ```
- **Windows (PowerShell)**:
  ```powershell
  Remove-Item -Recurse -Force "$env:APPDATA\app.deskflow-ddc.preview" -ErrorAction SilentlyContinue
  ```

## 4. Reporting Issues

Open **Activity Log → Export Diagnostic Logs** on both machines (pairing keys and private certificates are automatically redacted) and attach them when opening a [GitHub Issue](https://github.com/Fantasy1316/deskflow-ddc/issues).
