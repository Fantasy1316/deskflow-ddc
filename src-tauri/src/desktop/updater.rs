use crate::runtime::Runtime;
use serde::Serialize;
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc,
};
use tauri::Emitter;
use tauri_plugin_updater::UpdaterExt;
use tokio::sync::Mutex;

#[derive(Default)]
pub struct PendingUpdate(pub Mutex<Option<tauri_plugin_updater::Update>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InAppUpdateInfo {
    pub available: bool,
    pub supported: bool,
    pub version: Option<String>,
    pub notes: Option<String>,
    pub published_at: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressEvent {
    pub phase: &'static str,
    pub downloaded: u64,
    pub total: Option<u64>,
}

fn in_app_update_supported() -> bool {
    #[cfg(target_os = "linux")]
    {
        false
    }
    #[cfg(target_os = "windows")]
    {
        std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|dir| dir.join("uninstall.exe").exists()))
            .unwrap_or(false)
    }
    #[cfg(target_os = "macos")]
    {
        true
    }
}

#[tauri::command]
pub async fn check_app_update(
    app: tauri::AppHandle,
    pending: tauri::State<'_, PendingUpdate>,
) -> Result<InAppUpdateInfo, String> {
    if !in_app_update_supported() {
        *pending.0.lock().await = None;
        return Ok(InAppUpdateInfo {
            available: false,
            supported: false,
            version: None,
            notes: None,
            published_at: None,
        });
    }
    let updater = app.updater().map_err(|e| e.to_string())?;
    match updater.check().await.map_err(|e| e.to_string())? {
        Some(update) => {
            let version = update.version.clone();
            let notes = update.body.clone();
            let published_at = update.date.and_then(|d| {
                chrono::DateTime::from_timestamp(d.unix_timestamp(), 0).map(|dt| dt.to_rfc3339())
            });
            *pending.0.lock().await = Some(update);
            Ok(InAppUpdateInfo {
                available: true,
                supported: true,
                version: Some(version),
                notes,
                published_at,
            })
        }
        None => {
            *pending.0.lock().await = None;
            Ok(InAppUpdateInfo {
                available: false,
                supported: true,
                version: None,
                notes: None,
                published_at: None,
            })
        }
    }
}

#[tauri::command]
pub async fn install_app_update(
    app: tauri::AppHandle,
    runtime: tauri::State<'_, Arc<Runtime>>,
    pending: tauri::State<'_, PendingUpdate>,
) -> Result<(), String> {
    let update = pending
        .0
        .lock()
        .await
        .take()
        .ok_or_else(|| crate::i18n::pick("没有待安装的更新，请先检查更新。", "No pending update. Check for updates first.").to_string())?;

    let _ = app.emit(
        "update-progress",
        UpdateProgressEvent {
            phase: "downloading",
            downloaded: 0,
            total: None,
        },
    );

    // Stop sharing and engines cleanly before replacing binaries.
    runtime.interrupt_switch_wait();
    {
        let _action = runtime.actions.lock().await;
        let _ = runtime.stop().await;
    }

    let downloaded = Arc::new(AtomicU64::new(0));
    let total_seen = Arc::new(AtomicU64::new(0));
    let app_progress = app.clone();
    let app_finish = app.clone();
    let dl_progress = downloaded.clone();
    let dl_finish = downloaded.clone();
    let total_progress = total_seen.clone();
    let total_finish = total_seen.clone();

    update
        .download_and_install(
            move |chunk_len, content_len| {
                let current = dl_progress.fetch_add(chunk_len as u64, Ordering::Relaxed) + chunk_len as u64;
                if let Some(len) = content_len {
                    total_progress.store(len, Ordering::Relaxed);
                }
                let _ = app_progress.emit(
                    "update-progress",
                    UpdateProgressEvent {
                        phase: "downloading",
                        downloaded: current,
                        total: content_len,
                    },
                );
            },
            move || {
                let current = dl_finish.load(Ordering::Relaxed);
                let total = total_finish.load(Ordering::Relaxed);
                let _ = app_finish.emit(
                    "update-progress",
                    UpdateProgressEvent {
                        phase: "installing",
                        downloaded: current,
                        total: if total > 0 { Some(total) } else { None },
                    },
                );
            },
        )
        .await
        .map_err(|e| e.to_string())?;

    runtime.transfers.shutdown().await;
    runtime.clipboard.cleanup_cache();
    runtime.shutdown.cancel();
    app.restart();
}
