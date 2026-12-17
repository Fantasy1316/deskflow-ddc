---
title: Monitor Compatibility List
description: Community-verified monitor DDC/CI VCP input codes, brand OSD tips, and Signal Switch hybrid mode notes for Deskflow DDC.
---

# Monitor Compatibility List

Community-verified monitor DDC/CI input codes and Signal Switch signal fallback notes.

> Want to add your monitor? [Submit a Monitor Compatibility Report](https://github.com/Fantasy1316/deskflow-ddc/issues/new?template=monitor-compatibility.yml) on GitHub!

## Verified Monitors

| Brand & Model | Protocol | Verified Input Values | Notes |
| --- | --- | --- | --- |
| **Lenovo T2224r** | Standard (`0x60`) | `1` / `3` | Verified on macOS Apple Silicon + Windows; reports `vcp(60(01 03))` via Capabilities probe |
| **Dell UltraSharp (U2720Q / U2723QE / U3223QE)** | Standard (`0x60`) | DP: `15`, HDMI: `17`, USB-C: `27` | Enable DDC/CI in OSD; turn off Auto Select if using DDC |
| **LG UltraFine / UltraGear (27UP850 / 27GP950)** | Standard (`0x60`) or `input-alt` (`0xF4`) | Standard: `15`/`17`/`18`; `input-alt`: `208`/`144`/`145` | Some LG models require `input-alt` on macOS; use Hybrid Mode if one side fails |
| **Apple Studio Display / Pro Display XDR** | Not applicable | — | Single Thunderbolt input only; cannot switch between two hosts |

## Tips by Platform

- **macOS (Apple Silicon & Intel)**: Prefer direct USB-C-to-DP or Thunderbolt cables; some built-in HDMI ports and docks block DDC. Use **Hybrid Mode** (Signal Switch on Mac + DDC on Windows) if needed.
- **Windows 10/11**: Click **Detect Protocol** in **Display & Input** to read firmware-declared `vcp(60(...))` inputs directly.
- **Ubuntu 24.04 (X11)**: Ensure `ddcutil` is installed and your user belongs to the `i2c` group.
