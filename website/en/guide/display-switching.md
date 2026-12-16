---
title: Display Switching & Hybrid Mode
description: Learn how Deskflow DDC switches monitor inputs using DDC/CI (VCP 0x60 / 0xF4), MCCS Capabilities probing, Auto Switch signal fallback, and Hybrid Mode.
---

# Display Switching & Hybrid Mode

Monitor DDC/CI behavior varies widely across brands, cables, and docks. Deskflow DDC supports three switching methods and lets **each computer choose independently** across pure DDC, Peer DDC Proxy, and Hybrid Mode.

## Method 1: DDC/CI Input Switching (Default)

Sends VCP commands directly over the video cable (I²C):

- **Standard Protocol (VCP `0x60`)**: Supported by most Dell, BenQ, HP, Lenovo, ASUS, and MSI displays.
- **Compatible Protocol (VCP `0xF4` / `input-alt`)**: Required by select LG monitors on macOS.
- **Capabilities Probing**: On macOS (Apple Silicon & Intel), Windows, and Linux, clicking **Detect Protocol** queries the monitor's firmware capabilities string (`vcp(60(...))`) and presents clickable input chips — or warns you immediately if `0x60` is absent.

### Common Standard Input Codes

| Port | Decimal | Hex |
| --- | --- | --- |
| DisplayPort 1 / 2 | `15` / `16` | `0x0F` / `0x10` |
| HDMI 1 / 2 | `17` / `18` | `0x11` / `0x12` |
| USB-C / DP Alt Mode | `27` (or `15` / `16` / `26`) | `0x1B` |

## Method 2: Peer DDC Proxy (Delegate to Peer)

When Computer A supports DDC/CI cleanly but Computer B cannot send DDC (for example, over a Mac HDMI port, USB-C dock, or restricted driver), select **Peer DDC Proxy** on Computer B:

- **How it works**: Computer B skips local monitor setup completely. Once connected over LAN, both switch directions (A → B and B → A) and input-source reads are routed to Computer A.
- **Benefits**: Faster switching with no display disconnect or window rearrangement.
- **Guided Upgrade & One-Click Revert**:
  - If Computer B connects using **Auto Switch** and detects that Computer A already has DDC/CI configured, the Dashboard offers a non-blocking **Switch & Reconnect** banner to upgrade to Peer DDC Proxy in one click.
  - If your monitor ignores DDC commands on an inactive port or bounces back to the previous input, Deskflow DDC detects it and offers a one-click **Revert to Auto Switch** button (remembering your preference per peer so it never nags again).
- **Requirements**: Full Sharing mode only; requires the peer to use DDC/CI and a monitor that accepts DDC on inactive inputs (disabling `DP Deep Sleep` in the monitor OSD often helps).

## Method 3: Auto Switch (Signal Fallback)

When a port, dock, or monitor firmware ignores DDC writes, use **Auto Switch (Signal Fallback)**:

- **How it works**: Ensures the target computer's display output is active, moves input focus, and soft-disconnects the previous computer's external output so the monitor's built-in **Auto Input Switch** jumps automatically.
- **Requirements**:
  1. Enable **Auto Input Switch** in your monitor's OSD menu.
  2. Keep a second active screen (such as a MacBook built-in display) enabled; mirrored mode is unsupported.
  3. Supported on **macOS (Apple Silicon & Intel)** and **Windows 10/11**.

## Hybrid Switching (DDC on One Side + Auto Switch on the Other)

A very common setup is one-way DDC failure (for example, Windows DP switches cleanly via DDC, while a Mac's built-in HDMI port blocks DDC).

Simply keep **DDC/CI** on the side that works and select **Auto Switch (Signal Fallback)** on the other — Deskflow DDC coordinates both sides automatically.
