use crate::{
    model::Config,
    runtime::{Runtime, Snapshot},
};
use anyhow::{ensure, Result};
use serde::Deserialize;
use serde_json::json;
use std::{
    sync::{
        atomic::{AtomicBool, AtomicU8, Ordering},
        Arc,
    },
    time::Duration,
};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    Emitter, Manager,
};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_opener::OpenerExt;
mod clipboard_notice;
mod display_source;
mod updater;
mod file_drop;
mod file_send;
mod files;
mod startup;

#[derive(Default)]
struct ExitState(AtomicU8);
impl ExitState {
    fn begin(&self) -> bool {
        self.0
            .compare_exchange(0, 1, Ordering::AcqRel, Ordering::Acquire)
            .is_ok()
    }
    fn requested(&self) -> bool {
        self.0.load(Ordering::Acquire) != 0
    }
    fn ready(&self) -> bool {
        self.0.load(Ordering::Acquire) == 2
    }
    fn complete(&self) {
        self.0.store(2, Ordering::Release);
    }
    fn retry(&self) {
        self.0.store(0, Ordering::Release);
    }
}

#[cfg(target_os = "macos")]
static DOCK_QUIT_APP: std::sync::OnceLock<tauri::AppHandle> = std::sync::OnceLock::new();

#[cfg(target_os = "macos")]
fn install_dock_quit(app: &tauri::AppHandle) -> Result<()> {
    unsafe extern "C" {
        fn sb_install_quit_handler(callback: extern "C" fn()) -> bool;
    }
    extern "C" fn request() {
        if let Some(app) = DOCK_QUIT_APP.get() {
            if app.state::<ExitState>().ready() {
                finish_quit(app, true);
            } else {
                quit_from(app, "macosTermination");
            }
        }
    }
    ensure!(DOCK_QUIT_APP.set(app.clone()).is_ok(), "退出处理器已注册");
    ensure!(
        unsafe { sb_install_quit_handler(request) },
        "无法注册程序坞退出保护"
    );
    Ok(())
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", deny_unknown_fields)]
pub enum Action {
    SaveStartup {
        settings: crate::startup::Preferences,
    },
    CheckStartup {},
    Save {
        config: Config,
    },
    Start {
        #[serde(rename = "pairingCode")]
        pairing_code: Option<String>,
    },
    Switch {
        target: String,
    },
    ConfirmDisplaySource {
        target: String,
    },
    DetectDisplaySource {},
    TestInput {
        value: u16,
    },
    DetectDdc {
        #[serde(rename = "displayId")]
        display_id: String,
    },
    RememberDdcProfile {},
    CheckOutput {},
    RestoreOutput {
        token: uuid::Uuid,
    },
    LockPeer {},
    AudioStartReceive {},
    AudioStartSend {},
    AudioStop {},
    AudioSetVolume {
        volume: u8,
    },
    AudioSetMuted {
        muted: bool,
    },
    InstallWindowsService {},
    RemoveWindowsService {},
    CheckWindowsService {},
    Scan {},
    ScanDisplays {
        method: crate::model::DisplayMethod,
    },
    EmergencyStop {},
    Stop {},
    ChooseDeskflow {},
    UseBundledEngine {},
    RotatePairing {},
    RefreshShortPairing {},
    CopyPairing {},
    CopyShortPairing {},
    OpenAccessibility {},
    CheckAccessibility {},
    OpenDataFolder {},
    ExportDiagnostics {},
    OpenLogFolder {},
    Discover {},
    ImportLegacyConfig {},
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RendererError {
    source: String,
    message: String,
    stack: Option<String>,
}
fn sender(window: &tauri::WebviewWindow) -> Result<()> {
    sender_label(window, "main")
}
fn sender_label(window: &tauri::WebviewWindow, label: &str) -> Result<()> {
    ensure!(window.label() == label, "不允许的窗口");
    let url = window.url()?;
    ensure!(trusted_url(&url), "不允许的页面来源");
    Ok(())
}
fn trusted_url(url: &tauri::Url) -> bool {
    url.scheme() == "tauri"
        || url.host_str() == Some("tauri.localhost")
        || tauri::is_dev()
            && url.scheme() == "http"
            && url.host_str() == Some("127.0.0.1")
            && url.port() == Some(5174)
}
#[tauri::command]
async fn snapshot(
    window: tauri::WebviewWindow,
    runtime: tauri::State<'_, Arc<Runtime>>,
) -> Result<Snapshot, String> {
    sender(&window).map_err(|e| e.to_string())?;
    Ok(runtime.snapshot().await)
}
#[tauri::command]
async fn act(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    runtime: tauri::State<'_, Arc<Runtime>>,
    action: Action,
) -> Result<(), String> {
    sender(&window).map_err(|e| e.to_string())?;
    if matches!(action, Action::EmergencyStop {}) {
        return runtime.emergency_stop().await.map_err(|e| format!("{e:#}"));
    }
    if matches!(action, Action::Stop {}) {
        runtime.interrupt_switch_wait();
    }
    let _action = if matches!(
        action,
        Action::Switch { .. }
            | Action::TestInput { .. }
            | Action::ConfirmDisplaySource { .. }
            | Action::DetectDisplaySource {}
    ) {
        runtime
            .ensure_switch_available()
            .map_err(|e| e.to_string())?;
        runtime
            .actions
            .try_lock()
            .map_err(|_| "正在处理其他操作，请稍候再切换".to_owned())?
    } else {
        runtime.actions.lock().await
    };
    if runtime.snapshot().await.emergency_stopping {
        return Err("正在停止共享并恢复输出".into());
    }
    let result = dispatch(&app, &runtime, action).await;
    if let Err(e) = &result {
        if !runtime.snapshot().await.emergency_stopping {
            runtime.log("error", &format!("{e:#}")).await;
        }
    }
    result.map_err(|e| format!("{e:#}"))
}
async fn pick(app: &tauri::AppHandle, save: bool) -> Result<Option<std::path::PathBuf>> {
    let app = app.clone();
    let file = tauri::async_runtime::spawn_blocking(move || {
        let dialog = app.dialog().file().add_filter("JSON", &["json"]);
        if save {
            dialog
                .set_file_name(format!(
                    "deskflow-ddc-{}-{}.json",
                    crate::model::platform(),
                    chrono::Utc::now().format("%Y-%m-%dT%H-%M-%SZ")
                ))
                .blocking_save_file()
        } else {
            dialog.blocking_pick_file()
        }
    })
    .await?;
    file.map(|p| p.into_path().map_err(anyhow::Error::from))
        .transpose()
}
async fn dispatch(app: &tauri::AppHandle, runtime: &Arc<Runtime>, action: Action) -> Result<()> {
    match action {
        Action::SaveStartup { settings } => startup::save(app, runtime, settings).await,
        Action::CheckStartup {} => startup::refresh(app, runtime).await,
        Action::Save { config } => runtime.save(config).await,
        Action::Start { pairing_code } => runtime.start(pairing_code).await,
        Action::Switch { target } => {
            ensure!(["local", "peer"].contains(&target.as_str()), "切换目标无效");
            runtime.switch_to(target == "local").await
        }
        Action::TestInput { value } => runtime.test_input(value).await,
        Action::DetectDdc { display_id } => runtime.detect_ddc(display_id).await,
        Action::RememberDdcProfile {} => runtime.remember_ddc_profile().await,
        Action::ConfirmDisplaySource { target } => {
            ensure!(target == "local" || target == "peer", "无效的画面来源");
            runtime.confirm_display_source(target == "local").await
        }
        Action::DetectDisplaySource {} => runtime.detect_display_source().await,
        Action::CheckOutput {} => runtime.check_output().await,
        Action::RestoreOutput { token } => {
            runtime
                .restore_output(crate::runtime::OutputRestoreRequest { token })
                .await
        }
        Action::LockPeer {} => runtime.lock_peer().await,
        Action::AudioStartReceive {} => runtime.audio_start_receive().await,
        Action::AudioStartSend {} => runtime.audio_start_send().await,
        Action::AudioStop {} => runtime.audio_stop().await,
        Action::AudioSetVolume { volume } => runtime.audio_set_volume(volume).await,
        Action::AudioSetMuted { muted } => runtime.audio_set_muted(muted).await,
        Action::InstallWindowsService {} => runtime.manage_windows_service(false).await,
        Action::RemoveWindowsService {} => runtime.manage_windows_service(true).await,
        Action::CheckWindowsService {} => runtime.refresh_windows_service().await,
        Action::Scan {} => runtime.scan().await,
        Action::ScanDisplays { method } => runtime.scan_displays(method).await,
        Action::EmergencyStop {} => anyhow::bail!("紧急恢复必须走独立操作通道"),
        Action::Stop {} => runtime.stop().await,
        Action::Discover {} => runtime.discover().await,
        Action::CheckAccessibility {} => runtime.check_accessibility().await,
        Action::RotatePairing {} => runtime.rotate_pairing().await,
        Action::RefreshShortPairing {} => runtime.refresh_short_pairing().await,
        Action::CopyPairing {} => {
            app.clipboard()
                .write_text(runtime.snapshot().await.pairing_code)?;
            Ok(())
        }
        Action::CopyShortPairing {} => {
            if let Some(pin) = runtime.snapshot().await.short_pairing_code {
                app.clipboard().write_text(pin)?;
            }
            Ok(())
        }
        Action::UseBundledEngine {} => {
            let mut c = runtime.snapshot().await.config;
            c.deskflow_path.clear();
            runtime.save(c).await
        }
        Action::ChooseDeskflow {} => {
            ensure!(!runtime.snapshot().await.running, "请先停止共享");
            let app = app.clone();
            let file = tauri::async_runtime::spawn_blocking(move || {
                app.dialog()
                    .file()
                    .set_title("选择 Deskflow 1.27.0 deskflow-core（高级选项）")
                    .blocking_pick_file()
            })
            .await?;
            if let Some(file) = file {
                let mut c = runtime.snapshot().await.config;
                c.deskflow_path = file.into_path()?.to_string_lossy().into();
                runtime.save(c).await?;
            }
            Ok(())
        }
        Action::ImportLegacyConfig {} => {
            ensure!(!runtime.snapshot().await.running, "请先停止共享");
            if let Some(file) = pick(app, false).await? {
                runtime.import_config(file).await?;
            }
            Ok(())
        }
        Action::ExportDiagnostics {} => {
            if let Some(file) = pick(app, true).await? {
                crate::store::atomic_write(
                    &file,
                    &serde_json::to_vec_pretty(&runtime.export().await?)?,
                )?;
                runtime
                    .log("success", "诊断日志已导出（不包含配对码或证书私钥）")
                    .await;
            }
            Ok(())
        }
        Action::OpenDataFolder {} | Action::OpenLogFolder {} => {
            let path = runtime.data_directory().await;
            let path = if matches!(action, Action::OpenLogFolder {}) {
                path.join("logs")
            } else {
                path
            };
            app.opener()
                .open_path(path.to_string_lossy().to_string(), None::<&str>)?;
            Ok(())
        }
        Action::OpenAccessibility {} => {
            #[cfg(target_os = "macos")]
            app.opener().open_url(
                "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
                None::<&str>,
            )?;
            runtime.check_accessibility().await
        }
    }
}
#[tauri::command]
async fn report_error(
    window: tauri::WebviewWindow,
    runtime: tauri::State<'_, Arc<Runtime>>,
    error: RendererError,
) -> Result<(), String> {
    sender(&window).map_err(|e| e.to_string())?;
    if !["window.error", "window.unhandledrejection", "vue"].contains(&error.source.as_str())
        || error.message.len() > 32768
        || error.stack.as_ref().is_some_and(|s| s.len() > 65536)
    {
        return Err("界面错误数据无效".into());
    }
    runtime
        .trace(
            "renderer.error",
            json!({"source":error.source,"message":error.message,"stack":error.stack}),
        )
        .await;
    Ok(())
}
#[tauri::command]
async fn set_locale(
    app: tauri::AppHandle,
    runtime: tauri::State<'_, Arc<Runtime>>,
    locale: String,
) -> Result<(), String> {
    crate::i18n::set_locale(&locale);
    let snap = runtime.snapshot().await;
    if let Some(controls) = app.try_state::<TrayControls>() {
        controls.sync(&snap);
    }
    sync_tray_tooltip(&app, &snap);
    clipboard_notice::refresh_locale(&app, &runtime);
    Ok(())
}
fn show(app: &tauri::AppHandle) {
    display_source::close(app);
    file_send::hide(app);
    if let Some(window) = app.get_webview_window("main") {
        #[cfg(target_os = "macos")]
        let _ = app.set_activation_policy(tauri::ActivationPolicy::Regular);
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}
fn sync_tray_tooltip(app: &tauri::AppHandle, snapshot: &Snapshot) {
    use crate::i18n::pick;
    if let Some(tray) = app.tray_by_id("main-tray") {
        let status = if snapshot.local_output_recovery_pending {
            pick("本机显示输出待恢复", "Local display recovery pending")
        } else if snapshot.needs_signal_source_confirmation() {
            pick("请确认当前画面", "Confirm active display")
        } else if snapshot.engine == "ready" {
            pick("共享中", "Sharing")
        } else if snapshot.running {
            pick("等待连接", "Waiting for peer")
        } else if snapshot.last_error.is_some() {
            pick("需要处理", "Attention needed")
        } else {
            pick("已停止", "Stopped")
        };
        let suffix = app
            .try_state::<Arc<Runtime>>()
            .and_then(|rt| clipboard_notice::tooltip_suffix(&rt))
            .or_else(|| file_send::tooltip_suffix(app).map(str::to_owned))
            .map(|s| format!(" · {s}"))
            .unwrap_or_default();
        let _ = tray.set_tooltip(Some(format!("Deskflow DDC · {status}{suffix}")));
    }
}
#[derive(Clone)]
struct TrayControls {
    show: MenuItem<tauri::Wry>,
    send_files: Option<MenuItem<tauri::Wry>>,
    confirm_source: MenuItem<tauri::Wry>,
    cancel_clipboard_sync: MenuItem<tauri::Wry>,
    local: MenuItem<tauri::Wry>,
    peer: MenuItem<tauri::Wry>,
    stop: MenuItem<tauri::Wry>,
    restore_local_output: MenuItem<tauri::Wry>,
    lock: MenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
    busy: Arc<AtomicBool>,
}
impl TrayControls {
    fn sync_clipboard_cancel(&self, syncing: bool) {
        let _ = self.cancel_clipboard_sync.set_enabled(syncing);
    }
    fn sync(&self, state: &Snapshot) {
        use crate::i18n::pick;
        let idle = !self.busy.load(Ordering::Acquire);
        let _ = self.show.set_text(pick("打开主界面", "Open Deskflow DDC"));
        if let Some(item) = &self.send_files {
            let _ = item.set_text(pick("发送文件…", "Send Files…"));
        }
        let _ = self
            .confirm_source
            .set_text(pick("确认当前画面…", "Confirm Active Display…"));
        let _ = self
            .cancel_clipboard_sync
            .set_text(pick("取消剪贴板文件同步", "Cancel Clipboard File Sync"));
        let _ = self
            .lock
            .set_text(pick("锁定 Windows 接收端", "Lock Windows Receiver"));
        let _ = self.quit.set_text(pick("退出", "Quit"));
        let _ = self
            .confirm_source
            .set_enabled(idle && state.can_confirm_signal_source());
        let display_only = state.config.mode == crate::model::OperationMode::DisplayOnly;
        let can_switch = idle
            && state.running
            && !state.switching
            && (display_only
                || (state.connected
                    && state.engine == "ready"
                    && state.display_status != "uncertain"));
        let _ = self.stop.set_text(if display_only {
            pick("停用显示器切换", "Disable Display Switching")
        } else {
            pick("停止共享", "Stop Sharing")
        });
        let _ = self.local.set_text(if display_only {
            pick("切换到本机输入", "Switch to Local Input")
        } else {
            pick("切换到本机", "Switch to This Computer")
        });
        let _ = self.peer.set_text(if display_only {
            pick("切换到另一输入", "Switch to Other Input")
        } else {
            pick("切换到另一台", "Switch to Other Computer")
        });
        let _ = self.local.set_enabled(can_switch);
        let _ = self.peer.set_enabled(can_switch);
        // Stopping interrupts settling; keep it reachable while a switch owns
        // the action lock instead of disabling every tray operation together.
        let _ = self
            .stop
            .set_enabled(state.running && !state.emergency_stopping);
        let _ = self
            .restore_local_output
            .set_enabled(idle && state.local_output_recovery_pending && !state.emergency_stopping);
        let _ = self.restore_local_output.set_text(if state.running {
            pick("停止共享并恢复本机输出", "Stop Sharing & Restore Display")
        } else {
            pick("恢复本机显示输出", "Restore Local Display Output")
        });
        let _ = self.lock.set_enabled(
            idle && state.running
                && state.connected
                && state.engine == "ready"
                && state.config.role == "host"
                && state
                    .peer
                    .as_ref()
                    .is_some_and(|p| p.platform == "win32" && p.lock_control),
        );
    }
}
fn tray_action(id: &str) -> Option<Action> {
    match id {
        "switch-local" => Some(Action::Switch {
            target: "local".into(),
        }),
        "switch-peer" => Some(Action::Switch {
            target: "peer".into(),
        }),
        "stop" => Some(Action::Stop {}),
        // Stop is intentionally idempotent: it retries the retained local
        // guardian without reconnecting or starting the sharing engine.
        "restore-local-output" => Some(Action::Stop {}),
        "lock-peer" => Some(Action::LockPeer {}),
        _ => None,
    }
}
fn sync_clipboard_cancel_item(app: &tauri::AppHandle, syncing: bool) {
    if let Some(controls) = app.try_state::<TrayControls>() {
        controls.sync_clipboard_cancel(syncing);
    }
}
fn handle_menu(app: &tauri::AppHandle, id: &str) {
    match id {
        "show" => show(app),
        "confirm-source" => display_source::open(app),
        "send-files" => file_send::open(app, true),
        "cancel-clipboard-sync" => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                if let Some(rt) = app.try_state::<Arc<Runtime>>() {
                    rt.cancel_clipboard_file_sync().await;
                }
            });
        }
        "quit" => quit(app),
        _ => {
            let Some(action) = tray_action(id) else {
                return;
            };
            let controls = app.state::<TrayControls>().inner().clone();
            if app.state::<ExitState>().requested()
                || (controls.busy.swap(true, Ordering::AcqRel)
                    && !matches!(action, Action::Stop {}))
            {
                return;
            }
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                let runtime = app.state::<Arc<Runtime>>();
                controls.sync(&runtime.snapshot().await);
                if matches!(action, Action::Stop {}) {
                    runtime.interrupt_switch_wait();
                }
                let _action = if matches!(action, Action::Switch { .. }) {
                    let Ok(guard) = runtime.actions.try_lock() else {
                        controls.busy.store(false, Ordering::Release);
                        return;
                    };
                    guard
                } else {
                    runtime.actions.lock().await
                };
                // A quit may have started while this action was queued.
                if !app.state::<ExitState>().requested() {
                    if let Err(e) = dispatch(&app, &runtime, action).await {
                        runtime.log("error", &format!("托盘操作失败：{e}")).await;
                        if runtime.snapshot().await.can_confirm_signal_source() {
                            display_source::open(&app);
                        } else {
                            show(&app);
                        }
                    }
                }
                controls.busy.store(false, Ordering::Release);
                controls.sync(&runtime.snapshot().await);
            });
        }
    }
}
fn quit(app: &tauri::AppHandle) {
    quit_from(app, "applicationMenu");
}
fn finish_quit(app: &tauri::AppHandle, stopped: bool) {
    let handle = app.clone();
    // A Dock/system quit can arrive while menu-initiated cleanup is running.
    // Decide whether to reply to Cocoa on its main thread, after cleanup.
    let _ = app.run_on_main_thread(move || {
        if stopped {
            if let Some(monitor) = handle.try_state::<crate::system_events::native::Monitor>() {
                monitor.stop();
            }
            handle.state::<ExitState>().complete();
        }
        #[cfg(target_os = "macos")]
        let replied = unsafe {
            unsafe extern "C" {
                fn sb_complete_quit(allow: bool) -> bool;
            }
            sb_complete_quit(stopped)
        };
        #[cfg(not(target_os = "macos"))]
        let replied = false;
        if stopped {
            if !replied {
                handle.exit(0);
            }
        } else {
            handle.state::<ExitState>().retry();
            show(&handle);
        }
    });
}
fn quit_from(app: &tauri::AppHandle, source: &'static str) {
    if !app.state::<ExitState>().begin() {
        return;
    }
    display_source::close(app);
    file_send::hide(app);
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let runtime = app.state::<Arc<Runtime>>();
        runtime
            .trace("app.quitRequested", json!({"source":source}))
            .await;
        runtime.interrupt_switch_wait();
        let _action = runtime.actions.lock().await;
        match runtime.stop().await {
            Ok(()) => {
                runtime.transfers.shutdown().await;
                runtime.clipboard.cleanup_cache();
                runtime.shutdown.cancel();
                runtime
                    .trace("app.exitReady", json!({"ownedEngineStopped":true}))
                    .await;
                finish_quit(&app, true);
            }
            Err(e) => {
                runtime
                    .log("error", &format!("退出前停止引擎失败：{e}"))
                    .await;
                finish_quit(&app, false);
            }
        }
    });
}
fn sync_shortcuts(app: tauri::AppHandle, runtime: Arc<Runtime>) {
    tauri::async_runtime::spawn(async move {
        let mut current = String::new();
        let mut delay = Duration::from_secs(1);
        let mut retry = tokio::time::Instant::now();
        let mut wanted_before = String::new();
        let mut interval = tokio::time::interval(Duration::from_millis(250));
        loop {
            tokio::select! {
                _ = runtime.shutdown.cancelled() => break,
                _ = interval.tick() => {}
            }
            let wanted = runtime.shortcut().await.unwrap_or_default();
            if wanted != wanted_before {
                if !current.is_empty() {
                    let _ = app.global_shortcut().unregister(current.as_str());
                    runtime
                        .trace(
                            "shortcut.unregistered",
                            json!({"shortcut":current,"backend":"system"}),
                        )
                        .await;
                    current.clear();
                }
                wanted_before = wanted.clone();
                retry = tokio::time::Instant::now();
                delay = Duration::from_secs(1);
            }
            if wanted.is_empty() || !current.is_empty() || tokio::time::Instant::now() < retry {
                continue;
            }
            let rt = runtime.clone();
            let registration =
                app.global_shortcut()
                    .on_shortcut(wanted.as_str(), move |_, _, event| {
                        if event.state() == ShortcutState::Pressed {
                            let received = std::time::Instant::now();
                            if rt.ensure_switch_available_at(received).is_err() {
                                return;
                            }
                            let rt = rt.clone();
                            tauri::async_runtime::spawn(async move {
                                let s = rt.snapshot().await;
                                let eligible = rt.shortcut().await.is_some();
                                rt.trace("shortcut.pressed", json!({"backend":"system","active":s.active_device_id,"role":s.config.role,"eligible":eligible})).await;
                                if eligible && rt.ensure_switch_available_at(received).is_ok() {
                                    if let Err(e) = rt.toggle().await {
                                        rt.log("error", &e.to_string()).await;
                                    }
                                }
                            });
                        }
                    });
            match registration {
                Ok(()) => {
                    runtime
                        .trace(
                            "shortcut.registered",
                            json!({"shortcut":wanted,"backend":"system"}),
                        )
                        .await;
                    current = wanted;
                    delay = Duration::from_secs(1);
                }
                Err(e) => {
                    if delay == Duration::from_secs(1) {
                        runtime
                            .log("error", &format!("快捷键注册失败，将自动重试：{e}"))
                            .await;
                    }
                    retry = tokio::time::Instant::now() + delay;
                    delay = (delay * 2).min(Duration::from_secs(30));
                }
            }
        }
        if !current.is_empty() {
            let _ = app.global_shortcut().unregister(current.as_str());
        }
    });
}
fn sync_lock_shortcut(app: tauri::AppHandle, runtime: Arc<Runtime>) {
    tauri::async_runtime::spawn(async move {
        let mut current = String::new();
        let mut retry = tokio::time::Instant::now();
        let mut interval = tokio::time::interval(Duration::from_millis(250));
        loop {
            tokio::select! { _ = runtime.shutdown.cancelled() => break, _ = interval.tick() => {} }
            let wanted = runtime.lock_shortcut().await.unwrap_or_default();
            if current != wanted && !current.is_empty() {
                let _ = app.global_shortcut().unregister(current.as_str());
                current.clear();
                retry = tokio::time::Instant::now();
            }
            if !wanted.is_empty() && current.is_empty() && tokio::time::Instant::now() >= retry {
                let rt = runtime.clone();
                match app
                    .global_shortcut()
                    .on_shortcut(wanted.as_str(), move |_, _, event| {
                        if event.state() == ShortcutState::Pressed {
                            let rt = rt.clone();
                            tauri::async_runtime::spawn(async move {
                                if let Err(error) = rt.lock_from_shortcut().await {
                                    rt.log("error", &error.to_string()).await;
                                }
                            });
                        }
                    }) {
                    Ok(()) => current = wanted,
                    Err(error) => {
                        runtime
                            .log("error", &format!("锁屏快捷键注册失败，将自动重试：{error}"))
                            .await;
                        retry = tokio::time::Instant::now() + Duration::from_secs(30);
                    }
                }
            }
        }
        if !current.is_empty() {
            let _ = app.global_shortcut().unregister(current.as_str());
        }
    });
}
pub fn run() {
    crate::i18n::init_system_locale();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if !args.iter().any(|argument| argument == "--autostart") { show(app); }
        }))
        .plugin(tauri_plugin_autostart::Builder::new().app_name("Deskflow DDC").arg("--autostart").build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updater::PendingUpdate::default())
        .invoke_handler(tauri::generate_handler![snapshot, act, report_error, set_locale, updater::check_app_update, updater::install_app_update, files::file_snapshot, files::file_action, file_send::file_send_snapshot, file_send::file_send_action])
        .setup(|app| {
            let resource = if tauri::is_dev() {
                std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources")
            } else {
                app.path().resource_dir()?.join("resources")
            };
            let runtime = match tauri::async_runtime::block_on(Runtime::new(app.path().app_data_dir()?, resource)) {
                Ok(runtime) => runtime,
                Err(error) => {
                    // setup runs on the GUI thread. blocking_show here freezes
                    // GTK before the event loop starts and hides the real error.
                    // No input engine has started; keep only the error dialog
                    // alive until acknowledgement, then exit without cleanup.
                    eprintln!("Deskflow DDC 启动失败：{error:#}");
                    let handle = app.handle().clone();
                    app.dialog().message(format!("无法初始化应用配置或系统凭据：{error:#}\n请保留现有配置，并检查系统密钥环是否已解锁。"))
                        .title("Deskflow DDC 启动失败")
                        .kind(tauri_plugin_dialog::MessageDialogKind::Error)
                        .show(move |_| handle.exit(1));
                    return Ok(());
                }
            };
            app.manage(runtime.clone());
            match crate::system_events::native::Monitor::install(runtime.system_events.clone()) {
                Ok(monitor) => {
                    app.manage(monitor);
                    tauri::async_runtime::block_on(runtime.trace("system.nativeNotifications", json!({"enabled": cfg!(any(target_os = "macos", windows))})));
                },
                Err(error) => tauri::async_runtime::block_on(runtime.log("error", &format!("原生系统通知不可用，将使用轮询兜底：{error:#}"))),
            }
            if let Err(error) = tauri::async_runtime::block_on(runtime.refresh_windows_service()) {
                tauri::async_runtime::block_on(runtime.log("error", &format!("后台服务检测失败，普通共享仍可使用：{error}")));
            }
            app.manage(ExitState::default());
            app.manage(display_source::Reminders::default());
            app.manage(file_drop::FileDrops::default());
            app.manage(file_send::Panel::new(&tauri::async_runtime::block_on(runtime.snapshot())));
            #[cfg(target_os = "macos")]
            install_dock_quit(app.handle())?;
            let show_item = MenuItem::with_id(app, "show", "打开主界面", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出", true, Some("CmdOrCtrl+Q"))?;
            #[cfg(any(target_os = "macos", windows))]
            let send_files_item = Some(MenuItem::with_id(app, "send-files", "发送文件…", true, None::<&str>)?);
            #[cfg(not(any(target_os = "macos", windows)))]
            let send_files_item: Option<MenuItem<tauri::Wry>> = None;
            let controls = TrayControls {
                show: show_item.clone(),
                send_files: send_files_item.clone(),
                confirm_source: MenuItem::with_id(app, "confirm-source", "确认当前画面…", false, None::<&str>)?,
                cancel_clipboard_sync: MenuItem::with_id(
                    app,
                    "cancel-clipboard-sync",
                    "取消剪贴板文件同步",
                    false,
                    None::<&str>,
                )?,
                local: MenuItem::with_id(app, "switch-local", "切换到本机", false, None::<&str>)?,
                peer: MenuItem::with_id(app, "switch-peer", "切换到另一台", false, None::<&str>)?,
                stop: MenuItem::with_id(app, "stop", "停止共享", false, None::<&str>)?,
                restore_local_output: MenuItem::with_id(app, "restore-local-output", "恢复本机显示输出", false, None::<&str>)?,
                lock: MenuItem::with_id(app, "lock-peer", "锁定 Windows 接收端", false, None::<&str>)?,
                quit: quit_item.clone(),
                busy: Arc::new(AtomicBool::new(false)),
            };
            controls.sync(&tauri::async_runtime::block_on(runtime.snapshot()));
            app.manage(controls.clone());
            let menu = Menu::with_items(app, &[
                &show_item,
                &controls.confirm_source,
                &controls.cancel_clipboard_sync,
                &PredefinedMenuItem::separator(app)?,
                &controls.local,
                &controls.peer,
                &controls.lock,
                &controls.stop,
                &controls.restore_local_output,
                &PredefinedMenuItem::separator(app)?,
                &quit_item,
            ])?;
            if let Some(ref send_files_item) = send_files_item {
                menu.insert(send_files_item, 1)?;
            }
            #[cfg(target_os = "macos")]
            {
                use tauri::menu::Submenu;
                let submenu = Submenu::with_items(
                    app,
                    "Deskflow DDC",
                    true,
                    &[&show_item, &quit_item],
                )?;
                // WKWebView routes editing key equivalents through Cocoa's
                // responder chain. Use native items rather than global shortcuts
                // so they operate only on the focused editable control.
                let edit = Submenu::with_items(
                    app,
                    "编辑",
                    true,
                    &[
                        &PredefinedMenuItem::undo(app, Some("撤销"))?,
                        &PredefinedMenuItem::redo(app, Some("重做"))?,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::cut(app, Some("剪切"))?,
                        &PredefinedMenuItem::copy(app, Some("复制"))?,
                        &PredefinedMenuItem::paste(app, Some("粘贴"))?,
                        &PredefinedMenuItem::select_all(app, Some("全选"))?,
                    ],
                )?;
                app.set_menu(Menu::with_items(app, &[&submenu, &edit])?)?;
            }
            #[cfg(target_os = "macos")]
            let icon = tauri::image::Image::from_bytes(include_bytes!(
                "../../resources/icons/trayTemplate@2x.png"
            ))?;
            #[cfg(not(target_os = "macos"))]
            let icon =
                tauri::image::Image::from_bytes(include_bytes!("../../resources/icons/app.png"))?;
            let tray = TrayIconBuilder::with_id("main-tray")
                .icon(icon)
                .icon_as_template(cfg!(target_os = "macos"))
                .tooltip("Deskflow DDC")
                .menu(&menu)
                .show_menu_on_left_click(cfg!(target_os = "linux"))
                .on_tray_icon_event(|tray, event| {
                    if matches!(
                        event,
                        tauri::tray::TrayIconEvent::Click {
                            button: tauri::tray::MouseButton::Left,
                            button_state: tauri::tray::MouseButtonState::Up,
                            ..
                        }
                    ) {
                        show(tray.app_handle());
                    }
                })
                .build(app);
            let has_tray = tray.is_ok();
            if let Err(e) = tray {
                eprintln!("Tray unavailable: {e}");
            }
            if has_tray {
                if let Err(error) = file_send::install(app.handle()) {
                    tauri::async_runtime::block_on(runtime.log("error", &format!("托盘文件拖放不可用，仍可从菜单打开文件发送面板：{error:#}")));
                }
            }
            // The global handler also receives tray events. Register only once
            // so a click cannot dispatch the same switch or stop twice.
            app.on_menu_event(|app, event| handle_menu(app, event.id.as_ref()));
            if let Some(window) = app.get_webview_window("main") {
                #[cfg(target_os = "windows")]
                let _ = window.set_decorations(false);
                let handle = app.handle().clone();
                let rt = runtime.clone();
                window.on_window_event(move |event| match event {
                    // The primary WebviewWindow receives native drops through
                    // WindowEvent, not the child-Webview event callback.
                    tauri::WindowEvent::DragDrop(event) => file_drop::handle(&handle, event),
                    tauri::WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        if has_tray && !handle.state::<ExitState>().requested() {
                            if let Some(w) = handle.get_webview_window("main") {
                                if w.hide().is_ok() {
                                    // Accessory keeps the tray and sharing alive while
                                    // removing the hidden app from the Dock and Cmd+Tab.
                                    #[cfg(target_os = "macos")]
                                    let _ = handle.set_activation_policy(tauri::ActivationPolicy::Accessory);
                                    display_source::open(&handle);
                                }
                            }
                        } else {
                            quit(&handle);
                        }
                    }
                    tauri::WindowEvent::Focused(true) => {
                        let rt = rt.clone();
                        let app = handle.clone();
                        tauri::async_runtime::spawn(async move {
                            let _ = rt.check_accessibility().await;
                            let _ = startup::refresh(&app, &rt).await;
                        });
                    }
                    _ => {}
                });
            }
            let handle = app.handle().clone();
            let mut updates = runtime.updates.subscribe();
            tauri::async_runtime::spawn(async move {
                while updates.changed().await.is_ok() {
                    let snapshot = updates.borrow_and_update().clone();
                    controls.sync(&snapshot);
                    file_send::sync(&handle, &snapshot);
                    sync_tray_tooltip(&handle, &snapshot);
                    let _ = handle.emit_to("main", "bridge-state", snapshot);
                }
            });
            sync_shortcuts(app.handle().clone(), runtime.clone());
            sync_lock_shortcut(app.handle().clone(), runtime.clone());
            display_source::start(app.handle().clone(), runtime.clone());
            clipboard_notice::start(app.handle().clone(), runtime.clone());
            startup::initialize(app.handle().clone(), runtime, has_tray);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("无法启动 Deskflow DDC");
    app.run(|app, event| match event {
        tauri::RunEvent::ExitRequested { api, .. } => {
            // Initialization can fail before Runtime/ExitState are registered.
            // Its error dialog must be able to exit without touching sharing.
            if app.try_state::<Arc<Runtime>>().is_none() {
                return;
            }
            if !app.state::<ExitState>().ready() {
                api.prevent_exit();
                quit_from(app, "systemExit");
            }
        }
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen { .. } => show(app),
        _ => {}
    });
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn repeated_exit_requests_cannot_bypass_engine_cleanup() {
        let state = ExitState::default();
        assert!(!state.ready());
        assert!(state.begin());
        for _ in 0..4 {
            assert!(state.requested());
            assert!(!state.begin());
            assert!(!state.ready());
        }
        state.retry();
        assert!(!state.requested());
        assert!(state.begin());
        state.complete();
        assert!(state.ready());
        assert!(!state.begin());
    }
    #[test]
    fn rejects_unknown_actions_and_fields() {
        assert!(
            serde_json::from_value::<Action>(json!({"type":"shell","command":"whoami"})).is_err()
        );
        assert!(
            serde_json::from_value::<Action>(json!({"type":"stop","unexpected":true})).is_err()
        );
    }
    #[test]
    fn tray_commands_use_local_and_peer_targets() {
        assert!(
            matches!(tray_action("switch-local"), Some(Action::Switch { target }) if target == "local")
        );
        assert!(
            matches!(tray_action("switch-peer"), Some(Action::Switch { target }) if target == "peer")
        );
        assert!(matches!(tray_action("stop"), Some(Action::Stop {})));
        assert!(matches!(
            tray_action("restore-local-output"),
            Some(Action::Stop {})
        ));
        assert!(tray_action("show").is_none());
        assert!(tray_action("unknown").is_none());
    }
}
