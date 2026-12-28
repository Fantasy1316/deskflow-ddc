mod audio_bridge;
mod clipboard_files;
pub(crate) use clipboard_files::{ClipboardNotice, ClipboardNoticeKind};
mod control;
mod ddc_setup;
mod display_only;
mod display_recovery;
mod display_source;
use display_source::DisplaySource;
pub(crate) use display_source::SourcePrompt;
mod output_switch;
mod progress;
pub use output_switch::RestoreRequest as OutputRestoreRequest;
use progress::{SwitchProgress, SwitchStage};
mod engine_session;
mod input_lifecycle;
#[cfg(target_os = "macos")]
mod native_edge;
mod pointer_bridge;
mod startup;
mod switch_flow;
mod switch_protection;
mod system_control;
mod system_events;

use crate::{
    diagnostics::Diagnostics,
    discovery::{self, Device, Discovery},
    engine::{self, Engine},
    model::{platform, Config, DisplayMethod, Identity, ModifierMapping, OperationMode, Pin},
    platform::Platform,
    pointer::{self, Panel, Point},
    protocol::{self, Wire},
    session::{Incoming, Session},
    store::Store,
};
use anyhow::{bail, ensure, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc,
    },
    time::Duration,
};
use tokio::{
    net::{TcpListener, TcpStream},
    sync::{broadcast, mpsc, watch, Mutex},
};
use tokio_util::sync::CancellationToken;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Layout {
    pub host_side: String,
    pub video: String,
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Peer {
    pub file_transfer: bool,
    pub lock_control: bool,
    pub id: String,
    pub name: String,
    pub platform: String,
    pub fingerprint: String,
    pub input_configured: bool,
    pub retained_display: bool,
    pub modifier_mapping: ModifierMapping,
}
#[derive(Clone, Serialize)]
pub struct Log {
    pub id: u64,
    pub time: String,
    pub level: String,
    pub message: String,
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub revision: u64,
    pub config: Config,
    pub startup: crate::startup::Preferences,
    pub startup_registered: Option<bool>,
    pub device_id: String,
    pub platform: String,
    pub hostname: String,
    pub addresses: Vec<std::net::IpAddr>,
    pub discovered_devices: Vec<Device>,
    pub discovering: bool,
    pub cursor_displays: Vec<Panel>,
    pub session_layout: Option<Layout>,
    pub monitors: Value,
    pub ddc_profiles: Vec<crate::ddc::Profile>,
    pub ddc_detection: Option<crate::ddc::Detection>,
    #[serde(skip_serializing)]
    ddc_test_receipt: Option<crate::ddc::TestReceipt>,
    pub running: bool,
    pub listening: bool,
    pub connected: bool,
    pub engine: String,
    pub engine_source: String,
    pub windows_service: crate::windows_service::Status,
    pub peer: Option<Peer>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub peer_display_method: Option<DisplayMethod>,
    pub active_device_id: Option<String>,
    pub display_device_id: Option<String>,
    pub display_target: Option<String>,
    pub output_switch: Option<output_switch::SwitchRecord>,
    pub local_output_recovery_pending: bool,
    pub output_check: Option<Value>,
    pub output_displays: Value,
    pub last_display_device_id: Option<String>,
    pub display_status: String,
    pub display_source: Option<DisplaySource>,
    pub switching: bool,
    pub switch_progress: Option<SwitchProgress>,
    pub emergency_stopping: bool,
    pub pairing_code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub short_pairing_code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub short_pairing_expires_at: Option<i64>,
    pub has_saved_pairing: bool,
    pub dependencies: Dependencies,
    pub diagnostics: Value,
    pub logs: Vec<Log>,
    pub last_error: Option<String>,
    pub preview: bool,
    pub connection: Option<Value>,
    pub control_rtt_ms: Option<u64>,
    pub clipboard_sync: Option<ClipboardNotice>,
    pub audio: crate::audio::AudioStatus,
}
impl Snapshot {
    fn new(store: &Store, diagnostics: &Diagnostics) -> Self {
        Self {
            revision: 0,
            config: store.value.config.clone(),
            startup: store.value.startup.clone(),
            startup_registered: None,
            device_id: store.value.id.to_string(),
            platform: platform().into(),
            hostname: format!("ddc-{}.local", store.value.id),
            addresses: discovery::local_addresses(),
            discovered_devices: vec![],
            discovering: false,
            cursor_displays: vec![],
            session_layout: None,
            monitors: json!([]),
            ddc_profiles: store.value.ddc_profiles.clone(),
            ddc_detection: None,
            ddc_test_receipt: None,
            running: false,
            listening: false,
            connected: false,
            engine: "stopped".into(),
            engine_source: "bundled".into(),
            windows_service: crate::windows_service::Status::default(),
            peer: None,
            peer_display_method: None,
            active_device_id: None,
            display_device_id: None,
            display_target: None,
            output_switch: None,
            local_output_recovery_pending: false,
            output_check: None,
            output_displays: json!([]),
            last_display_device_id: None,
            display_status: "uninitialized".into(),
            display_source: None,
            switching: false,
            switch_progress: None,
            emergency_stopping: false,
            pairing_code: store.pairing.clone(),
            short_pairing_code: None,
            short_pairing_expires_at: None,
            has_saved_pairing: store.value.trusted_peer.is_some(),
            dependencies: Dependencies {
                deskflow: false,
                display_control: false,
                accessibility: false,
            },
            diagnostics: json!({"directory":diagnostics.directory,"error":null}),
            logs: vec![],
            last_error: None,
            preview: false,
            connection: None,
            control_rtt_ms: None,
            clipboard_sync: None,
            audio: crate::audio::AudioStatus::default(),
        }
    }
    fn control_connected(&mut self, host: String) {
        self.connected = true;
        // Input ownership does not establish the monitor's selected input.
        self.active_device_id = Some(host);
    }
    fn control_disconnected(&mut self) {
        if matches!(self.display_source, Some(DisplaySource::Checking)) {
            self.display_source = None;
        }
        if self.switching {
            // A DDC command may have reached the monitor before its acknowledgement
            // was lost. Keep the previous source for diagnostics, never for routing.
            self.display_device_id = None;
            self.display_status = "uncertain".into();
            self.display_source = None;
        }
        if self.config.display_method == DisplayMethod::Signal {
            self.reset_display();
        }
        self.connected = false;
        self.engine = "stopped".into();
        self.peer = None;
        self.peer_display_method = None;
        self.session_layout = None;
        self.active_device_id = None;
        self.switching = false;
        if !self.emergency_stopping {
            self.switch_progress = None;
        }
        self.connection = None;
    }
    fn reset_display(&mut self) {
        // A failed local guardian restoration belongs to its captured baseline,
        // not to this connection or the currently selected display settings.
        self.display_target = None;
        self.output_switch = None;
        self.display_device_id = None;
        self.last_display_device_id = None;
        self.display_status = "uninitialized".into();
        self.display_source = None;
    }
    fn pairing_changed(&mut self, code: String) {
        self.pairing_code = code;
        self.has_saved_pairing = false;
        // Source IDs belong to the previous pairing, not to a future peer.
        self.reset_display();
    }
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Dependencies {
    pub deskflow: bool,
    pub display_control: bool,
    pub accessibility: bool,
}
struct ShortPin {
    code: String,
    expires_at: std::time::Instant,
    expires_at_ms: i64,
    failed_attempts: u8,
}
impl ShortPin {
    fn generate() -> Self {
        let code = protocol::new_short_pin();
        let ttl = protocol::SHORT_PIN_TTL;
        let expires_at = std::time::Instant::now() + ttl;
        let expires_at_ms =
            (chrono::Utc::now() + chrono::Duration::seconds(ttl.as_secs() as i64))
                .timestamp_millis();
        Self {
            code,
            expires_at,
            expires_at_ms,
            failed_attempts: 0,
        }
    }
    fn active_code(&self) -> Option<String> {
        if std::time::Instant::now() < self.expires_at {
            Some(self.code.clone())
        } else {
            None
        }
    }
}
struct Inner {
    store: Store,
    state: Snapshot,
    diagnostics: Diagnostics,
    sequence: u64,
    diagnostic_line: Option<(String, u64, std::time::Instant)>,
    short_pin: ShortPin,
    pending_short_pin: Option<String>,
    /// Per-source count of consecutive readback-verified single-write DDC switches
    /// in the current session. Once >= 2, redundant 250ms supplementary writes to
    /// the alternate endpoint are skipped when the primary write succeeds.
    ddc_single_write_confirmed: std::collections::HashMap<String, u8>,
    ddc_last_write: Option<(String, bool)>,
}
impl Inner {
    fn reset_ddc_write_learning(&mut self) {
        self.ddc_single_write_confirmed.clear();
        self.ddc_last_write = None;
        self.persist_ddc_write_learning();
    }
    fn persist_ddc_write_learning(&mut self) {
        if self.store.value.ddc_single_write_confirmed != self.ddc_single_write_confirmed {
            self.store.value.ddc_single_write_confirmed = self.ddc_single_write_confirmed.clone();
            let _ = self.store.save();
        }
    }
    fn sync_short_pin(&mut self) {
        self.state.short_pairing_code = Some(self.short_pin.code.clone());
        self.state.short_pairing_expires_at = Some(self.short_pin.expires_at_ms);
    }
    fn regenerate_short_pin(&mut self) {
        self.short_pin = ShortPin::generate();
        self.sync_short_pin();
    }
    fn replace_pairing(&mut self, code: String) -> Result<()> {
        // Invalidate routing only after credentials/settings were committed.
        self.store.set_pairing(code.clone())?;
        self.diagnostics.protect(code.clone());
        self.state.pairing_changed(code);
        self.reset_ddc_write_learning();
        Ok(())
    }
}
struct Link {
    address: std::net::IpAddr,
    id: u64,
    epoch: u64,
    session: Session,
    peer: watch::Sender<Option<Identity>>,
    input_generation: AtomicU64,
    input_entries: AtomicU64,
}
#[derive(Clone, Debug)]
struct Transition {
    from: String,
    to: String,
    position: Option<Point>,
}
#[derive(Clone, Debug)]
struct Completed {
    session: u64,
    to: String,
    error: Option<String>,
    position: Option<Point>,
}
pub struct Runtime {
    pub transfers: Arc<crate::transfer::Manager>,
    pub(crate) clipboard: clipboard_files::ClipboardCoordinator,
    pub(crate) audio: crate::audio::AudioEngine,
    inner: Mutex<Inner>,
    pub platform: Platform,
    discovery: Mutex<Option<Discovery>>,
    fingerprint: String,
    directory: PathBuf,
    pub updates: watch::Sender<Snapshot>,
    pub(crate) source_reminders: watch::Sender<u64>,
    dirty: AtomicBool,
    epoch: AtomicU64,
    session_sequence: AtomicU64,
    active_session: AtomicU64,
    network: Mutex<Option<(CancellationToken, tokio::task::JoinHandle<()>)>>,
    pointer_busy: AtomicBool,
    pub(crate) system_events: crate::system_events::Events,
    topology_ready: watch::Sender<bool>,
    display_recovery: Mutex<display_recovery::DisplayRecovery>,
    display_only_history: Mutex<display_only::ToggleHistory>,
    link: Mutex<Option<Arc<Link>>>,
    engine: Mutex<Option<Engine>>,
    output_lease: Mutex<Option<crate::output_guard::Lease>>,
    pub actions: Mutex<()>,
    commands: Mutex<()>,
    switch_protection: switch_protection::Protection,
    effects: Mutex<()>,
    command_pending: AtomicBool,
    keyboard_pending: AtomicU64,
    display_shape_failures: AtomicU64,
    start_stop: Mutex<()>,
    observed: broadcast::Sender<(u64, Transition)>,
    completed: broadcast::Sender<Completed>,
    pub shutdown: CancellationToken,
}
impl Runtime {
    pub async fn new(directory: PathBuf, resources: PathBuf) -> Result<Arc<Self>> {
        ensure!(
            platform() != "unsupported",
            "当前支持 macOS、Windows 和 Ubuntu Linux"
        );
        // Record progress before credentials are loaded: a first-run keyring
        // failure must not leave an invisible process with no diagnostic file.
        let mut diagnostics = Diagnostics::new(directory.join("logs"), String::new())?;
        diagnostics.record("app.initializing", json!({"phase":"store"}))?;
        let store = match Store::load(directory.clone()) {
            Ok(store) => store,
            Err(error) => {
                let _ = diagnostics.record(
                    "app.initializationFailed",
                    json!({"phase":"store","error":format!("{error:#}")}),
                );
                return Err(error);
            }
        };
        diagnostics.protect(store.pairing.clone());
        let fingerprint = engine::identity(&directory)?;
        let short_pin = ShortPin::generate();
        let mut state = Snapshot::new(&store, &diagnostics);
        state.short_pairing_code = Some(short_pin.code.clone());
        state.short_pairing_expires_at = Some(short_pin.expires_at_ms);
        let (updates, _) = watch::channel(state.clone());
        let (observed, _) = broadcast::channel(32);
        let (completed, _) = broadcast::channel(32);
        let persisted_ddc_confirmed = store.value.ddc_single_write_confirmed.clone();
        let runtime = Arc::new(Self {
            transfers: crate::transfer::Manager::new(directory.join("transfers"))?,
            clipboard: clipboard_files::ClipboardCoordinator::new(
                directory.join("clipboard-cache"),
                crate::clipboard_files::system_backend(),
            ),
            audio: crate::audio::AudioEngine::new(),
            inner: Mutex::new(Inner {
                store,
                state,
                diagnostics,
                sequence: 0,
                diagnostic_line: None,
                short_pin,
                pending_short_pin: None,
                ddc_single_write_confirmed: persisted_ddc_confirmed,
                ddc_last_write: None,
            }),
            platform: Platform::new(resources),
            discovery: Mutex::new(None),
            fingerprint,
            directory,
            updates,
            source_reminders: watch::channel(0).0,
            dirty: AtomicBool::new(true),
            epoch: AtomicU64::new(0),
            session_sequence: AtomicU64::new(0),
            active_session: AtomicU64::new(0),
            network: Mutex::new(None),
            pointer_busy: AtomicBool::new(false),
            system_events: crate::system_events::Events::default(),
            topology_ready: watch::channel(true).0,
            display_recovery: Mutex::new(display_recovery::DisplayRecovery::default()),
            display_only_history: Mutex::new(display_only::ToggleHistory::default()),
            link: Mutex::new(None),
            engine: Mutex::new(None),
            output_lease: Mutex::new(None),
            actions: Mutex::new(()),
            commands: Mutex::new(()),
            switch_protection: switch_protection::Protection::default(),
            effects: Mutex::new(()),
            command_pending: AtomicBool::new(false),
            keyboard_pending: AtomicU64::new(0),
            display_shape_failures: AtomicU64::new(0),
            start_stop: Mutex::new(()),
            observed,
            completed,
            shutdown: CancellationToken::new(),
        });
        runtime.refresh().await?;
        runtime
            .trace(
                "app.started",
                json!({
                    "version":env!("CARGO_PKG_VERSION"),
                    "pid":std::process::id(),
                    "executable":std::env::current_exe().ok(),
                    "sharing":false,
                    "accessibility":runtime.snapshot().await.dependencies.accessibility,
                }),
            )
            .await;
        if runtime.snapshot().await.config.mode == OperationMode::Sharing {
            if let Err(error) = engine::assert_no_running_engine(&runtime.directory).await {
                runtime.log("error", &format!("启动检查：{error}")).await;
            }
            runtime
                .log("info", "开始共享前请先停止旧版或独立 Deskflow 的共享。")
                .await;
        }
        let this = runtime.clone();
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_millis(250));
            loop {
                tokio::select! {
                    _ = this.shutdown.cancelled() => break,
                    _ = interval.tick() => {}
                }
                let mut dirty = this.dirty.swap(false, Ordering::AcqRel);
                let mut inner = this.inner.lock().await;
                let rtt = inner
                    .state
                    .connected
                    .then(|| this.transfers.network_snapshot().control_rtt_ms)
                    .filter(|&ms| ms > 0);
                if inner.state.control_rtt_ms != rtt {
                    inner.state.control_rtt_ms = rtt;
                    dirty = true;
                }
                let sync_notice = this.clipboard.current_notice();
                if inner.state.clipboard_sync != sync_notice {
                    inner.state.clipboard_sync = sync_notice;
                    dirty = true;
                }
                if dirty {
                    inner.state.revision += 1;
                    this.updates.send_replace(inner.state.clone());
                }
            }
        });
        // Clipboard cache holds only ephemeral peer copies; never reuse across runs.
        runtime.clipboard.cleanup_cache();
        runtime.start_pointer_poll();
        runtime.start_system_events();
        runtime.start_clipboard_watch();
        Ok(runtime)
    }
    pub async fn snapshot(&self) -> Snapshot {
        self.inner.lock().await.state.clone()
    }
    pub async fn send_files(self: &Arc<Self>, paths: Vec<PathBuf>) -> Result<()> {
        self.prepare_files(paths, None, None).await
    }
    pub async fn send_files_to(
        self: &Arc<Self>,
        paths: Vec<PathBuf>,
        peer: uuid::Uuid,
    ) -> Result<()> {
        self.prepare_files(paths, Some(peer), None).await
    }
    pub async fn send_files_observed(
        self: &Arc<Self>,
        paths: Vec<PathBuf>,
        peer: uuid::Uuid,
        observer: crate::transfer::PreparationObserver,
    ) -> Result<()> {
        self.prepare_files(paths, Some(peer), Some(observer)).await
    }
    async fn prepare_files(
        self: &Arc<Self>,
        paths: Vec<PathBuf>,
        expected_peer: Option<uuid::Uuid>,
        observer: Option<crate::transfer::PreparationObserver>,
    ) -> Result<()> {
        let link = self
            .link
            .lock()
            .await
            .clone()
            .context("请先连接已配对的电脑")?;
        let peer = link.peer.borrow().clone().context("尚未识别对端设备")?;
        ensure!(
            expected_peer.is_none_or(|expected| expected == peer.id),
            "连接的电脑已更换，请确认目标后重新发送"
        );
        ensure!(
            peer.file_protocol == 1,
            "对端不支持文件传输，请更新两端应用"
        );
        ensure!(self.current(&link), "配对连接已断开");
        let id = self
            .transfers
            .prepare_observed(paths, peer.id, peer.name, observer)
            .await?;
        self.resume_transfer(id).await
    }
    pub async fn resume_transfer(&self, id: uuid::Uuid) -> Result<()> {
        let link = self
            .link
            .lock()
            .await
            .clone()
            .context("请先连接已配对的电脑")?;
        let peer = link.peer.borrow().clone().context("尚未识别对端设备")?;
        ensure!(
            peer.file_protocol == 1,
            "对端不支持文件传输，请更新两端应用"
        );
        ensure!(self.current(&link), "配对连接已断开");
        let invitation = self.transfers.offer(id, peer.id, link.address).await?;
        let result = link
            .session
            .request(
                "file-offer",
                serde_json::to_value(invitation)?,
                Duration::from_secs(10),
            )
            .await;
        if result.is_err() {
            let _ = self.transfers.pause(id);
        }
        result.map(|_| ())
    }
    pub async fn cancel_transfer(&self, id: uuid::Uuid) -> Result<()> {
        let owner = self.transfers.cancellation_peer(id)?;
        let local = self.transfers.cancel(id).await;
        // A declined offer has no data connection to close. Explicitly release
        // the authenticated peer's listener and concurrency slot as well.
        let link = self.link.lock().await.clone();
        let remote = if let Some(link) = link.filter(|link| {
            self.current(link)
                && link
                    .peer
                    .borrow()
                    .as_ref()
                    .is_some_and(|p| Some(p.id) == owner)
        }) {
            link.session
                .request("file-cancel", json!(id), Duration::from_secs(10))
                .await
                .map(|_| ())
        } else {
            Ok(())
        };
        local?;
        remote.context("本地任务已取消，但未能确认对端任务已停止，请重试")
    }
    fn publish(&self) {
        self.dirty.store(true, Ordering::Release);
    }
    pub async fn log(&self, level: &str, message: &str) {
        let mut i = self.inner.lock().await;
        let message = message.replace(&i.store.pairing, "[REDACTED]");
        if level == "error" {
            i.state.last_error = Some(message.clone());
        }
        i.sequence += 1;
        let id = i.sequence;
        i.state.logs.insert(
            0,
            Log {
                id,
                time: chrono::Utc::now().to_rfc3339(),
                level: level.into(),
                message: message.clone(),
            },
        );
        i.state.logs.truncate(160);
        if let Err(e) = i
            .diagnostics
            .record("activity", json!({"level":level,"message":message}))
        {
            i.state.diagnostics["error"] = e.to_string().into();
        }
        self.publish();
    }
    pub async fn trace(&self, event: &str, details: Value) {
        let mut i = self.inner.lock().await;
        if let Err(e) = i.diagnostics.record(event, details) {
            i.state.diagnostics["error"] = e.to_string().into();
        }
        self.publish();
    }
    pub async fn refresh(&self) -> Result<()> {
        let c = self.snapshot().await.config;
        let path = if c.mode == OperationMode::Sharing {
            self.binary(&c).ok()
        } else {
            None
        };
        let (control, accessibility, screens) = tokio::join!(
            self.platform.available(),
            self.platform.accessibility(),
            self.platform.screens()
        );
        let outputs = if c.display_method == DisplayMethod::Signal {
            self.platform.output_list().await.ok()
        } else {
            None
        };
        let ddc_monitors = if c.display_method == DisplayMethod::Ddc && !c.display_id.is_empty() {
            self.platform.list_for(&c).await.ok()
        } else {
            None
        };
        let mut i = self.inner.lock().await;
        i.state.dependencies = Dependencies {
            deskflow: path.is_some(),
            display_control: control,
            accessibility,
        };
        i.state.engine_source = if c.deskflow_path.is_empty() {
            "bundled"
        } else {
            "external"
        }
        .into();
        if let Ok(screens) = screens {
            i.state.cursor_displays = serde_json::from_value(screens)?;
        }
        if let Some(outputs) = outputs {
            i.state.output_displays = outputs;
        }
        if let Some(monitors) = ddc_monitors.as_ref() {
            i.state.monitors = monitors.clone();
        }
        i.state.addresses = discovery::local_addresses();
        drop(i);
        if let Some(monitors) = ddc_monitors {
            self.reconcile_display_binding(&monitors).await;
        }
        self.publish();
        Ok(())
    }
    pub async fn check_accessibility(&self) -> Result<()> {
        let trusted = self.platform.accessibility().await;
        self.inner.lock().await.state.dependencies.accessibility = trusted;
        self.publish();
        Ok(())
    }
    fn binary(&self, c: &Config) -> Result<PathBuf> {
        if c.deskflow_path.is_empty() {
            engine::bundled_binary(&self.platform.resources, &self.directory)
        } else {
            let p = PathBuf::from(&c.deskflow_path);
            ensure!(p.is_absolute() && p.is_file(), "外部引擎路径无效");
            Ok(p)
        }
    }
    pub async fn save(&self, mut c: Config) -> Result<()> {
        c.validate()?;
        ensure!(
            c.display_method != DisplayMethod::Ddc || c.input_protocol().supported(platform()),
            "当前系统暂不支持 input-alt，请选择标准输入控制"
        );
        let _lifecycle = self.start_stop.lock().await;
        {
            let mut i = self.inner.lock().await;
            ensure!(!i.state.running, "请先停止共享，再修改配置");
            let old = i.store.value.config.clone();
            if c.display_id.is_empty() {
                c.display_identity.clear();
            } else if c.display_id != old.display_id || c.display_identity.is_empty() {
                c.display_identity = find_monitor_identity(&i.state.monitors, &c.display_id)
                    .unwrap_or_default();
            }
            i.store.value.config = c.clone();
            if let Err(e) = i.store.save() {
                i.store.value.config = old;
                return Err(e);
            }
            if old.mode != c.mode
                || old.display_method != c.display_method
                || old.output_id != c.output_id
                || old.display_id != c.display_id
                || old.input_protocol() != c.input_protocol()
                || old.local_input != c.local_input
                || old.peer_input != c.peer_input
            {
                i.state.reset_display();
                i.state.ddc_test_receipt = None;
                i.reset_ddc_write_learning();
            }
            i.state.output_check = None;
            i.state.config = c.clone();
        }
        if c.mode == OperationMode::DisplayOnly {
            self.discovery.lock().await.take();
            self.transfers.suspend().await;
        }
        self.refresh().await?;
        self.log("success", "设置已保存").await;
        Ok(())
    }
    pub async fn scan(&self) -> Result<()> {
        self.scan_displays(self.snapshot().await.config.display_method)
            .await
    }
    pub async fn scan_displays(&self, method: DisplayMethod) -> Result<()> {
        let state = self.snapshot().await;
        ensure!(
            !state.switching && !state.emergency_stopping,
            "正在切换或恢复输出，请稍后扫描"
        );
        // Scan the draft method without saving or changing the running config.
        ensure!(
            !state.running || method == state.config.display_method,
            "请停止共享后扫描另一种切屏方式"
        );
        if method == DisplayMethod::PeerDdc {
            return Ok(());
        }
        if method == DisplayMethod::Signal {
            let outputs = self.platform.output_list().await?;
            self.inner.lock().await.state.output_displays = outputs;
        } else {
            let monitors = self.platform.list_for(&state.config).await?;
            self.inner.lock().await.state.monitors = monitors.clone();
            self.reconcile_display_binding(&monitors).await;
        }
        self.publish();
        Ok(())
    }

    /// Reconciles `config.display_id` against the hardware `display_identity`
    /// so Windows DISPLAY1/DISPLAY2 slot swaps after driver updates or reboots
    /// automatically rebind to the true physical monitor instead of mis-switching
    /// an adjacent non-shared display.
    async fn reconcile_display_binding(&self, monitors: &Value) {
        let rebind_event: Option<(String, String, String)> = {
            let mut i = self.inner.lock().await;
            let c = &mut i.state.config;
            if c.display_method != DisplayMethod::Ddc || c.display_id.is_empty() {
                None
            } else if c.display_identity.is_empty() {
                // Backfill hardware identity for existing profiles upgrading from older versions.
                if let Some(identity) = find_monitor_identity(monitors, &c.display_id) {
                    c.display_identity = identity;
                    i.store.value.config.display_identity = c.display_identity.clone();
                    let _ = i.store.save();
                }
                None
            } else {
                let current_identity = find_monitor_identity(monitors, &c.display_id);
                if current_identity.as_deref() == Some(c.display_identity.as_str()) {
                    None
                } else if let Some(new_id) = find_monitor_id_by_identity(monitors, &c.display_identity) {
                    let old_id = c.display_id.clone();
                    let identity = c.display_identity.clone();
                    c.display_id = new_id.clone();
                    i.store.value.config.display_id = new_id.clone();
                    let _ = i.store.save();
                    Some((old_id, new_id, identity))
                } else {
                    None
                }
            }
        };
        if let Some((old_id, new_id, identity)) = rebind_event {
            self.trace(
                "display.reboundByIdentity",
                json!({"oldDisplayId": old_id, "newDisplayId": new_id, "identity": identity}),
            )
            .await;
            self.log(
                "info",
                &format!("检测到显示器编号变化（{old_id} → {new_id}），已按硬件指纹自动重新绑定"),
            )
            .await;
        }
    }

    /// Verifies that the configured `display_id` still matches the bound hardware
    /// `display_identity` before issuing any DDC write, preventing accidental
    /// black-screen switches on an adjacent non-shared monitor.
    pub(super) async fn verified_display_id(&self) -> Result<String> {
        let s = self.snapshot().await;
        resolve_verified_display_id(&s.config.display_id, &s.config.display_identity, &s.monitors)
    }
}

fn find_monitor_identity(monitors: &Value, display_id: &str) -> Option<String> {
    monitors
        .as_array()?
        .iter()
        .find(|m| m["id"].as_str() == Some(display_id))
        .and_then(|m| m["identity"].as_str())
        .filter(|id| !id.is_empty())
        .map(ToOwned::to_owned)
}

fn find_monitor_id_by_identity(monitors: &Value, identity: &str) -> Option<String> {
    if identity.is_empty() {
        return None;
    }
    monitors
        .as_array()?
        .iter()
        .find(|m| m["identity"].as_str() == Some(identity))
        .and_then(|m| m["id"].as_str())
        .filter(|id| !id.is_empty())
        .map(ToOwned::to_owned)
}

fn resolve_verified_display_id(
    display_id: &str,
    display_identity: &str,
    monitors: &Value,
) -> Result<String> {
    ensure!(!display_id.is_empty(), "未选择共享显示器");
    if display_identity.is_empty() || monitors.as_array().is_none_or(|a| a.is_empty()) {
        return Ok(display_id.to_owned());
    }
    let current_identity = find_monitor_identity(monitors, display_id);
    if current_identity.as_deref() == Some(display_identity) {
        return Ok(display_id.to_owned());
    }
    if let Some(rebound_id) = find_monitor_id_by_identity(monitors, display_identity) {
        return Ok(rebound_id);
    }
    if current_identity.is_some() {
        bail!(
            "当前 {display_id} 对应的显示器硬件指纹与已绑定共享屏不一致，已阻止发送 DDC 指令以避免误切其他屏幕；请重新扫描并绑定共享显示器"
        );
    }
    Ok(display_id.to_owned())
}

impl Runtime {
    pub async fn discover(&self) -> Result<()> {
        self.discover_until(std::future::pending())
            .await
            .map(|_| ())
    }
    async fn discover_until(
        &self,
        interrupt: impl std::future::Future<Output = ()>,
    ) -> Result<bool> {
        ensure!(
            self.snapshot().await.config.mode == OperationMode::Sharing,
            "仅切换显示器模式无需设备发现"
        );
        self.inner.lock().await.state.discovering = true;
        self.publish();
        let result = async {
            tokio::pin!(interrupt);
            let mut discovery = tokio::select! {
                biased;
                _ = &mut interrupt => return Ok((vec![], true)),
                discovery = self.discovery.lock() => discovery,
            };
            if discovery.is_none() {
                *discovery = Some(Discovery::new()?);
            }
            discovery
                .as_ref()
                .unwrap()
                .browse_until(Duration::from_secs(2), interrupt)
                .await
        }
        .await;
        let mut i = self.inner.lock().await;
        i.state.discovering = false;
        // Interrupted enumeration is incomplete. Keep the previous hints while
        // ensuring the mDNS subscription and UI busy state have been released.
        if let Ok((devices, false)) = &result {
            i.state.discovered_devices = devices
                .iter()
                .filter(|d| d.id != i.state.device_id)
                .cloned()
                .collect();
        }
        self.publish();
        result.map(|(_, interrupted)| interrupted)
    }
    pub async fn import_config(&self, file: PathBuf) -> Result<()> {
        let mut i = self.inner.lock().await;
        ensure!(!i.state.running, "请先停止共享");
        i.store.import_legacy_config(&file)?;
        self.transfers.pause_all();
        let code = i.store.pairing.clone();
        i.state.pairing_changed(code);
        i.state.config = i.store.value.config.clone();
        self.publish();
        drop(i);
        self.refresh().await?;
        self.log(
            "info",
            "已导入旧版配置；0.2 使用独立身份，请重新配对。旧版文件未修改。",
        )
        .await;
        Ok(())
    }
    pub async fn rotate_pairing(&self) -> Result<()> {
        let mut i = self.inner.lock().await;
        ensure!(!i.state.running, "请先停止共享");
        let code = protocol::new_pairing();
        i.replace_pairing(code)?;
        i.regenerate_short_pin();
        self.transfers.pause_all();
        self.publish();
        Ok(())
    }
    pub async fn refresh_short_pairing(&self) -> Result<()> {
        let mut i = self.inner.lock().await;
        i.regenerate_short_pin();
        self.publish();
        Ok(())
    }
    fn current(&self, link: &Link) -> bool {
        self.epoch.load(Ordering::Acquire) == link.epoch
            && self.active_session.load(Ordering::Acquire) == link.id
            && !link.session.closed.is_cancelled()
            && *self.topology_ready.borrow()
            && self.system_events.ready()
    }
    async fn identity(&self) -> Result<Identity> {
        let i = self.inner.lock().await;
        let c = &i.state.config;
        c.ready()?;
        Ok(Identity {
            display_method: c.display_method,
            output_protocol: crate::output_guard::PROTOCOL,
            file_protocol: 1,
            clipboard_file_protocol: crate::clipboard_files::PROTOCOL,
            audio_protocol: crate::audio::PROTOCOL,
            audio_capture_supported: crate::audio::capture_supported(),
            lock_control: platform() == "win32",
            app_version: env!("CARGO_PKG_VERSION").into(),
            id: i.store.value.id,
            name: c.device_name.clone(),
            platform: platform().into(),
            fingerprint: self.fingerprint.clone(),
            role: c.role.clone(),
            local_input: c.local_input.unwrap_or(0),
            peer_input: c.peer_input.unwrap_or(0),
            shortcut: c.shortcut.clone(),
            modifier_mapping: c.modifier_mapping,
            clipboard: c.clipboard,
            clipboard_megabytes: c.clipboard_megabytes,
            deskflow_port: c.deskflow_port,
            layout_version: 1,
            layout_side: c.layout_side.clone(),
            cross_screen_video: c.cross_screen_video.clone(),
            retained_display: pointer::selected(&i.state.cursor_displays, &c.retained_display_id)
                .is_some(),
        })
    }
    pub async fn start(self: &Arc<Self>, pairing: Option<String>) -> Result<()> {
        let _lifecycle = self.start_stop.lock().await;
        self.ensure_system_awake()?;
        ensure!(
            !self.snapshot().await.emergency_stopping,
            "正在停止共享并恢复输出"
        );
        ensure!(!self.snapshot().await.running, "共享已经启动");
        if self.snapshot().await.config.mode == OperationMode::DisplayOnly {
            return self.start_display_only().await;
        }
        self.trace(
            "sharing.startRequested",
            json!({"version":env!("CARGO_PKG_VERSION")}),
        )
        .await;
        #[cfg(target_os = "linux")]
        crate::linux::ensure_x11()?;
        engine::assert_no_running_engine(&self.directory).await?;
        self.refresh().await?;
        let state = self.snapshot().await;
        let c = state.config;
        c.ready()?;
        if c.display_method == DisplayMethod::Signal {
            self.check_output_selection(&c).await?;
        }
        #[cfg(windows)]
        if c.windows_secure_input && c.role == "client" {
            ensure!(c.deskflow_path.is_empty(), "安全桌面模式仅支持内置引擎");
            self.refresh_windows_service().await?;
            ensure!(
                self.snapshot().await.windows_service.current,
                "后台服务未安装或需要更新，请在共享设置中安装/更新服务"
            );
        }
        self.binary(&c)?;
        ensure!(
            c.display_method != DisplayMethod::Ddc || state.dependencies.display_control,
            "原生显示器桥未准备，请检查安装包"
        );
        ensure!(
            state.dependencies.accessibility,
            "请先在系统设置中授予 Deskflow DDC 辅助功能权限，再点击检测"
        );
        ensure!(
            c.retained_display_id.is_empty()
                || pointer::selected(&state.cursor_displays, &c.retained_display_id).is_some(),
            "{}",
            if platform() == "win32" && c.retained_display_id.bytes().all(|b| b.is_ascii_digit()) {
                "旧版 Windows 独立屏幕设置使用临时句柄，请在共享设置中重新选择独立屏幕并保存"
            } else {
                "所选独立屏幕已断开，请重新选择"
            }
        );
        if c.role == "host" {
            let mut i = self.inner.lock().await;
            if i.short_pin.active_code().is_none() {
                i.regenerate_short_pin();
                self.publish();
            }
        } else {
            let mut i = self.inner.lock().await;
            let pairing = pairing.filter(|p| !p.trim().is_empty());
            ensure!(
                pairing.is_some() || i.store.value.trusted_peer.is_some(),
                "首次连接请填写提供端配对码"
            );
            i.pending_short_pin = None;
            if let Some(entered) = pairing {
                if let Some(pin) = protocol::normalize_short_pin(&entered) {
                    ensure!(
                        !c.peer_address.is_empty() || !c.fallback_ips.is_empty(),
                        "请选择发现的电脑，或填写主机名和备用 IP"
                    );
                    i.pending_short_pin = Some(pin);
                } else {
                    let trimmed = entered.trim();
                    protocol::pairing_key(trimmed)?;
                    ensure!(
                        !c.peer_address.is_empty()
                            || !c.fallback_ips.is_empty()
                            || (i.store.value.trusted_peer.is_some()
                                && trimmed == i.store.pairing),
                        "请选择发现的电脑，或填写主机名和备用 IP"
                    );
                    if trimmed != i.store.pairing {
                        i.replace_pairing(trimmed.into())?;
                        self.transfers.pause_all();
                    }
                }
            } else {
                ensure!(
                    !c.peer_address.is_empty()
                        || !c.fallback_ips.is_empty()
                        || i.store.value.trusted_peer.is_some(),
                    "请选择发现的电脑，或填写主机名和备用 IP"
                );
            }
            i.state.pairing_code = i.store.pairing.clone();
            i.state.has_saved_pairing = i.store.value.trusted_peer.is_some();
            self.publish();
        }
        let listener = if c.role == "host" {
            Some(
                TcpListener::bind(("0.0.0.0", c.control_port))
                    .await
                    .context("控制端口已被占用")?,
            )
        } else {
            None
        };
        let epoch = self.epoch.fetch_add(1, Ordering::AcqRel) + 1;
        self.display_shape_failures.store(0, Ordering::Release);
        self.ensure_system_awake()?;
        self.topology_ready.send_replace(true);
        let cancel = CancellationToken::new();

        self.transfers.enable();
        {
            let mut i = self.inner.lock().await;
            // Explicit restart remains the recovery path after the user manually
            // restores the provider picture. A known source must survive stop/start.
            if i.state.display_status == "uncertain" {
                i.state.reset_display();
            }
            i.state.running = true;
            i.state.listening = listener.is_some();
            i.state.last_error = None;
        }
        if listener.is_some() {
            let mut d = self.discovery.lock().await;
            if d.is_none() {
                match Discovery::new() {
                    Ok(v) => *d = Some(v),
                    Err(e) => {
                        drop(d);
                        self.log(
                            "error",
                            &format!("设备发现不可用，仍可使用主机名或 IP：{e}"),
                        )
                        .await;
                        d = self.discovery.lock().await;
                    }
                }
            }
            if let Some(d) = d.as_mut() {
                if let Err(e) = d.advertise(&state.device_id, &c) {
                    self.log("error", &format!("广播设备失败：{e}")).await;
                }
            }
        }
        let this = self.clone();
        let token = cancel.clone();
        let task = tokio::spawn(async move {
            if let Some(listener) = listener {
                this.host_loop(listener, epoch, cancel).await
            } else {
                this.client_loop(epoch, cancel).await
            }
        });
        *self.network.lock().await = Some((token, task));
        self.log(
            "info",
            if c.role == "host" {
                if state.display_device_id.is_some() && state.display_status != "uncertain" {
                    "等待另一台电脑连接；保留停止前的外接屏画面来源"
                } else {
                    "等待另一台电脑连接；请保持提供端画面可见"
                }
            } else {
                "正在解析提供端地址并尝试连接"
            },
        )
        .await;
        self.publish();
        Ok(())
    }
    pub async fn stop(&self) -> Result<()> {
        self.interrupt_switch_wait();
        let _lifecycle = self.start_stop.lock().await;
        self.trace("sharing.stopRequested", json!({})).await;
        self.epoch.fetch_add(1, Ordering::AcqRel);
        self.display_shape_failures.store(0, Ordering::Release);
        let network = self.network.lock().await.take();
        if let Some((cancel, _)) = &network {
            cancel.cancel();
        }
        if let Some(link) = self.link.lock().await.take() {
            link.session.close();
        }
        self.active_session.store(0, Ordering::Release);
        self.clear_clipboard_session().await;
        self.stop_audio_local().await;
        self.topology_ready.send_replace(true);
        let network_result = if let Some((_, task)) = network {
            task.await.context("等待网络监听退出失败")
        } else {
            Ok(())
        };
        {
            let mut i = self.inner.lock().await;
            i.state.running = false;
            i.state.listening = false;
            i.state.connected = false;
            i.state.last_error = None;
            i.pending_short_pin = None;
            i.ddc_last_write = None;
        }
        if let Some(discovery) = self.discovery.lock().await.as_mut() {
            discovery.stop_advertising();
        }
        let _command = self.commands.lock().await;
        let _effects = self.effects.lock().await;
        self.switch_protection.wait_released().await;
        let engine_result = {
            let mut guard = self.engine.lock().await;
            let result = if let Some(engine) = guard.as_mut() {
                let pid = engine.pid();
                let result = engine.stop().await.context("停止键鼠引擎失败");
                if result.is_ok() {
                    self.trace(
                        "engine.stopped",
                        json!({"pid":pid,"reason":"sharingStopped"}),
                    )
                    .await;
                }
                result
            } else {
                Ok(())
            };
            // A failed owned process must stay tracked for the next recovery.
            if result.is_ok() {
                *guard = None;
            }
            result
        };
        // Release input capture before potentially slow display restoration.
        let output_restore = self.restore_local_output().await;
        self.platform.close().await;
        {
            let mut i = self.inner.lock().await;
            // No input-source command is sent by stop(). Preserve its last
            // known source so the next switch uses the currently visible side.
            // An interrupted switch stays uncertain until explicit recovery.
            i.state.control_disconnected();
            if let Err(error) = self.update_receiver_route(&i.state) {
                let _ = i.diagnostics.record(
                    "input.receiverRouteFailed",
                    json!({"error":error.to_string()}),
                );
            }
        }
        self.transfers.reset_network();
        self.command_pending.store(false, Ordering::Release);
        self.keyboard_pending.store(0, Ordering::Release);
        self.publish();
        let errors: Vec<String> = [network_result, engine_result, output_restore]
            .into_iter()
            .filter_map(|r| r.err().map(|e| format!("{e:#}")))
            .collect();
        ensure!(errors.is_empty(), "{}", errors.join("；"));
        Ok(())
    }
    pub async fn export(&self) -> Result<Value> {
        let mut state = serde_json::to_value(self.snapshot().await)?;
        state["pairingCode"] = "[REDACTED]".into();
        state["config"]["deskflowPath"] = "[LOCAL PATH]".into();
        let directory = self.inner.lock().await.diagnostics.directory.clone();
        let mut files = vec![];
        for i in 0..=4 {
            let name = if i == 0 {
                "deskflow-ddc.jsonl".into()
            } else {
                format!("deskflow-ddc.{i}.jsonl")
            };
            if let Ok(text) = std::fs::read_to_string(directory.join(&name)) {
                files.push(json!({"name":name,"content":text}));
            }
        }
        Ok(
            json!({"app":"deskflow-ddc","version":env!("CARGO_PKG_VERSION"),"runtime":"tauri2","exportedAt":chrono::Utc::now(),"state":state,"files":files,"fileTransfers":self.transfers.snapshot(),"fileTransferNetwork":self.transfers.network_snapshot(),"fileTransferWarnings":self.transfers.warnings()}),
        )
    }
    pub async fn data_directory(&self) -> PathBuf {
        self.inner.lock().await.store.directory.clone()
    }
    pub async fn shortcut(&self) -> Option<String> {
        let s = self.snapshot().await;
        if s.config.mode == OperationMode::DisplayOnly {
            return (s.running && s.config.ready().is_ok()).then_some(s.config.shortcut);
        }
        // The Windows engine captures this chord before forwarding/remapping
        // and reports its action regardless of input ownership. A second OS
        // registration would conflict or double-toggle.
        if engine::provider_shortcut(&s.config, platform()) {
            return None;
        }
        let manual = s
            .session_layout
            .as_ref()
            .is_some_and(|l| l.video == "manual");
        if !(manual || keep_mode(&s))
            || !s.connected
            || s.engine != "ready"
            || s.active_device_id.as_ref() != Some(&s.device_id)
        {
            return None;
        }
        if s.config.role == "host" {
            Some(s.config.shortcut)
        } else {
            self.link
                .lock()
                .await
                .as_ref()?
                .peer
                .borrow()
                .as_ref()
                .map(|p| {
                    p.modifier_mapping
                        .receiver_shortcut(&p.shortcut, &p.platform, platform())
                })
        }
    }
}
fn c_role(c: &Config) -> bool {
    c.role == "host"
}
fn target_id(v: &Value) -> Result<String> {
    let s = v.as_str().context("切换目标无效")?;
    uuid::Uuid::parse_str(s)?;
    Ok(s.into())
}
fn keep_mode(s: &Snapshot) -> bool {
    s.connected
        && s.session_layout
            .as_ref()
            .is_some_and(|l| l.host_side != "off" && l.video != "follow")
}
fn local_side(s: &Snapshot) -> &str {
    let side = s
        .session_layout
        .as_ref()
        .map_or("off", |l| l.host_side.as_str());
    if s.config.role == "host" {
        side
    } else {
        pointer::opposite(side)
    }
}
fn distance(a: Point, b: Point) -> f64 {
    (a.x - b.x).hypot(a.y - b.y)
}
fn parse_transition(line: &str) -> Option<Transition> {
    parse_engine_transition(line, "switch")
}
fn parse_engine_transition(line: &str, kind: &str) -> Option<Transition> {
    let pattern = format!(
        r#"{kind} from "sb-([a-f0-9-]{{36}})" to "sb-([a-f0-9-]{{36}})"(?: at (-?\d+),(-?\d+))?"#
    );
    let re = regex::Regex::new(&pattern).ok()?;
    let m = re.captures(line)?;
    Some(Transition {
        from: m[1].into(),
        to: m[2].into(),
        position: m.get(3).zip(m.get(4)).and_then(|(x, y)| {
            Some(Point {
                x: x.as_str().parse::<i32>().ok()? as f64,
                y: y.as_str().parse::<i32>().ok()? as f64,
            })
        }),
    })
}
pub fn validate_peer(c: &Config, id: uuid::Uuid, pin: Option<&Pin>, peer: &Identity) -> Result<()> {
    peer.validate()?;
    ensure!(
        id != peer.id && c.role != peer.role,
        "两台电脑必须选择不同的键鼠角色"
    );
    if let Some(pin) = pin {
        ensure!(
            pin.id == peer.id && pin.fingerprint == peer.fingerprint,
            "对端身份已变化，请停止共享并重新配对"
        );
    }
    let (host_platform, shortcut, keep) = if c.role == "host" {
        (
            platform(),
            c.shortcut.as_str(),
            c.cross_screen_video == "manual"
                || c.layout_side != "off" && c.cross_screen_video == "keep",
        )
    } else {
        (
            peer.platform.as_str(),
            peer.shortcut.as_str(),
            peer.cross_screen_video == "manual"
                || peer.layout_side != "off" && peer.cross_screen_video == "keep",
        )
    };
    ensure!(
        !(keep
            && (host_platform == "win32" || peer.platform == "win32" || platform() == "win32")
            && shortcut.ends_with("F12")),
        "Windows 无法注册 F12 全局快捷键；请在提供端改为 Ctrl + Alt + F10 后重新连接"
    );
    let any_peer_ddc =
        c.display_method == DisplayMethod::PeerDdc || peer.display_method == DisplayMethod::PeerDdc;
    if any_peer_ddc {
        ensure!(
            !(c.display_method == DisplayMethod::PeerDdc
                && peer.display_method == DisplayMethod::PeerDdc),
            "两端都选择了“由对端代理 DDC 切屏”，至少需要一端启用 DDC/CI 切屏"
        );
        ensure!(
            c.display_method == DisplayMethod::Ddc || peer.display_method == DisplayMethod::Ddc,
            "“由对端代理 DDC 切屏”要求对端启用 DDC/CI 切屏，不能与 Signal Switch 信号切屏搭配使用"
        );
    }
    let any_signal =
        c.display_method == DisplayMethod::Signal || peer.display_method == DisplayMethod::Signal;
    let host_video = if c.role == "host" {
        c.cross_screen_video.as_str()
    } else {
        peer.cross_screen_video.as_str()
    };
    ensure!(
        !any_signal || peer.output_protocol == crate::output_guard::PROTOCOL,
        "对端不支持自动选源兜底，请更新两端应用"
    );
    ensure!(
        !any_signal || host_video == "manual",
        "混合切屏或自动选源模式下，画面仅支持由快捷键或按钮手动切换"
    );
    ensure!(
        any_signal
            || any_peer_ddc
            || (c.local_input == Some(peer.peer_input) && c.peer_input == Some(peer.local_input)),
        "两端输入源映射不对应"
    );
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn initialization_failure_is_logged_before_settings_are_loaded() {
        let dir = tempfile::tempdir().unwrap();
        let settings = dir.path().join("settings.json");
        let invalid = b"{invalid settings";
        std::fs::write(&settings, invalid).unwrap();
        let result = Runtime::new(dir.path().into(), dir.path().join("resources")).await;
        assert!(result.is_err());
        assert_eq!(std::fs::read(settings).unwrap(), invalid);
        let log = std::fs::read_to_string(dir.path().join("logs/deskflow-ddc.jsonl")).unwrap();
        let events: Vec<Value> = log
            .lines()
            .map(|line| serde_json::from_str(line).unwrap())
            .collect();
        assert_eq!(events[0]["event"], "app.initializing");
        assert_eq!(events[1]["event"], "app.initializationFailed");
        assert_eq!(events[1]["details"]["phase"], "store");
        assert!(events[1]["details"]["error"]
            .as_str()
            .unwrap()
            .contains("配置损坏"));
    }
    pub(super) fn snapshot() -> Snapshot {
        let dir = tempfile::tempdir().unwrap();
        let store = Store {
            directory: dir.path().into(),
            value: crate::store::Stored {
                version: 3,
                ddc_profiles: vec![],
                ddc_single_write_confirmed: std::collections::HashMap::new(),
                startup: crate::startup::Preferences::default(),
                id: uuid::Uuid::new_v4(),
                config: Config::default(),
                trusted_peer: Some(Pin {
                    id: uuid::Uuid::new_v4(),
                    fingerprint: "a".repeat(64),
                }),
                last_verified_address: None,
            },
            pairing: protocol::new_pairing(),
        };
        let diagnostics = Diagnostics::new(dir.path().join("logs"), store.pairing.clone()).unwrap();
        Snapshot::new(&store, &diagnostics)
    }
    #[test]
    fn reconnect_retains_receiver_picture_independently_of_keyboard_owner() {
        let mut s = snapshot();
        s.control_connected("provider".into());
        s.display_device_id = Some("receiver".into());
        s.last_display_device_id = Some("receiver".into());
        s.display_status = "commanded".into();
        s.active_device_id = Some("receiver".into());
        s.control_disconnected();
        assert!(!s.connected);
        assert!(s.active_device_id.is_none());
        assert!(s.has_saved_pairing);
        s.control_connected("provider".into());
        assert_eq!(s.active_device_id.as_deref(), Some("provider"));
        assert_eq!(s.display_device_id.as_deref(), Some("receiver"));
        assert_eq!(s.last_display_device_id.as_deref(), Some("receiver"));
        assert_eq!(s.display_status, "commanded");
    }
    #[test]
    fn replacing_pairing_discards_old_picture_ids_before_connecting_new_peer() {
        for source in ["old-peer", "provider"] {
            let mut s = snapshot();
            s.display_device_id = Some(source.into());
            s.last_display_device_id = Some(source.into());
            s.display_status = "commanded".into();
            let code = protocol::new_pairing();
            s.pairing_changed(code.clone());
            assert_eq!(s.pairing_code, code);
            assert!(!s.has_saved_pairing);
            assert!(s.display_device_id.is_none());
            assert!(s.last_display_device_id.is_none());
            assert_eq!(s.display_status, "uninitialized");
            s.control_connected("new-provider".into());
            assert!(s.display_device_id.is_none());
            assert!(s.last_display_device_id.is_none());
        }
    }
    #[test]
    fn reconnect_preserves_uncertainty_until_explicit_restart() {
        let mut s = snapshot();
        s.last_display_device_id = Some("receiver".into());
        s.display_status = "uncertain".into();
        for _ in 0..2 {
            s.control_disconnected();
            s.control_connected("provider".into());
            assert!(s.display_device_id.is_none());
            assert_eq!(s.display_status, "uncertain");
            assert_eq!(s.last_display_device_id.as_deref(), Some("receiver"));
        }
        s.control_disconnected();
        s.reset_display();
        s.control_connected("provider".into());
        assert!(s.display_device_id.is_none());
    }
    #[test]
    fn disconnect_during_switch_never_assumes_ddc_failed_to_reach_monitor() {
        let mut s = snapshot();
        s.control_connected("provider".into());
        s.switching = true;
        s.control_disconnected();
        s.control_connected("provider".into());
        assert!(!s.switching);
        assert!(s.display_device_id.is_none());
        assert_eq!(s.display_status, "uncertain");
        assert!(s.last_display_device_id.is_none());
    }
    pub(super) fn peer() -> Identity {
        Identity {
            display_method: DisplayMethod::Ddc,
            output_protocol: crate::output_guard::PROTOCOL,
            file_protocol: 1,
            clipboard_file_protocol: crate::clipboard_files::PROTOCOL,
            audio_protocol: crate::audio::PROTOCOL,
            audio_capture_supported: true,
            lock_control: true,
            app_version: env!("CARGO_PKG_VERSION").into(),
            id: uuid::Uuid::new_v4(),
            name: "peer".into(),
            platform: "win32".into(),
            fingerprint: "a".repeat(64),
            role: "client".into(),
            local_input: 1,
            peer_input: 17,
            shortcut: "control+alt+F10".into(),
            modifier_mapping: ModifierMapping::Original,
            clipboard: true,
            clipboard_megabytes: 4,
            deskflow_port: 24801,
            layout_version: 1,
            layout_side: "off".into(),
            cross_screen_video: "follow".into(),
            retained_display: false,
        }
    }
    #[tokio::test]
    async fn tray_send_rejects_a_changed_peer_before_scanning_or_offering_in_either_role() {
        for role in ["host", "client"] {
            let directory = tempfile::tempdir().unwrap();
            let runtime = pointer_bridge::tests::fixture(directory.path(), role);
            let (remote, mut requests) =
                pointer_bridge::tests::attach_with_requests(&runtime).await;
            let identity = peer();
            let link = runtime.link.lock().await.clone().unwrap();
            link.peer.send_replace(Some(identity));
            let error = runtime
                .send_files_to(
                    vec![directory.path().join("does-not-exist")],
                    uuid::Uuid::new_v4(),
                )
                .await
                .unwrap_err();
            assert!(error.to_string().contains("连接的电脑已更换"));
            assert!(runtime.transfers.snapshot().is_empty());
            assert!(requests.try_recv().is_err());
            remote.close();
        }
    }
    #[test]
    fn automatic_source_requires_explicit_matching_capabilities_but_legacy_ddc_still_pairs() {
        let id = uuid::Uuid::new_v4();
        let mut p = peer();
        let mut c = Config {
            local_input: Some(17),
            peer_input: Some(1),
            ..Config::default()
        };
        let mut raw = serde_json::to_value(&p).unwrap();
        raw.as_object_mut().unwrap().remove("displayMethod");
        raw.as_object_mut().unwrap().remove("outputProtocol");
        let legacy: Identity = serde_json::from_value(raw).unwrap();
        assert!(validate_peer(&c, id, None, &legacy).is_ok());
        c.display_method = DisplayMethod::Signal;
        assert!(validate_peer(&c, id, None, &legacy).is_err());
        p.display_method = DisplayMethod::Signal;
        p.cross_screen_video = "manual".into();
        p.local_input = 0;
        p.peer_input = 0;
        assert!(validate_peer(&c, id, None, &p).is_ok());
        for unsupported in [0, 1, 2, 3, 5] {
            p.output_protocol = unsupported;
            assert!(validate_peer(&c, id, None, &p).is_err());
        }
    }

    #[test]
    fn hybrid_ddc_and_signal_peers_pair_when_protocol_and_manual_video_match() {
        let id = uuid::Uuid::new_v4();
        let mut p = peer();
        p.display_method = DisplayMethod::Ddc;
        p.cross_screen_video = "manual".into();
        let mut c = Config {
            display_method: DisplayMethod::Signal,
            cross_screen_video: "manual".into(),
            local_input: None,
            peer_input: None,
            ..Config::default()
        };
        assert!(validate_peer(&c, id, None, &p).is_ok());

        // Host is DDC with manual video, Client is Signal
        c.display_method = DisplayMethod::Ddc;
        c.local_input = Some(17);
        c.peer_input = Some(15);
        p.display_method = DisplayMethod::Signal;
        p.local_input = 0;
        p.peer_input = 0;
        assert!(validate_peer(&c, id, None, &p).is_ok());

        // Non-manual video on host is rejected in hybrid mode
        c.cross_screen_video = "follow".into();
        assert!(validate_peer(&c, id, None, &p).is_err());
    }

    #[test]
    fn peer_ddc_proxy_pairs_only_with_ddc_and_skips_reciprocal_input_check() {
        let id = uuid::Uuid::new_v4();

        // Local DDC + Peer PeerDdc (even with 0/0 inputs on PeerDdc and non-manual video)
        let mut p = peer();
        p.display_method = DisplayMethod::PeerDdc;
        p.local_input = 0;
        p.peer_input = 0;
        let mut c = Config {
            display_method: DisplayMethod::Ddc,
            local_input: Some(17),
            peer_input: Some(15),
            cross_screen_video: "follow".into(),
            ..Config::default()
        };
        assert!(validate_peer(&c, id, None, &p).is_ok());

        // Local PeerDdc + Peer DDC
        c.display_method = DisplayMethod::PeerDdc;
        c.local_input = None;
        c.peer_input = None;
        p.display_method = DisplayMethod::Ddc;
        p.local_input = 15;
        p.peer_input = 17;
        assert!(validate_peer(&c, id, None, &p).is_ok());

        // PeerDdc + PeerDdc rejected
        p.display_method = DisplayMethod::PeerDdc;
        p.local_input = 0;
        p.peer_input = 0;
        let err = validate_peer(&c, id, None, &p).unwrap_err().to_string();
        assert!(err.contains("至少需要一端启用 DDC/CI"), "unexpected: {err}");

        // PeerDdc + Signal rejected
        p.display_method = DisplayMethod::Signal;
        p.cross_screen_video = "manual".into();
        let err = validate_peer(&c, id, None, &p).unwrap_err().to_string();
        assert!(err.contains("不能与 Signal Switch 信号切屏搭配使用"), "unexpected: {err}");

        // Signal + PeerDdc rejected
        c.display_method = DisplayMethod::Signal;
        c.cross_screen_video = "manual".into();
        p.display_method = DisplayMethod::PeerDdc;
        let err = validate_peer(&c, id, None, &p).unwrap_err().to_string();
        assert!(err.contains("不能与 Signal Switch 信号切屏搭配使用"), "unexpected: {err}");
    }

    #[test]
    fn automatic_source_reconnect_never_assumes_the_host_picture() {
        let mut s = snapshot();
        s.config.display_method = DisplayMethod::Signal;
        s.display_device_id = Some("receiver".into());
        s.control_disconnected();
        s.control_connected("provider".into());
        assert!(s.display_device_id.is_none());
        assert!(s.last_display_device_id.is_none());
        assert!(s.output_switch.is_none());
    }

    #[test]
    fn pins_are_identity_not_hostname() {
        let p = peer();
        let c = Config {
            local_input: Some(17),
            peer_input: Some(1),
            ..Config::default()
        };
        let id = uuid::Uuid::new_v4();
        assert!(validate_peer(&c, id, None, &p).is_ok());
        assert!(validate_peer(
            &c,
            id,
            Some(&Pin {
                id: uuid::Uuid::new_v4(),
                fingerprint: p.fingerprint.clone()
            }),
            &p
        )
        .is_err());
        assert!(validate_peer(
            &c,
            id,
            Some(&Pin {
                id: p.id,
                fingerprint: "b".repeat(64)
            }),
            &p
        )
        .is_err());
    }
    #[test]
    fn rejects_legacy_or_mismatched_app_before_pairing_or_engine_start() {
        let c = Config {
            local_input: Some(17),
            peer_input: Some(1),
            ..Config::default()
        };
        let id = uuid::Uuid::new_v4();
        let mut p = peer();
        assert!(validate_peer(&c, id, None, &p).is_ok());
        p.app_version = "0.2.0".into();
        let error = validate_peer(&c, id, None, &p).unwrap_err().to_string();
        assert!(error.contains("两端应用版本不一致"));
        assert!(error.contains("阻止启动键鼠引擎"));
        // Published old builds did not send an application version at all.
        let mut legacy = serde_json::to_value(peer()).unwrap();
        legacy.as_object_mut().unwrap().remove("appVersion");
        let legacy: Identity = serde_json::from_value(legacy).unwrap();
        assert!(validate_peer(&c, id, None, &legacy)
            .unwrap_err()
            .to_string()
            .contains("旧版，未提供版本号"));
    }
    #[test]
    fn startup_snapshot_never_restores_a_running_input_session() {
        let s = snapshot();
        assert!(s.has_saved_pairing);
        assert!(!s.running && !s.listening && !s.connected);
        assert_eq!(s.engine, "stopped");
        assert!(s.peer.is_none());
        assert!(s.active_device_id.is_none());
    }
    #[test]
    fn parses_only_engine_screen_names() {
        let prefix = "switch from \"sb-11111111-1111-1111-1111-111111111111\" to \"sb-22222222-2222-2222-2222-222222222222\"";
        for (text, point) in [
            (" at 5,40", Point { x: 5.0, y: 40.0 }),
            (
                " at -1920,-180",
                Point {
                    x: -1920.0,
                    y: -180.0,
                },
            ),
            (" at 0,0", Point { x: 0.0, y: 0.0 }),
        ] {
            assert_eq!(
                parse_transition(&format!("{prefix}{text}"))
                    .unwrap()
                    .position,
                Some(point)
            );
        }
        assert!(parse_transition(prefix).unwrap().position.is_none());
        assert!(parse_transition(&format!("{prefix} at 999999999999999,0"))
            .unwrap()
            .position
            .is_none());
        assert!(parse_transition("switch from foo to bar").is_none());
    }
    #[test]
    fn forced_jump_is_distinct_from_normal_edges_in_engine_logs() {
        let line = r#"[2026-11-18T15:11:17.804] INFO: jump from "sb-11111111-1111-1111-1111-111111111111" to "sb-22222222-2222-2222-2222-222222222222" at 750,400"#;
        assert!(parse_transition(line).is_none());
        let change = parse_engine_transition(line, "jump").unwrap();
        assert_eq!(change.to, "22222222-2222-2222-2222-222222222222");
        assert_eq!(change.position, Some(Point { x: 750.0, y: 400.0 }));
        assert!(parse_engine_transition(&line.replace("jump", "switch"), "jump").is_none());
        assert!(parse_transition(&line.replace("jump", "switch")).is_some());
    }
    #[test]
    fn manual_video_shortcut_checks_windows_receiver_even_with_edges_disabled() {
        let p = peer();
        let mut c = Config {
            local_input: Some(17),
            peer_input: Some(1),
            shortcut: "control+alt+F12".into(),
            ..Config::default()
        };
        assert!(validate_peer(&c, uuid::Uuid::new_v4(), None, &p).is_err());
        c.shortcut = "control+alt+F10".into();
        assert!(validate_peer(&c, uuid::Uuid::new_v4(), None, &p).is_ok());
    }
    #[test]
    fn display_identity_rebinds_on_windows_slot_swap_and_blocks_wrong_monitor() {
        let swapped = json!([
            {"id": r"\\.\DISPLAY1#0", "identity": "win-monitor-u280ga", "name": "U280GA"},
            {"id": r"\\.\DISPLAY2#0", "identity": "win-monitor-dell", "name": "DELL U2720QM"}
        ]);
        // DELL moved from DISPLAY1#0 to DISPLAY2#0 -> automatically resolves to DISPLAY2#0!
        assert_eq!(
            resolve_verified_display_id(r"\\.\DISPLAY1#0", "win-monitor-dell", &swapped).unwrap(),
            r"\\.\DISPLAY2#0"
        );
        // If DELL is unplugged and U280GA occupies DISPLAY1#0 -> refuses to write to U280GA!
        let unplugged = json!([
            {"id": r"\\.\DISPLAY1#0", "identity": "win-monitor-u280ga", "name": "U280GA"}
        ]);
        let err = resolve_verified_display_id(r"\\.\DISPLAY1#0", "win-monitor-dell", &unplugged)
            .unwrap_err()
            .to_string();
        assert!(err.contains("硬件指纹"), "unexpected error: {err}");
    }
}
