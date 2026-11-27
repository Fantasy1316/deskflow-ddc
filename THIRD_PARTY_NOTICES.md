# Third-party notices

## m1ddc

The Apple Silicon DDC helper is built from [waydabber/m1ddc](https://github.com/waydabber/m1ddc), under the MIT license. Source, license and exact revision are included in `resources/vendor/m1ddc/`. The binary is built locally. Deskflow DDC patches the upstream read conversion to use 16-bit lengths and validates Get VCP response headers, feature code, status and checksum before displaying a value; `headers/ddc_reply.h` is a local addition. The upstream `LICENSE` is distributed next to the helper in packaged applications.

## Intel DDC reference

The Intel Mac helper (`native/mac-intel-ddc.m` and `.h`) uses IOKit/I2C and was informed by [MonitorControl's IntelDDC.swift](https://github.com/MonitorControl/MonitorControl/blob/7cfe64500d19cbbcbf82121a91c826f658a403bd/MonitorControl/Support/IntelDDC.swift), under the MIT license. Credit: MonitorControl, @JoniVR, @theOneyouseek, @waydabber and others, with the original IntelDDC reference by @reitermarkus. Its MIT notice and reference revision are distributed in `resources/vendor/intel-ddc/`. MonitorControl does not need to be installed.

## Deskflow

[Deskflow](https://github.com/deskflow/deskflow) 1.27.0 is bundled as a separate `deskflow-core` process, not linked into the Rust application. Windows receivers, including the secure-desktop service, use the unmodified official runtime verified with a pinned SHA-256 digest. Windows providers use a separately built core and Qt dependencies in `runtime/provider/`; it adds logical visible-panel edge entry, primary-entry mapping, timestamped hook motion and a fixed low-level capture anchor that avoids repeated cursor warps. macOS compiles the pinned source with local patches for logical edge entry, primary cursor entry, cursor capture ordering, unchanged-option reloads and transport diagnostics. The patch headers and build scripts are shipped in `resources/deskflow/ddc-patches/`. Experimental Ubuntu builds compile the unmodified pinned source on the target Ubuntu baseline. The corresponding upstream source at commit `081f6478e654a112168879e67a41ce7d7e4ae3af` and license texts are shipped in `resources/deskflow/` inside each application. This project is independent of the Deskflow maintainers.

Deskflow uses GPL-2.0-only WITH LicenseRef-OpenSSL-Exception. Its Qt, OpenSSL, Microsoft runtime and other dependencies retain their respective licenses. Windows preserves the complete upstream receiver runtime directory, including DLLs and provided notices. Its provider dynamically links Qt 6.8.3 and uses OpenSSL from the upstream pinned vcpkg baseline; source archives and license texts accompany that build. macOS dynamically links Qt 6.8.3 and statically links OpenSSL 3.5.9; their exact source archives and license texts are bundled with the engine. Qt libraries can be replaced in the private engine cache. See the bundled source archives and `resources/deskflow/licenses/` for notices. Original MIT application code does not replace third-party licenses.

## Ubuntu runtime

Ubuntu uses system `ddcutil` (GPL-2.0-or-later) to send DDC/CI commands as a separate process; it is installed by the package manager, not embedded into the Rust executable. The X11 input bridge is original MIT code using the system Xlib, RandR and XTest libraries.

The Linux engine preparation script builds libei 1.3.0 and libportal 0.9.1 from SHA-256 pinned upstream archives and bundles their shared libraries, corresponding source archives and license files. Qt 6.8.3 is dynamically linked; the corresponding qtbase source archive and license texts are shipped alongside the runtime. Distribution-provided libraries are installed as Debian dependencies. Linux uses WebKitGTK for its WebView and Secret Service for persistent pairing credentials.

## Rust and Tauri dependencies

Tauri 2, its plugins, Tokio, serde, mdns-sd, keyring, rcgen and cryptographic crates retain their upstream licenses. `src-tauri/Cargo.lock` records exact versions. The system WebView is WKWebView on macOS and Microsoft Edge WebView2 on Windows. WebView2 may require installation on Windows machines where it is absent.

## JavaScript dependencies

Vue, @tauri-apps/api, Vite, TypeScript, zod and the Lucide icon package retain their upstream licenses. `pnpm-lock.yaml` records exact dependency versions. The Tauri application ships compiled frontend assets and uses the system WebView; it does not ship an Electron/Chromium runtime. Original application code is licensed under the MIT license; see `LICENSE`. Third-party licenses are not replaced by the project license.
