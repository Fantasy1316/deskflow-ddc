//! Runtime coordination for cross-machine file copy-paste (Option A).
//!
//! Watches OS file-clipboard changes (`NSURL` on macOS, `CF_HDROP` on Windows),
//! announces lightweight metadata over the encrypted control link, streams
//! files via the independent congestion-controlled `transfer` wire into a
//! bounded private cache directory, and writes materialized paths to the peer's
//! OS clipboard after Deskflow's screen-entry text clipboard sync settles.
use super::*;
use crate::clipboard_files::ClipboardBackend;
use crate::transfer::{
    prune_clipboard_cache, ClipboardOffer, Invitation, CLIPBOARD_AUTO_MAX_BYTES,
};
use std::path::{Path, PathBuf};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

struct LocalClipboardOffer {
    session: u64,
    offer: ClipboardOffer,
    manifest: Option<crate::transfer::Manifest>,
    serve_cancel: CancellationToken,
}

enum RemoteClipboardStatus {
    Announced,
    Fetching,
    Ready { paths: Vec<PathBuf> },
    Failed,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ClipboardNoticeKind {
    Syncing,
    Ready,
    TooLarge,
    Failed,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardNotice {
    pub kind: ClipboardNoticeKind,
    pub label: String,
    pub bytes: u64,
    pub percent: Option<u8>,
    pub message: String,
}

struct RemoteClipboardOffer {
    session: u64,
    offer: ClipboardOffer,
    status: RemoteClipboardStatus,
    fetch_cancel: CancellationToken,
    apply_on_ready: bool,
    applied: bool,
    sync_notified: bool,
    large_notified: bool,
    reapply_count: u8,
}

struct ClipboardState {
    seeded_session: Option<u64>,
    last_observed_seq: Option<u64>,
    last_written_seq: Option<u64>,
    entry_guard_until: Option<tokio::time::Instant>,
    last_entry_at: Option<tokio::time::Instant>,
    local_offer: Option<LocalClipboardOffer>,
    remote_offer: Option<RemoteClipboardOffer>,
}

pub(crate) struct ClipboardCoordinator {
    cache_root: PathBuf,
    backend: Arc<dyn ClipboardBackend>,
    state: Mutex<ClipboardState>,
    notices: watch::Sender<Option<ClipboardNotice>>,
}

impl ClipboardCoordinator {
    pub(crate) fn new(cache_root: PathBuf, backend: Arc<dyn ClipboardBackend>) -> Self {
        let (notices, _) = watch::channel(None);
        Self {
            cache_root,
            backend,
            state: Mutex::new(ClipboardState {
                seeded_session: None,
                last_observed_seq: None,
                last_written_seq: None,
                entry_guard_until: None,
                last_entry_at: None,
                local_offer: None,
                remote_offer: None,
            }),
            notices,
        }
    }

    pub(crate) fn subscribe_notice(&self) -> watch::Receiver<Option<ClipboardNotice>> {
        self.notices.subscribe()
    }

    pub(crate) fn current_notice(&self) -> Option<ClipboardNotice> {
        self.notices.borrow().clone()
    }

    pub(crate) fn clear_notice(&self) {
        self.notices.send_replace(None);
    }

    pub(crate) fn clear_syncing_notice(&self) {
        if self
            .notices
            .borrow()
            .as_ref()
            .is_some_and(|n| n.kind == ClipboardNoticeKind::Syncing)
        {
            self.notices.send_replace(None);
        }
    }

    fn emit_notice(&self, kind: ClipboardNoticeKind, label: String, bytes: u64, message: String) {
        let percent = (kind == ClipboardNoticeKind::Syncing).then_some(0);
        self.notices.send_replace(Some(ClipboardNotice {
            kind,
            label,
            bytes,
            percent,
            message,
        }));
    }

    fn update_sync_progress(&self, label: &str, bytes: u64, completed: u64) {
        let pct = if bytes == 0 {
            100
        } else {
            ((completed.min(bytes).saturating_mul(100)) / bytes).min(99) as u8
        };
        let current = self.notices.borrow().clone();
        if let Some(mut notice) = current {
            if notice.kind == ClipboardNoticeKind::Syncing && notice.percent != Some(pct) {
                notice.percent = Some(pct);
                notice.message = format!(
                    "正在同步剪贴板文件「{label}」（{pct}% · {}）",
                    format_bytes(bytes)
                );
                self.notices.send_replace(Some(notice));
            }
        }
    }

    pub(crate) fn cleanup_cache(&self) {
        if self.cache_root.exists() {
            let _ = std::fs::remove_dir_all(&self.cache_root);
        }
    }
}

fn summarize_extensions(paths: &[PathBuf]) -> std::collections::BTreeMap<String, usize> {
    let mut counts = std::collections::BTreeMap::new();
    for path in paths {
        let key = if path.is_dir() {
            "(dir)".to_owned()
        } else {
            path.extension()
                .and_then(|e| e.to_str())
                .map(|e| e.to_ascii_lowercase())
                .filter(|e| !e.is_empty() && e.len() <= 16)
                .unwrap_or_else(|| "(none)".to_owned())
        };
        *counts.entry(key).or_insert(0) += 1;
    }
    counts
}

fn clipboard_sync_enabled(s: &Snapshot, peer: &Identity) -> bool {
    if !s.running
        || !s.connected
        || s.config.mode != OperationMode::Sharing
        || peer.clipboard_file_protocol != crate::clipboard_files::PROTOCOL
    {
        return false;
    }
    if s.config.role == "host" {
        s.config.clipboard
    } else {
        peer.clipboard
    }
}

fn path_in_cache(path: &Path, cache_root: &Path) -> bool {
    if path.starts_with(cache_root) {
        return true;
    }
    let canon_root = std::fs::canonicalize(cache_root).ok();
    let canon_path = std::fs::canonicalize(path).ok();
    if let (Some(root), Some(p)) = (canon_root, canon_path) {
        if p.starts_with(&root) {
            return true;
        }
        #[cfg(windows)]
        {
            let r = crate::clipboard_files::strip_windows_verbatim(&root.to_string_lossy())
                .to_ascii_lowercase();
            let c = crate::clipboard_files::strip_windows_verbatim(&p.to_string_lossy())
                .to_ascii_lowercase();
            if c == r || c.starts_with(&format!("{r}\\")) {
                return true;
            }
        }
    }
    false
}

fn format_bytes(bytes: u64) -> String {
    const MIB: f64 = 1024.0 * 1024.0;
    const GIB: f64 = 1024.0 * MIB;
    if bytes as f64 >= GIB {
        format!("{:.1} GB", bytes as f64 / GIB)
    } else if bytes >= 1024 * 1024 {
        format!("{:.1} MB", bytes as f64 / MIB)
    } else if bytes >= 1024 {
        format!("{:.0} KB", bytes as f64 / 1024.0)
    } else {
        format!("{bytes} B")
    }
}

fn text_matches_remote_offer(text: &str, offer: &ClipboardOffer, paths: &[PathBuf]) -> bool {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return false;
    }
    if trimmed == offer.label {
        return true;
    }
    let names: Vec<String> = paths
        .iter()
        .filter_map(|p| p.file_name().map(|n| n.to_string_lossy().into_owned()))
        .collect();
    if names.is_empty() {
        return false;
    }
    if names.len() == 1 && trimmed == names[0] {
        return true;
    }
    let lines: Vec<&str> = trimmed
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect();
    lines.len() == names.len() && lines.iter().all(|l| names.iter().any(|n| n == l))
}

impl Runtime {
    /// Cancel any in-flight clipboard file download/upload and dismiss the
    /// syncing notice immediately so users can abort accidental large copies.
    pub async fn cancel_clipboard_file_sync(self: &Arc<Self>) -> bool {
        let mut cancelled_label: Option<String> = None;
        {
            let mut st = self.clipboard.state.lock().await;
            if let Some(remote) = st.remote_offer.take() {
                if matches!(
                    remote.status,
                    RemoteClipboardStatus::Announced | RemoteClipboardStatus::Fetching
                ) {
                    remote.fetch_cancel.cancel();
                    cancelled_label = Some(remote.offer.label);
                } else {
                    st.remote_offer = Some(remote);
                }
            }
            if let Some(local) = st.local_offer.as_ref() {
                if !local.serve_cancel.is_cancelled() {
                    local.serve_cancel.cancel();
                    if cancelled_label.is_none() {
                        cancelled_label = Some(local.offer.label.clone());
                    }
                }
            }
        }
        let had_syncing_notice = self
            .clipboard
            .current_notice()
            .is_some_and(|n| n.kind == ClipboardNoticeKind::Syncing);
        self.clipboard.clear_syncing_notice();
        if cancelled_label.is_some() || had_syncing_notice {
            self.trace(
                "clipboard.syncCancelled",
                json!({"hadNotice": had_syncing_notice}),
            )
            .await;
            self.log("info", "已取消当前剪贴板文件同步").await;
            true
        } else {
            false
        }
    }

    pub(super) fn start_clipboard_watch(self: &Arc<Self>) {
        if !self.clipboard.backend.supported() {
            return;
        }
        let this = self.clone();
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_millis(250));
            interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
            let mut updates = this.updates.subscribe();
            loop {
                let active_link = {
                    let link = this.link.lock().await.clone();
                    match link {
                        Some(link) if this.current(&link) => {
                            let peer = link.peer.borrow().clone();
                            let s = this.snapshot().await;
                            peer.filter(|p| clipboard_sync_enabled(&s, p))
                                .map(|_| link)
                        }
                        _ => None,
                    }
                };
                let Some(link) = active_link else {
                    // Park on state changes (with a slow fallback) instead of
                    // waking every 250 ms while idle.
                    tokio::select! {
                        _ = this.shutdown.cancelled() => break,
                        res = updates.changed() => {
                            if res.is_err() {
                                break;
                            }
                        }
                        _ = tokio::time::sleep(Duration::from_secs(2)) => {}
                    }
                    continue;
                };
                tokio::select! {
                    _ = this.shutdown.cancelled() => break,
                    _ = interval.tick() => {}
                }
                if let Err(error) = this.poll_local_clipboard_once(&link).await {
                    this.trace(
                        "clipboard.watchError",
                        json!({"session":link.id,"error":format!("{error:#}")}),
                    )
                    .await;
                }
            }
        });
    }

    pub(super) async fn poll_local_clipboard_once(
        self: &Arc<Self>,
        link: &Arc<Link>,
    ) -> Result<()> {
        let backend = self.clipboard.backend.clone();
        let seq = tokio::task::spawn_blocking(move || backend.sequence()).await??;
        {
            let mut st = self.clipboard.state.lock().await;
            if st.seeded_session != Some(link.id) {
                // Seed initial sequence on session attach so stale files copied
                // before sharing started are not unexpectedly broadcast.
                st.seeded_session = Some(link.id);
                st.last_observed_seq = Some(seq);
                return Ok(());
            }
            if st.last_observed_seq == Some(seq) {
                return Ok(());
            }
            st.last_observed_seq = Some(seq);
            if st.last_written_seq == Some(seq) {
                return Ok(());
            }
        }

        let backend = self.clipboard.backend.clone();
        let (read_seq, files) = tokio::task::spawn_blocking(move || backend.read_files()).await??;
        {
            let mut st = self.clipboard.state.lock().await;
            st.last_observed_seq = Some(read_seq);
            if st.last_written_seq == Some(read_seq) {
                return Ok(());
            }
        }

        // Anti-loop #2: never re-announce paths materialized inside our own cache.
        if !files.is_empty()
            && files
                .iter()
                .any(|p| path_in_cache(p, &self.clipboard.cache_root))
        {
            self.trace(
                "clipboard.pollSkipped",
                json!({"session":link.id,"seq":read_seq,"reason":"inCache","fileCount":files.len()}),
            )
            .await;
            return Ok(());
        }

        if files.is_empty() {
            let clipboard_text = {
                let backend = self.clipboard.backend.clone();
                tokio::task::spawn_blocking(move || backend.read_text().ok().flatten())
                    .await
                    .ok()
                    .flatten()
            };
            enum EmptyAction {
                Ignore,
                Reapply { id: Uuid, paths: Vec<PathBuf> },
                Clear { clear_peer: bool },
            }
            let local_active = {
                let s = self.snapshot().await;
                s.active_device_id.as_deref() == Some(&s.device_id)
            };
            let (action, diag_guarded, diag_fetching, diag_echo, diag_has_remote, diag_has_local) = {
                let mut st = self.clipboard.state.lock().await;
                let guarded = st
                    .entry_guard_until
                    .is_some_and(|until| tokio::time::Instant::now() < until);
                let fetching_remote = st.remote_offer.as_ref().is_some_and(|r| {
                    r.session == link.id && matches!(r.status, RemoteClipboardStatus::Fetching)
                });
                let pending_unapplied_remote = st
                    .remote_offer
                    .as_ref()
                    .is_some_and(|r| r.session == link.id && !r.applied);
                let matches_filename_echo = st.remote_offer.as_ref().is_some_and(|r| {
                    r.session == link.id
                        && match &r.status {
                            RemoteClipboardStatus::Ready { paths } => clipboard_text
                                .as_deref()
                                .is_some_and(|t| text_matches_remote_offer(t, &r.offer, paths)),
                            _ => false,
                        }
                });
                let has_remote = st.remote_offer.as_ref().is_some_and(|r| r.session == link.id);
                let has_local = st.local_offer.as_ref().is_some_and(|l| l.session == link.id);
                let action = if fetching_remote || (!local_active && has_remote) || pending_unapplied_remote {
                    // Deskflow's kMsgDClipboard (e.g. Finder filename + icon bitmap)
                    // or background clipboard churn while input is still on the peer
                    // (or before we have applied a prefetched file offer on entry)
                    // must never cancel or discard the pending remote file offer.
                    EmptyAction::Ignore
                } else if guarded || matches_filename_echo {
                    if let Some(remote) = st.remote_offer.as_mut().filter(|r| r.session == link.id)
                    {
                        if let RemoteClipboardStatus::Ready { paths } = &remote.status {
                            if remote.reapply_count < 6 {
                                remote.reapply_count += 1;
                                EmptyAction::Reapply {
                                    id: remote.offer.id,
                                    paths: paths.clone(),
                                }
                            } else {
                                EmptyAction::Ignore
                            }
                        } else {
                            EmptyAction::Ignore
                        }
                    } else {
                        EmptyAction::Ignore
                    }
                } else {
                    if let Some(remote) = st.remote_offer.take() {
                        remote.fetch_cancel.cancel();
                        self.clipboard.clear_notice();
                    }
                    let had_local = st
                        .local_offer
                        .as_ref()
                        .is_some_and(|l| l.session == link.id);
                    if let Some(local) = st.local_offer.take() {
                        local.serve_cancel.cancel();
                    }
                    EmptyAction::Clear {
                        clear_peer: had_local,
                    }
                };
                (
                    action,
                    guarded,
                    fetching_remote,
                    matches_filename_echo,
                    has_remote,
                    has_local,
                )
            };
            let action_name = match &action {
                EmptyAction::Ignore => "ignore",
                EmptyAction::Reapply { .. } => "reapply",
                EmptyAction::Clear { clear_peer: true } => "clearPeer",
                EmptyAction::Clear { clear_peer: false } => "clearLocal",
            };
            if diag_has_remote || diag_has_local || diag_guarded {
                self.trace(
                    "clipboard.nonFileChange",
                    json!({
                        "session": link.id,
                        "seq": read_seq,
                        "action": action_name,
                        "guarded": diag_guarded,
                        "fetchingRemote": diag_fetching,
                        "matchesFilenameEcho": diag_echo,
                        "hasRemote": diag_has_remote,
                        "hasLocal": diag_has_local,
                    }),
                )
                .await;
            }
            match action {
                EmptyAction::Ignore => {}
                EmptyAction::Reapply { id, paths } => {
                    self.apply_remote_clipboard(link, id, paths, "reapply")
                        .await;
                }
                EmptyAction::Clear { clear_peer } => {
                    if clear_peer && self.current(link) {
                        let _ = link
                            .session
                            .request("clipboard-files-clear", json!({}), Duration::from_secs(5))
                            .await;
                        self.trace("clipboard.filesCleared", json!({"session":link.id}))
                            .await;
                    }
                }
            }
            return Ok(());
        }

        let extensions = summarize_extensions(&files);
        let file_count = files.len();

        // User copied real local files on this computer: discard any stale remote offer.
        {
            let mut st = self.clipboard.state.lock().await;
            if let Some(remote) = st.remote_offer.take() {
                remote.fetch_cancel.cancel();
                self.clipboard.clear_notice();
            }
        }

        let scan_cancel = link.session.closed.child_token();
        let prepared = match self.transfers.scan_clipboard(files, scan_cancel).await {
            Ok(prepared) => prepared,
            Err(error) => {
                self.trace(
                    "clipboard.scanSkipped",
                    json!({
                        "session": link.id,
                        "seq": read_seq,
                        "fileCount": file_count,
                        "extensions": extensions,
                        "error": format!("{error:#}"),
                    }),
                )
                .await;
                return Ok(());
            }
        };
        if !self.current(link) {
            return Ok(());
        }

        let offer = prepared.offer.clone();
        let should_announce = {
            let mut st = self.clipboard.state.lock().await;
            let same_as_current = st
                .local_offer
                .as_ref()
                .is_some_and(|l| l.session == link.id && l.offer.hash == offer.hash);
            if same_as_current {
                false
            } else {
                if let Some(prev) = st.local_offer.take() {
                    prev.serve_cancel.cancel();
                }
                st.local_offer = Some(LocalClipboardOffer {
                    session: link.id,
                    offer: offer.clone(),
                    manifest: prepared.manifest,
                    serve_cancel: link.session.closed.child_token(),
                });
                true
            }
        };
        if !should_announce {
            self.trace(
                "clipboard.announceSkipped",
                json!({"session":link.id,"seq":read_seq,"reason":"sameHash","entries":offer.entries,"bytes":offer.bytes}),
            )
            .await;
            return Ok(());
        }

        let announce_res = link
            .session
            .request(
                "clipboard-files-announce",
                serde_json::to_value(&offer)?,
                Duration::from_secs(5),
            )
            .await;
        self.trace(
            "clipboard.filesAnnounced",
            json!({
                "session": link.id,
                "id": offer.id,
                "seq": read_seq,
                "entries": offer.entries,
                "bytes": offer.bytes,
                "extensions": extensions,
                "autoSync": offer.auto_sync,
                "prefetch": offer.prefetch,
                "ok": announce_res.is_ok(),
                "error": announce_res.as_ref().err().map(|e| format!("{e:#}")),
            }),
        )
        .await;
        Ok(())
    }

    pub(super) async fn handle_clipboard_files_announce(
        self: &Arc<Self>,
        link: &Arc<Link>,
        offer: ClipboardOffer,
    ) -> Result<()> {
        let peer = link.peer.borrow().clone().context("尚未识别对端设备")?;
        let s = self.snapshot().await;
        ensure!(
            clipboard_sync_enabled(&s, &peer),
            "当前未启用跨设备剪贴板文件同步"
        );
        offer.validate()?;
        let fetch_now = offer.auto_sync
            && (offer.prefetch || s.active_device_id.as_deref() == Some(&s.device_id));
        let offer_id = offer.id;
        {
            let mut st = self.clipboard.state.lock().await;
            if let Some(prev) = st.remote_offer.take() {
                prev.fetch_cancel.cancel();
            }
            if let Some(local) = st.local_offer.take() {
                local.serve_cancel.cancel();
            }
            st.remote_offer = Some(RemoteClipboardOffer {
                session: link.id,
                offer: offer.clone(),
                status: if fetch_now {
                    RemoteClipboardStatus::Fetching
                } else {
                    RemoteClipboardStatus::Announced
                },
                fetch_cancel: link.session.closed.child_token(),
                apply_on_ready: s.active_device_id.as_deref() == Some(&s.device_id),
                applied: false,
                sync_notified: false,
                large_notified: false,
                reapply_count: 0,
            });
        }
        self.clipboard.clear_notice();
        self.trace(
            "clipboard.filesRemoteAnnounced",
            json!({
                "session":link.id,
                "id":offer_id,
                "entries":offer.entries,
                "bytes":offer.bytes,
                "autoSync":offer.auto_sync,
                "fetchNow":fetch_now,
            }),
        )
        .await;
        if fetch_now {
            let this = self.clone();
            let context = link.clone();
            tokio::spawn(async move {
                this.fetch_remote_clipboard(&context, offer_id).await;
            });
        }
        Ok(())
    }

    pub(super) async fn handle_clipboard_files_clear(&self, link: &Arc<Link>) -> Result<()> {
        let mut st = self.clipboard.state.lock().await;
        if let Some(remote) = st.remote_offer.take() {
            if remote.session == link.id {
                remote.fetch_cancel.cancel();
                self.clipboard.clear_notice();
            } else {
                st.remote_offer = Some(remote);
            }
        }
        Ok(())
    }

    pub(super) async fn handle_clipboard_files_pull(
        self: &Arc<Self>,
        link: &Arc<Link>,
        id: Uuid,
    ) -> Result<Invitation> {
        let peer = link.peer.borrow().clone().context("尚未识别对端设备")?;
        let s = self.snapshot().await;
        ensure!(
            clipboard_sync_enabled(&s, &peer),
            "当前未启用跨设备剪贴板文件同步"
        );
        let (offer, manifest, cancel) = {
            let st = self.clipboard.state.lock().await;
            let local = st
                .local_offer
                .as_ref()
                .filter(|l| l.session == link.id && l.offer.id == id)
                .context("剪贴板文件已过期或被替换")?;
            ensure!(local.offer.auto_sync, "剪贴板文件超过自动同步上限");
            let manifest = local.manifest.clone().context("剪贴板文件清单不可用")?;
            (
                local.offer.to_offer(),
                manifest,
                local.serve_cancel.child_token(),
            )
        };
        let trace_rt = self.clone();
        let trace_session = link.id;
        let report: crate::transfer::ServeReport =
            Arc::new(move |outcome, error, elapsed_ms| {
                let rt = trace_rt.clone();
                tokio::spawn(async move {
                    rt.trace(
                        "clipboard.serveFinished",
                        json!({
                            "session": trace_session,
                            "id": id,
                            "outcome": outcome,
                            "elapsedMs": elapsed_ms,
                            "error": error,
                        }),
                    )
                    .await;
                });
            });
        let invite = self
            .transfers
            .serve_clipboard_with_report(offer, manifest, link.address, cancel, Some(report))
            .await?;
        self.trace(
            "clipboard.pullServed",
            json!({
                "session": link.id,
                "id": id,
                "port": invite.port,
                "entries": invite.offer.entries,
                "bytes": invite.offer.bytes,
            }),
        )
        .await;
        Ok(invite)
    }

    pub(super) fn spawn_clipboard_local_entry(self: &Arc<Self>, link: &Arc<Link>) {
        if !self.clipboard.backend.supported() {
            return;
        }
        let this = self.clone();
        let context = link.clone();
        tokio::spawn(async move {
            this.on_clipboard_local_entry(&context).await;
        });
    }

    pub(super) async fn on_clipboard_local_entry(self: &Arc<Self>, link: &Arc<Link>) {
        if !self.current(link) {
            return;
        }
        let Some(peer) = link.peer.borrow().clone() else {
            return;
        };
        if !clipboard_sync_enabled(&self.snapshot().await, &peer) {
            return;
        }
        enum Action {
            None,
            NotifyLarge { label: String, bytes: u64 },
            NotifySyncing { label: String, bytes: u64 },
            Fetch { id: Uuid, label: String, bytes: u64 },
            ApplyReady { id: Uuid, paths: Vec<PathBuf> },
        }
        let action = {
            let mut st = self.clipboard.state.lock().await;
            let now = tokio::time::Instant::now();
            if st
                .last_entry_at
                .is_some_and(|prev| now.saturating_duration_since(prev) < Duration::from_millis(50))
            {
                return;
            }
            st.last_entry_at = Some(now);
            // Deskflow's kMsgDClipboard carrying Finder filename + TIFF icon
            // can take 1-3s to arrive on Windows after screen entry.
            st.entry_guard_until = Some(now + Duration::from_millis(3500));
            match st.remote_offer.as_mut().filter(|r| r.session == link.id) {
                None => Action::None,
                Some(remote) if !remote.offer.auto_sync => {
                    if !remote.large_notified {
                        remote.large_notified = true;
                        Action::NotifyLarge {
                            label: remote.offer.label.clone(),
                            bytes: remote.offer.bytes,
                        }
                    } else {
                        Action::None
                    }
                }
                Some(remote) => {
                    remote.apply_on_ready = true;
                    match &remote.status {
                        RemoteClipboardStatus::Announced | RemoteClipboardStatus::Failed => {
                            remote.status = RemoteClipboardStatus::Fetching;
                            remote.sync_notified = true;
                            Action::Fetch {
                                id: remote.offer.id,
                                label: remote.offer.label.clone(),
                                bytes: remote.offer.bytes,
                            }
                        }
                        RemoteClipboardStatus::Ready { paths } => Action::ApplyReady {
                            id: remote.offer.id,
                            paths: paths.clone(),
                        },
                        RemoteClipboardStatus::Fetching => {
                            if !remote.sync_notified {
                                remote.sync_notified = true;
                                Action::NotifySyncing {
                                    label: remote.offer.label.clone(),
                                    bytes: remote.offer.bytes,
                                }
                            } else {
                                Action::None
                            }
                        }
                    }
                }
            }
        };
        let action_label = match &action {
            Action::None => "none",
            Action::NotifyLarge { .. } => "notifyLarge",
            Action::NotifySyncing { .. } => "notifySyncing",
            Action::Fetch { .. } => "fetch",
            Action::ApplyReady { .. } => "applyReady",
        };
        if action_label != "none" {
            self.trace(
                "clipboard.localEntry",
                json!({"session":link.id,"action":action_label}),
            )
            .await;
        }
        match action {
            Action::None => {}
            Action::NotifyLarge { label, bytes } => {
                let message = format!(
                    "对端剪贴板文件「{label}」（{}）超过自动同步上限（{}），请通过文件发送传输",
                    format_bytes(bytes),
                    format_bytes(CLIPBOARD_AUTO_MAX_BYTES)
                );
                self.clipboard.emit_notice(
                    ClipboardNoticeKind::TooLarge,
                    label,
                    bytes,
                    message.clone(),
                );
                self.log("info", &message).await;
            }
            Action::NotifySyncing { label, bytes } => {
                let message = format!(
                    "正在同步剪贴板文件「{label}」（{}），完成后可粘贴",
                    format_bytes(bytes)
                );
                self.clipboard.emit_notice(
                    ClipboardNoticeKind::Syncing,
                    label,
                    bytes,
                    message.clone(),
                );
                self.log("info", &message).await;
            }
            Action::Fetch { id, label, bytes } => {
                let message = format!(
                    "正在同步剪贴板文件「{label}」（{}），完成后可粘贴",
                    format_bytes(bytes)
                );
                self.clipboard.emit_notice(
                    ClipboardNoticeKind::Syncing,
                    label,
                    bytes,
                    message.clone(),
                );
                self.log("info", &message).await;
                self.fetch_remote_clipboard(link, id).await;
            }
            Action::ApplyReady { id, paths } => {
                // Wait briefly for Deskflow's own screen-entry text clipboard
                // sync (kMsgDClipboard) to finish before writing file URLs /
                // CF_HDROP so Deskflow does not overwrite our file clipboard.
                tokio::time::sleep(Duration::from_millis(160)).await;
                self.apply_remote_clipboard(link, id, paths, "entry").await;
            }
        }
    }

    async fn fetch_remote_clipboard(self: &Arc<Self>, link: &Arc<Link>, offer_id: Uuid) {
        let cancel = {
            let st = self.clipboard.state.lock().await;
            match st
                .remote_offer
                .as_ref()
                .filter(|r| r.session == link.id && r.offer.id == offer_id)
            {
                Some(r) => r.fetch_cancel.child_token(),
                None => return,
            }
        };
        let started = std::time::Instant::now();
        let invite_value = match link
            .session
            .request(
                "clipboard-files-pull",
                json!(offer_id),
                Duration::from_secs(10),
            )
            .await
        {
            Ok(v) => v,
            Err(error) => {
                self.mark_remote_clipboard_failed(
                    link.id,
                    offer_id,
                    "pullRpc",
                    None,
                    started.elapsed().as_millis(),
                    &format!("{error:#}"),
                )
                .await;
                return;
            }
        };
        let invite: Invitation = match serde_json::from_value(invite_value) {
            Ok(i) => i,
            Err(error) => {
                self.mark_remote_clipboard_failed(
                    link.id,
                    offer_id,
                    "parseInvite",
                    None,
                    started.elapsed().as_millis(),
                    &format!("{error:#}"),
                )
                .await;
                return;
            }
        };
        let invite_port = invite.port;
        let dest = self.clipboard.cache_root.join(offer_id.to_string());
        let progress_rt = self.clone();
        let progress_label = invite.offer.label.clone();
        let progress_total = invite.offer.bytes;
        let last_update = std::sync::Mutex::new((0u8, std::time::Instant::now()));
        let progress: crate::transfer::Progress = Arc::new(move |completed, _| {
            let pct = if progress_total == 0 {
                100
            } else {
                ((completed.min(progress_total).saturating_mul(100)) / progress_total).min(99) as u8
            };
            if let Ok(mut guard) = last_update.lock() {
                if pct >= guard.0.saturating_add(5)
                    || (pct != guard.0 && guard.1.elapsed() >= Duration::from_millis(150))
                {
                    *guard = (pct, std::time::Instant::now());
                    drop(guard);
                    progress_rt
                        .clipboard
                        .update_sync_progress(&progress_label, progress_total, completed);
                    progress_rt.publish();
                }
            }
        });
        let received = self
            .transfers
            .fetch_clipboard(invite, link.address, dest.clone(), cancel, progress)
            .await;
        match received {
            Ok(paths) => {
                let cache_root = self.clipboard.cache_root.clone();
                let keep = dest.clone();
                let _ = tokio::task::spawn_blocking(move || {
                    prune_clipboard_cache(&cache_root, Some(&keep));
                })
                .await;

                let (still_current, apply_on_ready) = {
                    let mut st = self.clipboard.state.lock().await;
                    if let Some(remote) = st
                        .remote_offer
                        .as_mut()
                        .filter(|r| r.session == link.id && r.offer.id == offer_id)
                    {
                        remote.status = RemoteClipboardStatus::Ready {
                            paths: paths.clone(),
                        };
                        (true, remote.apply_on_ready)
                    } else {
                        (false, false)
                    }
                };
                if !still_current {
                    self.clipboard.clear_syncing_notice();
                    let _ = tokio::fs::remove_dir_all(&dest).await;
                    self.trace(
                        "clipboard.fetchDiscarded",
                        json!({"session":link.id,"id":offer_id,"port":invite_port,"elapsedMs":started.elapsed().as_millis()}),
                    )
                    .await;
                    return;
                }
                self.trace(
                    "clipboard.filesFetched",
                    json!({
                        "session": link.id,
                        "id": offer_id,
                        "port": invite_port,
                        "count": paths.len(),
                        "elapsedMs": started.elapsed().as_millis(),
                    }),
                )
                .await;
                let s = self.snapshot().await;
                if self.current(link)
                    && (apply_on_ready || s.active_device_id.as_deref() == Some(&s.device_id))
                {
                    // Respect the initial 160ms post-entry Deskflow clipboard window.
                    let wait = {
                        let st = self.clipboard.state.lock().await;
                        st.last_entry_at.and_then(|at| {
                            (at + Duration::from_millis(160))
                                .checked_duration_since(tokio::time::Instant::now())
                        })
                    };
                    if let Some(delay) = wait {
                        tokio::time::sleep(delay).await;
                    }
                    self.apply_remote_clipboard(link, offer_id, paths, "fetched")
                        .await;
                } else {
                    self.clipboard.clear_syncing_notice();
                }
            }
            Err(error) => {
                self.mark_remote_clipboard_failed(
                    link.id,
                    offer_id,
                    "fetchWire",
                    Some(invite_port),
                    started.elapsed().as_millis(),
                    &format!("{error:#}"),
                )
                .await;
            }
        }
    }

    async fn mark_remote_clipboard_failed(
        &self,
        session: u64,
        offer_id: Uuid,
        stage: &str,
        port: Option<u16>,
        elapsed_ms: u128,
        error: &str,
    ) {
        let notify = {
            let mut st = self.clipboard.state.lock().await;
            if let Some(remote) = st
                .remote_offer
                .as_mut()
                .filter(|r| r.session == session && r.offer.id == offer_id)
            {
                remote.status = RemoteClipboardStatus::Failed;
                if remote.sync_notified {
                    remote.sync_notified = false;
                    Some((remote.offer.label.clone(), remote.offer.bytes))
                } else {
                    None
                }
            } else {
                None
            }
        };
        if let Some((label, bytes)) = notify {
            let message = format!("剪贴板文件「{label}」同步失败，请重试或改用文件发送");
            self.clipboard
                .emit_notice(ClipboardNoticeKind::Failed, label, bytes, message.clone());
            self.log("error", &message).await;
        } else {
            self.clipboard.clear_syncing_notice();
        }
        self.trace(
            "clipboard.filesFailed",
            json!({
                "session": session,
                "id": offer_id,
                "stage": stage,
                "port": port,
                "elapsedMs": elapsed_ms,
                "error": error,
            }),
        )
        .await;
    }

    async fn apply_remote_clipboard(
        &self,
        link: &Arc<Link>,
        offer_id: Uuid,
        paths: Vec<PathBuf>,
        trigger: &str,
    ) {
        if !self.current(link) || !self.clipboard.backend.supported() {
            self.clipboard.clear_syncing_notice();
            self.trace(
                "clipboard.filesApplySkipped",
                json!({"session":link.id,"id":offer_id,"trigger":trigger,"reason":"sessionOrUnsupported"}),
            )
            .await;
            return;
        }
        let still_valid = {
            let st = self.clipboard.state.lock().await;
            st.remote_offer
                .as_ref()
                .is_some_and(|r| r.session == link.id && r.offer.id == offer_id)
        };
        if !still_valid {
            self.clipboard.clear_syncing_notice();
            self.trace(
                "clipboard.filesApplySkipped",
                json!({"session":link.id,"id":offer_id,"trigger":trigger,"reason":"offerReplaced"}),
            )
            .await;
            return;
        }
        if !paths.iter().all(|p| p.exists()) {
            self.clipboard.clear_syncing_notice();
            self.trace(
                "clipboard.filesApplySkipped",
                json!({"session":link.id,"id":offer_id,"trigger":trigger,"reason":"cachedPathsMissing","count":paths.len()}),
            )
            .await;
            return;
        }
        let backend = self.clipboard.backend.clone();
        let write_paths = paths.clone();
        let result = tokio::task::spawn_blocking(move || backend.write_files(&write_paths)).await;
        match result {
            Ok(Ok(seq)) => {
                let mut st = self.clipboard.state.lock().await;
                st.last_written_seq = Some(seq);
                st.last_observed_seq = Some(seq);
                let notify_ready = if let Some(remote) = st
                    .remote_offer
                    .as_mut()
                    .filter(|r| r.session == link.id && r.offer.id == offer_id)
                {
                    remote.apply_on_ready = false;
                    remote.applied = true;
                    if trigger == "entry" {
                        remote.reapply_count = 0;
                    }
                    if remote.sync_notified {
                        remote.sync_notified = false;
                        Some((remote.offer.label.clone(), remote.offer.bytes))
                    } else {
                        None
                    }
                } else {
                    None
                };
                if trigger == "reapply" {
                    // Keep guard active until it naturally expires: Deskflow
                    // syncs both Clipboard (0) and Selection (1) separately.
                }
                drop(st);
                if let Some((label, bytes)) = notify_ready {
                    let message = format!("剪贴板文件「{label}」已就绪，现在可以粘贴");
                    self.clipboard.emit_notice(
                        ClipboardNoticeKind::Ready,
                        label,
                        bytes,
                        message.clone(),
                    );
                    self.log("success", &message).await;
                }
                self.trace(
                    "clipboard.filesApplied",
                    json!({
                        "session": link.id,
                        "id": offer_id,
                        "count": paths.len(),
                        "trigger": trigger,
                        "seq": seq,
                    }),
                )
                .await;
            }
            Ok(Err(error)) => {
                self.clipboard.clear_syncing_notice();
                self.trace(
                    "clipboard.filesApplyFailed",
                    json!({"session":link.id,"id":offer_id,"error":format!("{error:#}")}),
                )
                .await;
            }
            Err(error) => {
                self.clipboard.clear_syncing_notice();
                self.trace(
                    "clipboard.filesApplyFailed",
                    json!({"session":link.id,"id":offer_id,"error":format!("{error:#}")}),
                )
                .await;
            }
        }
    }

    pub(super) async fn clear_clipboard_session(&self) {
        let mut st = self.clipboard.state.lock().await;
        st.seeded_session = None;
        st.entry_guard_until = None;
        st.last_entry_at = None;
        if let Some(local) = st.local_offer.take() {
            local.serve_cancel.cancel();
        }
        if let Some(remote) = st.remote_offer.take() {
            remote.fetch_cancel.cancel();
        }
        self.clipboard.clear_notice();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex as StdMutex;

    struct MockClipboard {
        state: StdMutex<(u64, Vec<PathBuf>)>,
    }

    impl MockClipboard {
        fn new() -> Arc<Self> {
            Arc::new(Self {
                state: StdMutex::new((1, Vec::new())),
            })
        }
        fn set(&self, files: Vec<PathBuf>) -> u64 {
            let mut g = self.state.lock().unwrap();
            g.0 += 1;
            g.1 = files;
            g.0
        }
        fn current(&self) -> (u64, Vec<PathBuf>) {
            self.state.lock().unwrap().clone()
        }
    }

    impl ClipboardBackend for MockClipboard {
        fn supported(&self) -> bool {
            true
        }
        fn sequence(&self) -> Result<u64> {
            Ok(self.state.lock().unwrap().0)
        }
        fn read_files(&self) -> Result<(u64, Vec<PathBuf>)> {
            Ok(self.state.lock().unwrap().clone())
        }
        fn write_files(&self, paths: &[PathBuf]) -> Result<u64> {
            Ok(self.set(paths.to_vec()))
        }
    }

    fn peer_identity(id: Uuid, role: &str, clipboard: bool) -> Identity {
        Identity {
            display_method: DisplayMethod::Ddc,
            output_protocol: 1,
            file_protocol: 1,
            clipboard_file_protocol: crate::clipboard_files::PROTOCOL,
            audio_protocol: crate::audio::PROTOCOL,
            audio_capture_supported: true,
            lock_control: false,
            app_version: env!("CARGO_PKG_VERSION").into(),
            id,
            name: "Peer".into(),
            platform: "darwin".into(),
            fingerprint: "a".repeat(64),
            role: role.into(),
            local_input: 17,
            peer_input: 15,
            shortcut: "control+alt+F10".into(),
            modifier_mapping: ModifierMapping::Original,
            clipboard,
            clipboard_megabytes: 4,
            deskflow_port: 24801,
            layout_version: 1,
            layout_side: "left".into(),
            cross_screen_video: "manual".into(),
            retained_display: true,
        }
    }

    #[tokio::test]
    async fn end_to_end_clipboard_copy_syncs_files_on_screen_entry_without_looping() {
        let host_dir = tempfile::tempdir().unwrap();
        let client_dir = tempfile::tempdir().unwrap();
        let src_dir = tempfile::tempdir().unwrap();
        let sample = src_dir.path().join("hello.txt");
        std::fs::write(&sample, b"cross-machine paste payload").unwrap();

        let host_clip = MockClipboard::new();
        let client_clip = MockClipboard::new();
        let host = super::super::pointer_bridge::tests::fixture_with_clipboard(
            host_dir.path(),
            "host",
            host_clip.clone(),
        );
        let client = super::super::pointer_bridge::tests::fixture_with_clipboard(
            client_dir.path(),
            "client",
            client_clip.clone(),
        );
        let host_id = Uuid::parse_str(&host.snapshot().await.device_id).unwrap();
        let client_id = Uuid::parse_str(&client.snapshot().await.device_id).unwrap();

        // Pair two live encrypted control sessions over loopback.
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let key = [9u8; 32];
        let server_task = tokio::spawn(async move {
            let (sock, _) = listener.accept().await.unwrap();
            let wire = crate::protocol::Wire::handshake(sock, key, true)
                .await
                .unwrap();
            crate::session::Session::spawn(wire)
        });
        let client_sock = tokio::net::TcpStream::connect(addr).await.unwrap();
        let client_wire = crate::protocol::Wire::handshake(client_sock, key, false)
            .await
            .unwrap();
        let (client_session, mut client_rx) = crate::session::Session::spawn(client_wire);
        let (host_session, mut host_rx) = server_task.await.unwrap();

        let host_link = Arc::new(Link {
            id: 1,
            epoch: 1,
            address: std::net::IpAddr::V4(std::net::Ipv4Addr::LOCALHOST),
            session: host_session,
            peer: watch::channel(Some(peer_identity(client_id, "client", true))).0,
            input_generation: AtomicU64::new(1),
            input_entries: AtomicU64::new(0),
        });
        let client_link = Arc::new(Link {
            id: 1,
            epoch: 1,
            address: std::net::IpAddr::V4(std::net::Ipv4Addr::LOCALHOST),
            session: client_session,
            peer: watch::channel(Some(peer_identity(host_id, "host", true))).0,
            input_generation: AtomicU64::new(1),
            input_entries: AtomicU64::new(0),
        });
        *host.link.lock().await = Some(host_link.clone());
        *client.link.lock().await = Some(client_link.clone());
        host.inner.lock().await.state.connected = true;
        host.inner.lock().await.state.active_device_id = Some(host_id.to_string());
        client.inner.lock().await.state.connected = true;
        client.inner.lock().await.state.active_device_id = Some(host_id.to_string());

        let h_rt = host.clone();
        let h_l = host_link.clone();
        let host_rpc = tokio::spawn(async move {
            while let Some(msg) = host_rx.recv().await {
                if let crate::session::Incoming::Request {
                    id,
                    method,
                    payload,
                } = msg
                {
                    let res = h_rt.request(&h_l, &method, payload).await;
                    let _ = h_l.session.reply(id, res).await;
                }
            }
        });
        let c_rt = client.clone();
        let c_l = client_link.clone();
        let client_rpc = tokio::spawn(async move {
            while let Some(msg) = client_rx.recv().await {
                if let crate::session::Incoming::Request {
                    id,
                    method,
                    payload,
                } = msg
                {
                    let res = c_rt.request(&c_l, &method, payload).await;
                    let _ = c_l.session.reply(id, res).await;
                }
            }
        });

        // 1. Initial seed does not announce stale clipboard.
        host.poll_local_clipboard_once(&host_link).await.unwrap();
        client
            .poll_local_clipboard_once(&client_link)
            .await
            .unwrap();

        // 2. Host copies `hello.txt` -> announces -> client prefetches into cache.
        host_clip.set(vec![sample.clone()]);
        host.poll_local_clipboard_once(&host_link).await.unwrap();

        // Wait until client finishes prefetching into Ready state.
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                {
                    let st = client.clipboard.state.lock().await;
                    if matches!(
                        st.remote_offer.as_ref().map(|r| &r.status),
                        Some(RemoteClipboardStatus::Ready { .. })
                    ) {
                        break;
                    }
                }
                tokio::time::sleep(Duration::from_millis(15)).await;
            }
        })
        .await
        .unwrap();

        // 3. Cursor enters client (simulating Deskflow overwriting text clipboard
        //    right after entry; our entry handler must still apply CF_HDROP/NSURL).
        client.inner.lock().await.state.active_device_id = Some(client_id.to_string());
        let entry_task = {
            let c = client.clone();
            let l = client_link.clone();
            tokio::spawn(async move {
                c.on_clipboard_local_entry(&l).await;
            })
        };
        tokio::time::sleep(Duration::from_millis(30)).await;
        // Simulate Deskflow kMsgDClipboard wiping text clipboard right after entry.
        client_clip.set(Vec::new());
        client
            .poll_local_clipboard_once(&client_link)
            .await
            .unwrap();
        entry_task.await.unwrap();

        let (_, written) = client_clip.current();
        assert_eq!(written.len(), 1);
        assert!(written[0].ends_with("hello.txt"));
        assert_eq!(
            std::fs::read(&written[0]).unwrap(),
            b"cross-machine paste payload"
        );

        // 4. Anti-loop: polling client clipboard after our write must NOT echo back to host.
        client
            .poll_local_clipboard_once(&client_link)
            .await
            .unwrap();
        assert!(client.clipboard.state.lock().await.local_offer.is_none());

        // 5. Copying plain text on host clears remote offer on client.
        host_clip.set(Vec::new());
        host.poll_local_clipboard_once(&host_link).await.unwrap();
        assert!(client.clipboard.state.lock().await.remote_offer.is_none());

        host_link.session.close();
        client_link.session.close();
        let _ = host_rpc.await;
        let _ = client_rpc.await;
        host.transfers.shutdown().await;
        client.transfers.shutdown().await;
    }

    #[test]
    fn sync_progress_updates_notice_percentage_and_ignores_non_syncing_states() {
        let dir = tempfile::tempdir().unwrap();
        let coord = ClipboardCoordinator::new(dir.path().join("cache"), MockClipboard::new());
        // No active syncing notice: updates are ignored.
        coord.update_sync_progress("archive.zip", 1000, 500);
        assert!(coord.current_notice().is_none());

        // Active syncing notice: updates clamp percentage to 0..=99 and update message.
        coord.emit_notice(
            ClipboardNoticeKind::Syncing,
            "archive.zip".into(),
            1000,
            "正在同步".into(),
        );
        assert_eq!(coord.current_notice().unwrap().percent, Some(0));
        coord.update_sync_progress("archive.zip", 1000, 420);
        let mid = coord.current_notice().unwrap();
        assert_eq!(mid.percent, Some(42));
        assert!(mid.message.contains("42%"));
        coord.update_sync_progress("archive.zip", 1000, 1000);
        assert_eq!(coord.current_notice().unwrap().percent, Some(99));

        // Ready notice: progress updates must not overwrite it.
        coord.emit_notice(
            ClipboardNoticeKind::Ready,
            "archive.zip".into(),
            1000,
            "已就绪".into(),
        );
        coord.update_sync_progress("archive.zip", 1000, 500);
        let ready = coord.current_notice().unwrap();
        assert_eq!(ready.kind, ClipboardNoticeKind::Ready);
        assert_eq!(ready.percent, None);
    }

    #[tokio::test]
    async fn cancel_clipboard_file_sync_aborts_active_fetch_and_clears_notice() {
        let dir = tempfile::tempdir().unwrap();
        let rt = super::super::pointer_bridge::tests::fixture(dir.path(), "client");
        let fetch_cancel = CancellationToken::new();
        {
            let mut st = rt.clipboard.state.lock().await;
            st.remote_offer = Some(RemoteClipboardOffer {
                session: 1,
                offer: ClipboardOffer {
                    id: Uuid::new_v4(),
                    label: "huge.iso".into(),
                    entries: 1,
                    bytes: 2 * 1024 * 1024 * 1024,
                    hash: "a".repeat(64),
                    auto_sync: false,
                    prefetch: false,
                },
                status: RemoteClipboardStatus::Fetching,
                fetch_cancel: fetch_cancel.clone(),
                apply_on_ready: true,
                applied: false,
                sync_notified: true,
                large_notified: false,
                reapply_count: 0,
            });
        }
        rt.clipboard.emit_notice(
            ClipboardNoticeKind::Syncing,
            "huge.iso".into(),
            2 * 1024 * 1024 * 1024,
            "正在同步".into(),
        );
        assert!(rt.cancel_clipboard_file_sync().await);
        assert!(fetch_cancel.is_cancelled());
        assert!(rt.clipboard.current_notice().is_none());
        assert!(rt.clipboard.state.lock().await.remote_offer.is_none());
        // Calling again when idle is a safe no-op.
        assert!(!rt.cancel_clipboard_file_sync().await);
    }
}
