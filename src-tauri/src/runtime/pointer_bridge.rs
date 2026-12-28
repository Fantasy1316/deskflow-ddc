use super::*;

fn poll_landing_allowed(s: &Snapshot, command_pending: bool) -> bool {
    keep_mode(s)
        && s.engine == "ready"
        && s.active_device_id.as_deref() == Some(&s.device_id)
        && s.display_device_id.as_deref() == s.peer.as_ref().map(|p| p.id.as_str())
        && s.display_status != "uncertain"
        && !command_pending
}

impl Runtime {
    fn pointer_session_current(&self, id: u64) -> bool {
        self.active_session.load(Ordering::Acquire) == id
            && self.system_events.ready()
            && *self.topology_ready.borrow()
    }
    async fn shared_pointer_target(&self, link: &Link, position: f64) -> Result<Point> {
        let s = self.snapshot().await;
        ensure!(self.current(link), "共享会话已结束");
        ensure!(
            keep_mode(&s)
                && s.engine == "ready"
                && s.active_device_id.as_deref() == Some(&s.device_id)
                && s.display_device_id.as_deref() == Some(&s.device_id)
                && s.display_status != "uncertain",
            "本机共用屏画面或键鼠归属尚未就绪"
        );
        pointer::entry(&s.cursor_displays, local_side(&s), position)
    }
    pub(super) async fn place_shared_pointer(&self, link: &Link, position: f64) -> Result<()> {
        self.place_shared_pointer_after_entry(link, position, None)
            .await
    }
    pub(super) async fn place_shared_pointer_after_entry(
        &self,
        link: &Link,
        position: f64,
        entry: Option<Point>,
    ) -> Result<()> {
        let point = self.shared_pointer_target(link, position).await?;
        #[cfg(windows)]
        if let Some(expected) = entry {
            // After an F18 hotkey transfer, wait briefly for Deskflow Server's
            // asynchronous warpCursor(expected) to land before repositioning the
            // pointer, so Deskflow cannot overwrite our edge placement afterward.
            let initial = pointer::cursor().ok();
            let deadline = tokio::time::Instant::now() + Duration::from_millis(40);
            let mut settled = false;
            while tokio::time::Instant::now() < deadline {
                if !self.current(link) {
                    return Ok(());
                }
                if let Ok(current) = pointer::cursor() {
                    let near = (current.x - expected.x).abs() < 96.0
                        && (current.y - expected.y).abs() < 96.0;
                    if near || initial.is_some_and(|first| current != first) {
                        settled = true;
                        break;
                    }
                }
                tokio::time::sleep(Duration::from_millis(2)).await;
            }
            let _ = settled;
            ensure!(self.current(link), "共享会话已结束");
        }
        #[cfg(not(windows))]
        let _ = entry;
        self.platform.point(point.x, point.y).await
    }
    pub(super) async fn land(&self, id: u64) -> Result<()> {
        self.land_at(id, None).await
    }
    pub(super) async fn land_at(&self, id: u64, entry: Option<Point>) -> Result<()> {
        ensure!(self.pointer_session_current(id), "共享会话已结束");
        #[cfg(target_os = "macos")]
        {
            let s = self.snapshot().await;
            if let Some(panel) = self.receiver_visible_panel(&s) {
                // The bundled receiver reports only this visible screen to the
                // provider. Entry and every following packet share its bounds;
                // a delayed helper warp would race the native input stream.
                self.trace(
                    "input.receiverLandSkipped",
                    json!({
                        "session": id,
                        "entry": entry,
                        "cursor": pointer::cursor().ok(),
                        "panel": {"id": panel.id, "bounds": panel.bounds},
                    }),
                )
                .await;
                return Ok(());
            }
            // The provider's physical cursor is already returning natively.
            // Correct only its invisible aggregate-desktop landing, without
            // helper startup latency or a delayed second jump over user motion.
            // Receivers and explicit keyboard/video switches keep their paths.
            if s.config.role == "host" {
                let mut transitions = self.observed.subscribe();
                let retained =
                    &pointer::selected(&s.cursor_displays, &s.config.retained_display_id)
                        .context("所选独立屏幕不可用")?
                        .bounds;
                let side = local_side(&s);
                let point = pointer::retained::arrival(
                    &s.cursor_displays,
                    retained,
                    side,
                    entry,
                    || self.platform.return_cursor(entry.is_some()),
                    || self.pointer_session_current(id),
                )
                .await?;
                ensure!(self.pointer_session_current(id), "共享会话已结束");
                if point.is_some() {
                    let current = self.inner.lock().await;
                    // Topology refresh can run while awaiting native entry.
                    // Never apply a point computed for an obsolete layout.
                    if current.state.config.role != "host"
                        || current.state.cursor_displays != s.cursor_displays
                        || current.state.config.retained_display_id != s.config.retained_display_id
                        || local_side(&current.state) != side
                        || pointer::selected(
                            &current.state.cursor_displays,
                            &current.state.config.retained_display_id,
                        )
                        .is_none_or(|panel| &panel.bounds != retained)
                        || (entry.is_none()
                            && !poll_landing_allowed(
                                &current.state,
                                self.command_pending.load(Ordering::Acquire),
                            ))
                    {
                        return Ok(());
                    }
                    drop(current);
                    ensure!(self.pointer_session_current(id), "共享会话已结束");
                    // The native stream is independent of the effect queue.
                    // A rapid second crossing can already have left this Mac
                    // while its observer waits for our effects lock.
                    loop {
                        match transitions.try_recv() {
                            Ok((session, change)) if session == id && change.to != s.device_id => {
                                return Ok(())
                            }
                            Ok(_) => {}
                            Err(broadcast::error::TryRecvError::Empty) => break,
                            Err(_) => return Ok(()),
                        }
                    }
                    // Sample again after the state lock: user motion during
                    // contention must not be overwritten by an older point.
                    let Some(cursor) = self.platform.return_cursor(entry.is_some())? else {
                        return Ok(());
                    };
                    let Some(point) = pointer::retained::target(
                        &s.cursor_displays,
                        retained,
                        side,
                        entry,
                        cursor,
                    )?
                    else {
                        return Ok(());
                    };
                    ensure!(self.pointer_session_current(id), "共享会话已结束");
                    self.platform.return_point(point).await?;
                    self.trace(
                        "input.retainedEntry",
                        json!({"entry":entry,"position":point,"pictureVerified":false}),
                    )
                    .await;
                }
                return Ok(());
            }
        }
        #[cfg(windows)]
        {
            let s = self.snapshot().await;
            if s.config.role == "host" {
                let mut transitions = self.observed.subscribe();
                let retained =
                    &pointer::selected(&s.cursor_displays, &s.config.retained_display_id)
                        .context("所选独立屏幕不可用")?
                        .bounds;
                let side = local_side(&s);
                let point = pointer::retained::arrival(
                    &s.cursor_displays,
                    retained,
                    side,
                    entry,
                    || {
                        let cursor = pointer::cursor()?;
                        // Windows GetCursorPos cannot query Deskflow's cursor
                        // visibility. Ignore coordinates still parked far from
                        // the native entry point (e.g. virtual desktop center)
                        // until Deskflow's warpCursor lands or the user reaches
                        // the retained screen.
                        if let Some(expected) = entry {
                            if !retained.contains(cursor)
                                && ((cursor.x - expected.x).abs() >= 400.0
                                    || (cursor.y - expected.y).abs() >= 400.0)
                            {
                                return Ok(None);
                            }
                        }
                        Ok(Some(cursor))
                    },
                    || self.pointer_session_current(id),
                )
                .await?;
                ensure!(self.pointer_session_current(id), "共享会话已结束");
                if point.is_some() {
                    let current = self.inner.lock().await;
                    if current.state.config.role != "host"
                        || current.state.cursor_displays != s.cursor_displays
                        || current.state.config.retained_display_id != s.config.retained_display_id
                        || local_side(&current.state) != side
                        || pointer::selected(
                            &current.state.cursor_displays,
                            &current.state.config.retained_display_id,
                        )
                        .is_none_or(|panel| &panel.bounds != retained)
                        || (entry.is_none()
                            && !poll_landing_allowed(
                                &current.state,
                                self.command_pending.load(Ordering::Acquire),
                            ))
                    {
                        return Ok(());
                    }
                    drop(current);
                    ensure!(self.pointer_session_current(id), "共享会话已结束");
                    loop {
                        match transitions.try_recv() {
                            Ok((session, change)) if session == id && change.to != s.device_id => {
                                return Ok(())
                            }
                            Ok(_) => {}
                            Err(broadcast::error::TryRecvError::Empty) => break,
                            Err(_) => return Ok(()),
                        }
                    }
                    let cursor = pointer::cursor()?;
                    let Some(point) = pointer::retained::target(
                        &s.cursor_displays,
                        retained,
                        side,
                        entry,
                        cursor,
                    )?
                    else {
                        return Ok(());
                    };
                    ensure!(self.pointer_session_current(id), "共享会话已结束");
                    self.platform.point(point.x, point.y).await?;
                    self.trace(
                        "input.retainedEntry",
                        json!({"entry":entry,"observed":cursor,"position":point,"pictureVerified":false}),
                    )
                    .await;
                }
                return Ok(());
            }
        }
        #[cfg(not(target_os = "macos"))]
        let _ = entry;
        tokio::time::sleep(Duration::from_millis(80)).await;
        ensure!(self.pointer_session_current(id), "共享会话已结束");
        let s = self.snapshot().await;
        let b = &pointer::selected(&s.cursor_displays, &s.config.retained_display_id)
            .context("所选独立屏幕不可用")?
            .bounds;
        let side = local_side(&s);
        let before = pointer::cursor()?;
        let p = pointer::landing(b, before, side);
        self.trace(
            "input.receiverLanded",
            json!({
                "session": id,
                "role": s.config.role,
                "before": before,
                "target": p,
                "bounds": b,
                "side": side,
            }),
        )
        .await;
        self.platform.point(p.x, p.y).await
    }
    pub(super) async fn recover_pointer(&self, id: u64) -> Result<()> {
        tokio::time::sleep(Duration::from_millis(80)).await;
        ensure!(self.pointer_session_current(id), "共享会话已结束");
        let s = self.snapshot().await;
        if s.display_status == "uncertain" || s.display_device_id.as_deref() != Some(&s.device_id) {
            return Ok(());
        }
        let current = pointer::cursor()?;
        if let Some(point) = s
            .cursor_displays
            .iter()
            .map(|p| pointer::landing(&p.bounds, current, "off"))
            .min_by(|a, b| distance(*a, current).total_cmp(&distance(*b, current)))
        {
            self.platform.point(point.x, point.y).await?
        }
        Ok(())
    }
    pub(super) fn start_pointer_poll(self: &Arc<Self>) {
        let this = self.clone();
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_millis(16));
            interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
            let mut updates = this.updates.subscribe();
            let mut previous: Option<Point> = None;
            let mut cooldown = tokio::time::Instant::now();
            loop {
                // Sampling never clones the log history or starts a subprocess.
                let (running, selected) = {
                    let i = this.inner.lock().await;
                    let s = &i.state;
                    let enabled = keep_mode(s)
                        && s.engine == "ready"
                        && (!s.switching || this.switch_protection.settling())
                        && s.active_device_id.as_ref() == Some(&s.device_id)
                        && s.display_device_id.as_deref() == s.peer.as_ref().map(|p| p.id.as_str())
                        && !this.command_pending.load(Ordering::Acquire);
                    (
                        s.running
                            && s.config.mode == OperationMode::Sharing
                            && this.system_events.ready(),
                        if enabled {
                            pointer::selected(&s.cursor_displays, &s.config.retained_display_id)
                                .map(|panel| {
                                    (
                                        panel.clone(),
                                        local_side(s).to_owned(),
                                        (cfg!(target_os = "macos") || cfg!(windows))
                                            && s.config.role == "host",
                                    )
                                })
                        } else {
                            None
                        },
                    )
                };
                if !running || selected.is_none() {
                    previous = None;
                    // Ownership moved away (or sharing paused). Clear any
                    // prior outward-crossing cooldown so an immediate return
                    // back to this screen is never blind on the seam.
                    cooldown = tokio::time::Instant::now();
                    // Park on state changes (with a slow fallback) instead of
                    // waking at 60 Hz while idle.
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
                }
                tokio::select! {
                    _ = this.shutdown.cancelled() => break,
                    _ = interval.tick() => {}
                }
                if this.pointer_busy.load(Ordering::Acquire)
                    || tokio::time::Instant::now() < cooldown
                {
                    previous = None;
                    continue;
                }
                let Some((panel, side, fast_return)) = selected else {
                    previous = None;
                    continue;
                };
                let Ok(point) = pointer::cursor() else {
                    previous = None;
                    continue;
                };
                let position = previous.and_then(|p| pointer::seam(p, point, &panel.bounds, &side));
                previous = Some(point);
                if position.is_some() || !panel.bounds.contains(point) {
                    previous = None;
                    // Local return repair is not an outward crossing. Do not
                    // block an intentional immediate trip back to the peer for
                    // 650ms when a late native entry needed poll recovery.
                    cooldown = tokio::time::Instant::now()
                        + Duration::from_millis(if fast_return && position.is_none() {
                            16
                        } else {
                            650
                        });
                    this.pointer_busy.store(true, Ordering::Release);
                    let rt = this.clone();
                    tokio::spawn(async move {
                        if let Err(e) = rt.poll_effect(position).await {
                            rt.log("error", &e.to_string()).await;
                        }
                        rt.pointer_busy.store(false, Ordering::Release);
                    });
                }
            }
        });
    }
    pub(super) async fn refresh_topology(&self) -> Result<()> {
        let epoch = self.epoch.load(Ordering::Acquire);
        let generation = self.system_events.state().generation;
        let panels: Vec<Panel> = serde_json::from_value(self.platform.screens().await?)?;
        self.apply_topology_generation(epoch, generation, panels)
            .await;
        Ok(())
    }
    #[cfg(test)]
    pub(super) async fn apply_topology(&self, epoch: u64, panels: Vec<Panel>) {
        self.apply_topology_generation(epoch, self.system_events.state().generation, panels)
            .await;
    }
    async fn apply_topology_generation(&self, epoch: u64, generation: u64, panels: Vec<Panel>) {
        // Serialize against explicit stop/start so an old scan cannot suspend a
        // newly started session or re-enable sharing after the user stopped it.
        let _lifecycle = self.start_stop.lock().await;
        if self.epoch.load(Ordering::Acquire) != epoch
            || self.system_events.state().generation != generation
            || !self.system_events.ready()
        {
            return;
        }
        let mut i = self.inner.lock().await;
        if self.system_events.state().generation != generation || !self.system_events.ready() {
            return;
        }
        let sharing = i.state.running && i.state.config.mode == OperationMode::Sharing;
        let missing = sharing
            && !i.state.config.retained_display_id.is_empty()
            && pointer::selected(&panels, &i.state.config.retained_display_id).is_none();
        let changed = i.state.cursor_displays != panels;
        if changed {
            i.state.cursor_displays = panels;
            self.publish();
        }
        // Keep the engine's first-entry mapping in step with a live layout
        // change. The native reader independently rejects obsolete CG bounds.
        let was_ready = *self.topology_ready.borrow();
        self.topology_ready.send_if_modified(|ready| {
            if *ready == !missing {
                return false;
            }
            *ready = !missing;
            true
        });
        let route = changed.then(|| {
            self.update_primary_route(&i.state)?;
            self.update_receiver_route(&i.state)
        });
        drop(i);
        if let Some(Err(error)) = route {
            self.log("error", &format!("更新本机鼠标落点失败：{error:#}"))
                .await;
        }
        if missing {
            // Sleep can temporarily remove every active display. Release the
            // current input session, but keep the listener/retry loop and the
            // authoritative display source. Never start an engine while missing.
            if let Some(link) = self.link.lock().await.as_ref() {
                link.session.close();
            }
            if was_ready {
                self.log(
                    "info",
                    "所选独立屏幕暂不可用，已暂停键鼠共享；屏幕恢复后将自动重连",
                )
                .await;
            }
        } else if !was_ready && sharing {
            self.system_events.request_connection_check();
            self.display_recovery.lock().await.mark();
            self.log("info", "独立屏幕已恢复，正在自动重连").await;
        }
    }
    pub(super) async fn poll_effect(&self, position: Option<f64>) -> Result<()> {
        let link = self.link.lock().await.clone().context("共享会话已结束")?;
        let s = self.snapshot().await;
        if let Some(position) = position {
            self.trace(
                "input.seamTriggered",
                json!({
                    "session": link.id,
                    "role": s.config.role,
                    "position": position,
                    "cursor": pointer::cursor().ok(),
                    "side": local_side(&s),
                    "retainedDisplayId": s.config.retained_display_id,
                    "display": s.display_device_id,
                }),
            )
            .await;
            if s.config.role == "host" {
                self.keyboard_switch(&link, s.peer.context("对端未连接")?.id, Some(position))
                    .await
            } else {
                match link
                    .session
                    .request("cross-screen", json!(position), Duration::from_secs(15))
                    .await
                {
                    Ok(_) => Ok(()),
                    Err(error) => {
                        // A peer running an older build can reject a redundant
                        // cross-screen poll after Deskflow's native edge already
                        // moved input back to the host.
                        let current = self.snapshot().await;
                        if current.active_device_id.as_deref() != Some(&current.device_id) {
                            Ok(())
                        } else {
                            Err(error)
                        }
                    }
                }
            }
        } else {
            let _effects = self.effects.lock().await;
            let s = self.snapshot().await;
            // Sampling precedes this task and can be stale by the time it is
            // scheduled. Never let a poll warp input during an explicit move,
            // after a video change, or after the sharing session was replaced.
            if !self.current(&link)
                || !poll_landing_allowed(&s, self.command_pending.load(Ordering::Acquire))
            {
                return Ok(());
            }
            self.land(link.id).await
        }
    }
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;

    pub(in crate::runtime) fn fixture(directory: &std::path::Path, role: &str) -> Arc<Runtime> {
        fixture_with_clipboard(directory, role, crate::clipboard_files::system_backend())
    }

    pub(in crate::runtime) fn fixture_with_clipboard(
        directory: &std::path::Path,
        role: &str,
        backend: Arc<dyn crate::clipboard_files::ClipboardBackend>,
    ) -> Arc<Runtime> {
        let store = Store {
            directory: directory.into(),
            value: crate::store::Stored {
                version: 3,
                ddc_profiles: vec![],
                ddc_single_write_confirmed: std::collections::HashMap::new(),
                startup: crate::startup::Preferences::default(),
                id: uuid::Uuid::new_v4(),
                config: Config {
                    role: role.into(),
                    retained_display_id: "internal".into(),
                    ..Config::default()
                },
                trusted_peer: None,
                last_verified_address: None,
            },
            pairing: protocol::new_pairing(),
        };
        let diagnostics = Diagnostics::new(directory.join("logs"), store.pairing.clone()).unwrap();
        let mut state = Snapshot::new(&store, &diagnostics);
        state.running = true;
        state.listening = role == "host";
        state.control_connected("provider".into());
        state.display_device_id = Some("receiver".into());
        state.last_display_device_id = Some("receiver".into());
        state.display_status = "commanded".into();
        state.cursor_displays = panels();
        Arc::new(Runtime {
            transfers: crate::transfer::Manager::new(directory.join("transfers")).unwrap(),
            clipboard: super::clipboard_files::ClipboardCoordinator::new(
                directory.join("clipboard-cache"),
                backend,
            ),
            audio: crate::audio::AudioEngine::new(),
            updates: watch::channel(state.clone()).0,
            source_reminders: watch::channel(0).0,
            inner: Mutex::new(Inner {
                store,
                state,
                diagnostics,
                sequence: 0,
                diagnostic_line: None,
                short_pin: ShortPin::generate(),
                pending_short_pin: None,
                ddc_single_write_confirmed: std::collections::HashMap::new(),
                ddc_last_write: None,
            }),
            platform: Platform::new(directory.join("no-native-binaries")),
            discovery: Mutex::new(None),
            fingerprint: "a".repeat(64),
            directory: directory.into(),
            dirty: AtomicBool::new(false),
            epoch: AtomicU64::new(1),
            session_sequence: AtomicU64::new(1),
            active_session: AtomicU64::new(1),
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
            switch_protection: switch_protection::Protection::immediate(),
            effects: Mutex::new(()),
            command_pending: AtomicBool::new(false),
            keyboard_pending: AtomicU64::new(0),
            display_shape_failures: AtomicU64::new(0),
            start_stop: Mutex::new(()),
            observed: broadcast::channel(32).0,
            completed: broadcast::channel(32).0,
            shutdown: CancellationToken::new(),
        })
    }

    fn panels() -> Vec<Panel> {
        vec![Panel {
            id: "1".into(),
            name: "Built-in".into(),
            internal: true,
            bounds: pointer::Bounds {
                x: 0.0,
                y: 0.0,
                width: 1440.0,
                height: 900.0,
            },
        }]
    }

    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn native_return_preserves_motion_and_video_for_manual_keep_and_settling_follow() {
        use std::os::unix::fs::PermissionsExt;
        for video in ["manual", "keep", "follow"] {
            for method in [DisplayMethod::Ddc, DisplayMethod::Signal] {
                let dir = tempfile::tempdir().unwrap();
                let rt = fixture(dir.path(), "host");
                let local = rt.snapshot().await.device_id;
                {
                    let mut i = rt.inner.lock().await;
                    i.state.engine = "ready".into();
                    i.state.config.display_method = method;
                    i.state.config.retained_display_id = "1".into();
                    i.state.session_layout = Some(Layout {
                        host_side: "left".into(),
                        video: video.into(),
                    });
                    i.state.active_device_id = Some("receiver".into());
                    i.state.peer = Some(Peer {
                        id: "receiver".into(),
                        name: "Windows".into(),
                        platform: "win32".into(),
                        fingerprint: "a".repeat(64),
                        file_transfer: false,
                        lock_control: false,
                        input_configured: true,
                        retained_display: false,
                        modifier_mapping: ModifierMapping::Original,
                    });
                    i.state.cursor_displays = vec![
                        Panel {
                            id: "1".into(),
                            name: "Internal".into(),
                            internal: true,
                            bounds: pointer::Bounds {
                                x: 0.0,
                                y: 0.0,
                                width: 1512.0,
                                height: 982.0,
                            },
                        },
                        Panel {
                            id: "3".into(),
                            name: "Shared".into(),
                            internal: false,
                            bounds: pointer::Bounds {
                                x: 1512.0,
                                y: 80.0,
                                width: 1920.0,
                                height: 1080.0,
                            },
                        },
                    ];
                }
                let entry = Point {
                    x: 3426.0,
                    y: 600.0,
                };
                let moved = Point {
                    x: 3406.0,
                    y: 610.0,
                };
                rt.platform
                    .test_return_samples(vec![None, Some(entry), Some(moved), Some(moved)]);
                let helper = rt.platform.resources.join("native/bin/mac-hotkey");
                std::fs::create_dir_all(helper.parent().unwrap()).unwrap();
                std::fs::write(
                    &helper,
                    "#!/bin/sh\n[ \"$1\" = pointer ] || exit 9\necho \"$*\" >> \"$0.calls\"\n",
                )
                .unwrap();
                std::fs::set_permissions(&helper, std::fs::Permissions::from_mode(0o700)).unwrap();
                let (remote, mut requests) = attach_with_requests(&rt).await;
                let link = rt.link.lock().await.clone().unwrap();
                // Follow mode during display settling still permits an
                // independent visible screen return, without another write.
                let protection =
                    (video == "follow").then(|| rt.switch_protection.enter(None).unwrap());
                rt.observe_transition(
                    &link,
                    Transition {
                        from: "receiver".into(),
                        to: local.clone(),
                        position: Some(entry),
                    },
                )
                .await;
                let calls = std::fs::read_to_string(helper.with_extension("calls")).unwrap();
                let args: Vec<_> = calls.split_whitespace().collect();
                assert_eq!(args.len(), 3, "one movement-only correction");
                assert_eq!(args[0], "pointer");
                assert_eq!(args[1].parse::<f64>().unwrap(), 1485.0);
                assert!(
                    (args[2].parse::<f64>().unwrap() - (600.0 / 1159.0 * 981.0 + 10.0)).abs()
                        < 1e-9
                );
                let s = rt.snapshot().await;
                assert_eq!(s.active_device_id.as_ref(), Some(&local));
                assert_eq!(s.display_device_id.as_deref(), Some("receiver"));
                assert_eq!(s.display_status, "commanded");
                while let Ok(message) = requests.try_recv() {
                    assert!(
                        matches!(message, Incoming::Event { .. }),
                        "no peer landing or video request"
                    );
                }
                assert!(!rt.platform.mac_ddc_helper().exists());
                // A duplicate transition and the ordinary pointer poll must
                // never pull a cursor already inside the retained screen back.
                rt.platform.test_return_samples(vec![Some(Point {
                    x: 1400.0,
                    y: 500.0,
                })]);
                rt.observe_transition(
                    &link,
                    Transition {
                        from: "receiver".into(),
                        to: local.clone(),
                        position: Some(entry),
                    },
                )
                .await;
                rt.land(link.id).await.unwrap();
                assert_eq!(
                    std::fs::read_to_string(helper.with_extension("calls")).unwrap(),
                    calls
                );
                rt.active_session.store(link.id + 1, Ordering::Release);
                assert!(rt.land_at(link.id, Some(entry)).await.is_err());
                assert_eq!(
                    std::fs::read_to_string(helper.with_extension("calls")).unwrap(),
                    calls
                );
                drop(protection);
                remote.close();
            }
        }
    }

    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn queued_pointer_poll_rechecks_ownership_video_and_command_admission() {
        let dir = tempfile::tempdir().unwrap();
        let rt = fixture(dir.path(), "host");
        let local = rt.snapshot().await.device_id;
        {
            let mut i = rt.inner.lock().await;
            i.state.engine = "ready".into();
            i.state.active_device_id = Some(local.clone());
            i.state.session_layout = Some(Layout {
                host_side: "left".into(),
                video: "manual".into(),
            });
            i.state.peer = Some(Peer {
                id: "receiver".into(),
                name: "Windows".into(),
                platform: "win32".into(),
                fingerprint: "a".repeat(64),
                file_transfer: false,
                lock_control: false,
                input_configured: true,
                retained_display: false,
                modifier_mapping: ModifierMapping::Original,
            });
        }
        let remote = attach(&rt).await;
        for blocked in [
            "command",
            "input",
            "video",
            "uncertain",
            "engine",
            "follow",
            "topology",
        ] {
            let effects = rt.effects.lock().await;
            let polling = rt.clone();
            let task = tokio::spawn(async move { polling.poll_effect(None).await });
            tokio::task::yield_now().await;
            let original = rt.snapshot().await;
            match blocked {
                "command" => rt.command_pending.store(true, Ordering::Release),
                "input" => rt.inner.lock().await.state.active_device_id = Some("receiver".into()),
                "video" => rt.inner.lock().await.state.display_device_id = Some(local.clone()),
                "uncertain" => rt.inner.lock().await.state.display_status = "uncertain".into(),
                "engine" => rt.inner.lock().await.state.engine = "starting".into(),
                "follow" => {
                    rt.inner
                        .lock()
                        .await
                        .state
                        .session_layout
                        .as_mut()
                        .unwrap()
                        .video = "follow".into()
                }
                "topology" => {
                    rt.topology_ready.send_replace(false);
                }
                _ => unreachable!(),
            }
            rt.platform.test_return_samples(vec![Some(Point {
                x: 2000.0,
                y: 500.0,
            })]);
            drop(effects);
            // No helper exists: a stale poll attempting a warp would fail.
            task.await.unwrap().unwrap();
            rt.inner.lock().await.state = original;
            rt.command_pending.store(false, Ordering::Release);
            rt.topology_ready.send_replace(true);
        }
        remote.close();
    }

    pub(in crate::runtime) async fn attach_with_requests(
        runtime: &Runtime,
    ) -> (Session, mpsc::Receiver<Incoming>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            Wire::handshake(listener.accept().await.unwrap().0, [4; 32], true)
                .await
                .unwrap()
        });
        let client = Wire::handshake(TcpStream::connect(address).await.unwrap(), [4; 32], false)
            .await
            .unwrap();
        let (local, _incoming) = Session::spawn(server.await.unwrap());
        let (remote, incoming) = Session::spawn(client);
        *runtime.link.lock().await = Some(Arc::new(Link {
            address: "127.0.0.1".parse().unwrap(),
            epoch: runtime.epoch.load(Ordering::Acquire),
            id: runtime.active_session.load(Ordering::Acquire),
            session: local,
            peer: watch::channel(None).0,
            input_generation: AtomicU64::new(0),
            input_entries: AtomicU64::new(0),
        }));
        (remote, incoming)
    }

    async fn attach(runtime: &Runtime) -> Session {
        attach_with_requests(runtime).await.0
    }

    #[tokio::test]
    async fn hidden_shared_screen_is_rejected_before_any_input_or_display_operation() {
        let directory = tempfile::tempdir().unwrap();
        let runtime = fixture(directory.path(), "host");
        let local = runtime.snapshot().await.device_id;
        {
            let mut i = runtime.inner.lock().await;
            i.state.engine = "ready".into();
            i.state.session_layout = Some(Layout {
                host_side: "left".into(),
                video: "manual".into(),
            });
            i.state.active_device_id = Some(local.clone());
            i.state.display_device_id = Some(local.clone());
            i.state.peer = Some(Peer {
                id: "receiver".into(),
                name: "Receiver".into(),
                platform: "win32".into(),
                fingerprint: "a".repeat(64),
                file_transfer: false,
                lock_control: false,
                input_configured: true,
                retained_display: false,
                modifier_mapping: ModifierMapping::Original,
            });
        }
        let (remote, mut requests) = attach_with_requests(&runtime).await;
        let link = runtime.link.lock().await.clone().unwrap();
        let error = runtime
            .keyboard_switch(&link, "receiver".into(), Some(0.4))
            .await
            .unwrap_err();
        assert!(error.to_string().contains("目标没有可见屏幕"), "{error:#}");
        assert!(requests.try_recv().is_err());
        let state = runtime.snapshot().await;
        assert_eq!(state.active_device_id, Some(local.clone()));
        assert_eq!(state.display_device_id, Some(local));
        assert_eq!(runtime.keyboard_pending.load(Ordering::Acquire), 0);
        remote.close();
    }

    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn gated_return_to_local_screen_preserves_position_without_touching_video() {
        use std::os::unix::fs::PermissionsExt;
        for method in [DisplayMethod::Ddc, DisplayMethod::Signal] {
            let directory = tempfile::tempdir().unwrap();
            let runtime = fixture(directory.path(), "host");
            let local = runtime.snapshot().await.device_id;
            {
                let mut i = runtime.inner.lock().await;
                i.state.engine = "ready".into();
                i.state.config.display_method = method;
                i.state.config.retained_display_id.clear();
                i.state.session_layout = Some(Layout {
                    host_side: "left".into(),
                    video: "manual".into(),
                });
                i.state.active_device_id = Some("receiver".into());
                i.state.display_device_id = Some(local.clone());
                i.state.peer = Some(Peer {
                    id: "receiver".into(),
                    name: "Receiver".into(),
                    platform: "darwin".into(),
                    fingerprint: "a".repeat(64),
                    file_transfer: false,
                    lock_control: false,
                    input_configured: true,
                    retained_display: true,
                    modifier_mapping: ModifierMapping::Original,
                });
            }
            let helper = runtime.platform.resources.join("native/bin/mac-hotkey");
            std::fs::create_dir_all(helper.parent().unwrap()).unwrap();
            std::fs::write(&helper, "#!/bin/sh\ncase \"$1\" in\nhost|pointer) echo \"$*\" >> \"$0.calls\"; echo sent ;;\n*) exit 9 ;;\nesac\n").unwrap();
            std::fs::set_permissions(&helper, std::fs::Permissions::from_mode(0o700)).unwrap();
            let (remote, mut requests) = attach_with_requests(&runtime).await;
            let link = runtime.link.lock().await.clone().unwrap();
            let observing = runtime.clone();
            let context = link.clone();
            let marker = helper.with_extension("calls");
            let target = local.clone();
            let observer = tokio::spawn(async move {
                tokio::time::timeout(Duration::from_secs(3), async {
                    while !marker.exists() {
                        tokio::time::sleep(Duration::from_millis(5)).await;
                    }
                })
                .await
                .unwrap();
                observing
                    .observe_transition(
                        &context,
                        Transition {
                            from: "receiver".into(),
                            to: target,
                            position: None,
                        },
                    )
                    .await;
            });
            runtime
                .keyboard_switch(&link, local.clone(), Some(0.3))
                .await
                .unwrap();
            observer.await.unwrap();
            let calls = std::fs::read_to_string(helper.with_extension("calls")).unwrap();
            let calls: Vec<_> = calls.lines().collect();
            assert_eq!(calls.len(), 2);
            assert_eq!(calls[0], "host");
            let position: Vec<_> = calls[1].split_whitespace().collect();
            assert_eq!(position[0], "pointer");
            assert_eq!(position[1].parse::<f64>().unwrap(), 1416.0);
            assert!((position[2].parse::<f64>().unwrap() - 269.7).abs() < 1e-9);
            assert_eq!(
                runtime.snapshot().await.active_device_id,
                Some(local.clone())
            );
            assert_eq!(runtime.snapshot().await.display_device_id, Some(local));
            while let Ok(message) = requests.try_recv() {
                assert!(matches!(message, Incoming::Event { .. }));
            }
            remote.close();
        }
    }

    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn shared_pointer_placement_requires_visible_local_input_and_valid_fraction() {
        let directory = tempfile::tempdir().unwrap();
        let runtime = fixture(directory.path(), "client");
        let local = runtime.snapshot().await.device_id;
        let remote = attach(&runtime).await;
        let link = runtime.link.lock().await.clone().unwrap();
        {
            let mut i = runtime.inner.lock().await;
            i.state.engine = "ready".into();
            i.state.session_layout = Some(Layout {
                host_side: "left".into(),
                video: "manual".into(),
            });
        }
        for (active, display, status, fraction, expected) in [
            ("other", local.as_str(), "commanded", 0.5, "尚未就绪"),
            (local.as_str(), "other", "commanded", 0.5, "尚未就绪"),
            (local.as_str(), local.as_str(), "uncertain", 0.5, "尚未就绪"),
            (
                local.as_str(),
                local.as_str(),
                "commanded",
                -0.1,
                "跨屏位置无效",
            ),
            (
                local.as_str(),
                local.as_str(),
                "commanded",
                f64::NAN,
                "跨屏位置无效",
            ),
        ] {
            let mut i = runtime.inner.lock().await;
            i.state.active_device_id = Some(active.into());
            i.state.display_device_id = Some(display.into());
            i.state.display_status = status.into();
            drop(i);
            let error = runtime
                .place_shared_pointer(&link, fraction)
                .await
                .unwrap_err();
            assert!(error.to_string().contains(expected), "{error:#}");
        }
        remote.close();
    }

    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn standalone_input_tests_replace_retained_routing_in_both_roles() {
        use std::os::unix::fs::PermissionsExt;
        for role in ["host", "client"] {
            let directory = tempfile::tempdir().unwrap();
            let runtime = fixture(directory.path(), role);
            runtime.stop().await.unwrap();
            let peer = uuid::Uuid::new_v4();
            {
                let mut i = runtime.inner.lock().await;
                i.state.config.display_id = "test-display".into();
                i.state.config.local_input = Some(17);
                i.state.config.peer_input = Some(1);
                i.store.value.trusted_peer = Some(Pin {
                    id: peer,
                    fingerprint: "a".repeat(64),
                });
            }
            let helper = runtime.platform.mac_ddc_helper();
            std::fs::create_dir_all(helper.parent().unwrap()).unwrap();
            std::fs::write(&helper, "#!/bin/sh\nexit 0\n").unwrap();
            std::fs::set_permissions(&helper, std::fs::Permissions::from_mode(0o700)).unwrap();

            // The stopped session's peer field is empty; use the saved peer pin.
            assert!(runtime.snapshot().await.peer.is_none());
            runtime.test_input(1).await.unwrap();
            let s = runtime.snapshot().await;
            assert_eq!(s.display_device_id, Some(peer.to_string()));
            assert_eq!(s.last_display_device_id, s.display_device_id);
            assert_eq!(s.display_status, "commanded");
            runtime.test_input(17).await.unwrap();
            let s = runtime.snapshot().await;
            assert_eq!(s.display_device_id.as_ref(), Some(&s.device_id));
            assert_eq!(s.last_display_device_id, s.display_device_id);

            // Even an error may follow a physical switch. Do not route via the
            // retained local source on the next session.
            std::fs::write(&helper, "#!/bin/sh\nexit 1\n").unwrap();
            assert!(runtime.test_input(1).await.is_err());
            let s = runtime.snapshot().await;
            assert!(s.display_device_id.is_none());
            assert_eq!(s.display_status, "uncertain");
            assert_eq!(s.last_display_device_id.as_ref(), Some(&s.device_id));

            // Successful test before pairing cannot invent a receiver UUID.
            std::fs::write(&helper, "#!/bin/sh\nexit 0\n").unwrap();
            runtime.inner.lock().await.store.value.trusted_peer = None;
            runtime.test_input(1).await.unwrap();
            let s = runtime.snapshot().await;
            assert!(s.display_device_id.is_none());
            assert_eq!(s.display_status, "uncertain");
        }
    }

    #[tokio::test]
    async fn failed_pairing_replacement_preserves_retained_source_and_credentials() {
        let directory = tempfile::tempdir().unwrap();
        let runtime = fixture(directory.path(), "host");
        let mut i = runtime.inner.lock().await;
        let code = i.store.pairing.clone();
        assert!(i.replace_pairing("invalid-code".into()).is_err());
        assert_eq!(i.store.pairing, code);
        assert_eq!(i.state.pairing_code, code);
        assert_eq!(i.state.display_device_id.as_deref(), Some("receiver"));
    }

    #[tokio::test]
    async fn declining_received_offer_notifies_original_sender_over_control_session() {
        let directory = tempfile::tempdir().unwrap();
        let source = tempfile::tempdir().unwrap();
        let send_dir = tempfile::tempdir().unwrap();
        let runtime = fixture(directory.path(), "host");
        let local = uuid::Uuid::parse_str(&runtime.snapshot().await.device_id).unwrap();
        let peer = super::super::tests::peer();
        let sender = crate::transfer::Manager::new(send_dir.path().into()).unwrap();
        let file = source.path().join("archive.zip");
        std::fs::write(&file, [1, 2, 3]).unwrap();
        let id = sender
            .prepare(vec![file], local, "receiver".into())
            .await
            .unwrap();
        let invite = sender
            .offer(id, local, "127.0.0.1".parse().unwrap())
            .await
            .unwrap();
        let port = invite.port;
        runtime
            .transfers
            .incoming(
                invite,
                "127.0.0.1".parse().unwrap(),
                peer.id,
                "sender".into(),
            )
            .unwrap();
        let (remote, mut requests) = attach_with_requests(&runtime).await;
        runtime
            .link
            .lock()
            .await
            .as_ref()
            .unwrap()
            .peer
            .send_replace(Some(peer));
        let sending = sender.clone();
        let handler = tokio::spawn(async move {
            let Incoming::Request {
                id: request,
                method,
                payload,
            } = requests.recv().await.unwrap()
            else {
                panic!("Expected cancellation RPC")
            };
            assert_eq!(method, "file-cancel");
            assert_eq!(payload, json!(id));
            sending.cancel_from_peer(id, local).await.unwrap();
            remote.reply(request, Ok(json!(true))).await.unwrap();
            remote
        });
        runtime.cancel_transfer(id).await.unwrap();
        let remote = handler.await.unwrap();
        assert_eq!(sender.snapshot()[0].status, "cancelled");
        assert_eq!(runtime.transfers.snapshot()[0].status, "cancelled");
        assert!(TcpStream::connect(("127.0.0.1", port)).await.is_err());
        remote.close();
        sender.shutdown().await;
        runtime.transfers.shutdown().await;
    }

    #[tokio::test]
    async fn queued_transition_acknowledges_command_and_serializes_owner_check() {
        let directory = tempfile::tempdir().unwrap();
        let runtime = fixture(directory.path(), "host");
        let local = runtime.snapshot().await.device_id;
        {
            let mut i = runtime.inner.lock().await;
            i.state.engine = "ready".into();
            i.state.active_device_id = Some("receiver".into());
            i.state.peer = Some(Peer {
                id: "receiver".into(),
                name: "Receiver".into(),
                platform: "win32".into(),
                fingerprint: "a".repeat(64),
                file_transfer: false,
                lock_control: false,
                input_configured: true,
                retained_display: false,
                modifier_mapping: ModifierMapping::Original,
            });
        }
        let remote = attach(&runtime).await;
        let link = runtime.link.lock().await.clone().unwrap();
        let mut completed = runtime.completed.subscribe();
        runtime
            .observe_transition(
                &link,
                Transition {
                    from: local.clone(),
                    to: "receiver".into(),
                    position: None,
                },
            )
            .await;
        let ack = tokio::time::timeout(Duration::from_millis(100), completed.recv())
            .await
            .unwrap()
            .unwrap();
        assert_eq!(ack.to, "receiver");
        assert!(ack.error.is_none());
        runtime.inner.lock().await.state.active_device_id = Some(local);
        let effects = runtime.effects.lock().await;
        let moving = runtime.keyboard_switch(&link, "receiver".into(), None);
        tokio::pin!(moving);
        assert!(futures_util::poll!(&mut moving).is_pending());
        // The prior transition finishes before the command checks ownership.
        // No native injection/second transition is required or available here.
        runtime.inner.lock().await.state.active_device_id = Some("receiver".into());
        drop(effects);
        moving.await.unwrap();
        remote.close();
    }

    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn local_keyboard_returns_receiver_picture_without_reading_vcp_or_injecting_keys() {
        use std::os::unix::fs::PermissionsExt;
        let directory = tempfile::tempdir().unwrap();
        let runtime = fixture(directory.path(), "host");
        let local = runtime.snapshot().await.device_id;
        {
            let mut i = runtime.inner.lock().await;
            i.state.engine = "ready".into();
            i.state.active_device_id = Some(local.clone());
            i.state.display_device_id = Some("receiver".into());
            i.state.last_display_device_id = Some("receiver".into());
            i.state.config.display_id = "external".into();
            i.state.config.local_input = Some(3);
            i.state.config.peer_input = Some(1);
            i.state.peer = Some(Peer {
                id: "receiver".into(),
                name: "Receiver".into(),
                platform: "win32".into(),
                fingerprint: "a".repeat(64),
                file_transfer: false,
                lock_control: false,
                input_configured: true,
                retained_display: false,
                modifier_mapping: ModifierMapping::Original,
            });
        }
        // Only a same-target write is allowed. A read or key injection must not
        // be used to infer the toggle target from stale VCP/keyboard state.
        let helper = runtime.platform.mac_ddc_helper();
        std::fs::create_dir_all(helper.parent().unwrap()).unwrap();
        std::fs::write(
            &helper,
            "#!/bin/sh\ntest \"$3\" = set || exit 9\ntest \"$5\" = 3 || exit 10\ntouch \"$0.called\"\n",
        )
        .unwrap();
        std::fs::set_permissions(&helper, std::fs::Permissions::from_mode(0o700)).unwrap();
        let (remote, mut requests) = attach_with_requests(&runtime).await;
        let target = local.clone();
        let receiver = tokio::spawn(async move {
            while let Some(next) = requests.recv().await {
                if let Incoming::Request {
                    id,
                    method,
                    payload,
                } = next
                {
                    assert_eq!(
                        method, "set-input",
                        "Automatic VCP reads must not select the toggle target"
                    );
                    assert_eq!(payload, json!(target));
                    remote.reply(id, Ok(json!(true))).await.unwrap();
                    return remote;
                }
            }
            panic!("No return-to-Mac picture command");
        });
        runtime.toggle().await.unwrap();
        let remote = receiver.await.unwrap();
        let state = runtime.snapshot().await;
        assert_eq!(state.active_device_id, Some(local.clone()));
        assert_eq!(state.display_device_id, Some(local));
        assert!(helper.with_extension("called").exists());
        remote.close();
    }

    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn failed_ddc_retries_same_target_once_and_preserves_uncertainty_on_total_failure() {
        use std::os::unix::fs::PermissionsExt;
        for (local_first, retry_fails) in
            [(true, false), (true, true), (false, false), (false, true)]
        {
            let directory = tempfile::tempdir().unwrap();
            let runtime = fixture(directory.path(), "host");
            let local = runtime.snapshot().await.device_id;
            let source = if local_first {
                local.clone()
            } else {
                "receiver".into()
            };
            {
                let mut i = runtime.inner.lock().await;
                i.state.engine = "ready".into();
                i.state.active_device_id = Some(local.clone());
                i.state.display_device_id = Some(source.clone());
                i.state.last_display_device_id = Some(source.clone());
                i.state.config.display_id = "external".into();
                i.state.config.local_input = Some(3);
                i.state.config.peer_input = Some(1);
                i.state.peer = Some(Peer {
                    id: "receiver".into(),
                    name: "Receiver".into(),
                    platform: "win32".into(),
                    fingerprint: "a".repeat(64),
                    file_transfer: false,
                    lock_control: false,
                    input_configured: true,
                    retained_display: false,
                    modifier_mapping: ModifierMapping::Original,
                });
            }
            let helper = runtime.platform.mac_ddc_helper();
            std::fs::create_dir_all(helper.parent().unwrap()).unwrap();
            let fail_local = local_first || retry_fails;
            std::fs::write(
                &helper,
                format!(
                    "#!/bin/sh\ntest \"$3\" = set || exit 9\ntest \"$5\" = 3 || exit 10\nexit {}\n",
                    if fail_local { 1 } else { 0 }
                ),
            )
            .unwrap();
            std::fs::set_permissions(&helper, std::fs::Permissions::from_mode(0o700)).unwrap();
            let (remote, mut requests) = attach_with_requests(&runtime).await;
            let target = local.clone();
            let receiver = tokio::spawn(async move {
                while let Some(next) = requests.recv().await {
                    if let Incoming::Request {
                        id,
                        method,
                        payload,
                    } = next
                    {
                        if method == "wake-display" {
                            remote.reply(id, Ok(json!(true))).await.unwrap();
                            continue;
                        }
                        assert_eq!(method, "set-input");
                        assert_eq!(payload, json!(target));
                        let result = if !local_first || retry_fails {
                            Err(anyhow::anyhow!("remote DDC failed"))
                        } else {
                            Ok(json!(true))
                        };
                        remote.reply(id, result).await.unwrap();
                        return remote;
                    }
                }
                panic!("No remote DDC attempt");
            });
            let link = runtime.link.lock().await.clone().unwrap();
            let result = runtime.command_switch(&link, local.clone()).await;
            let remote = receiver.await.unwrap();
            assert_eq!(result.is_err(), retry_fails);
            let state = runtime.snapshot().await;
            assert_eq!(
                state.display_device_id,
                if retry_fails {
                    None
                } else {
                    Some(local.clone())
                }
            );
            assert_eq!(
                state.last_display_device_id,
                if retry_fails {
                    Some(source)
                } else {
                    Some(local)
                }
            );
            assert_eq!(
                state.display_status,
                if retry_fails {
                    "uncertain"
                } else {
                    "commanded"
                }
            );
            remote.close();
        }
    }

    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn accepted_ddc_retries_both_directions_without_poisoning_state_on_alternate_failure() {
        use std::os::unix::fs::PermissionsExt;
        for local_first in [false, true] {
            for target_local in [true] {
                for alternate_fails in [false, true] {
                    let directory = tempfile::tempdir().unwrap();
                    let runtime = fixture(directory.path(), "host");
                    let local = runtime.snapshot().await.device_id;
                    let target = if target_local {
                        local.clone()
                    } else {
                        "receiver".into()
                    };
                    let source = if local_first {
                        local.clone()
                    } else {
                        "receiver".into()
                    };
                    {
                        let mut i = runtime.inner.lock().await;
                        i.state.engine = "ready".into();
                        // Keyboard ownership need not match the visible picture.
                        // No native keyboard helper exists in this fixture.
                        i.state.active_device_id = Some(target.clone());
                        i.state.display_device_id = Some(source.clone());
                        i.state.last_display_device_id = Some(source);
                        i.state.config.display_id = "external".into();
                        i.state.config.local_input = Some(3);
                        i.state.config.peer_input = Some(1);
                        i.state.peer = Some(Peer {
                            id: "receiver".into(),
                            name: "Receiver".into(),
                            platform: "win32".into(),
                            fingerprint: "a".repeat(64),
                            file_transfer: false,
                            lock_control: false,
                            input_configured: true,
                            retained_display: false,
                            modifier_mapping: ModifierMapping::Original,
                        });
                    }
                    let helper = runtime.platform.mac_ddc_helper();
                    std::fs::create_dir_all(helper.parent().unwrap()).unwrap();
                    let value = if target_local { 3 } else { 1 };
                    std::fs::write(&helper, format!(
                        "#!/bin/sh\ntest \"$3\" = set || exit 9\ntest \"$5\" = {value} || exit 10\necho \"$5\" >> \"$0.called\"\nexit {}\n",
                        if !local_first && alternate_fails { 1 } else { 0 }
                    )).unwrap();
                    std::fs::set_permissions(&helper, std::fs::Permissions::from_mode(0o700))
                        .unwrap();
                    let marker = helper.with_extension("called");
                    let remote_marker = marker.clone();
                    let expected = target.clone();
                    let (remote, mut requests) = attach_with_requests(&runtime).await;
                    let receiver = tokio::spawn(async move {
                        while let Some(next) = requests.recv().await {
                            if let Incoming::Request {
                                id,
                                method,
                                payload,
                            } = next
                            {
                                if method == "wake-display" {
                                    remote.reply(id, Ok(json!(true))).await.unwrap();
                                    continue;
                                }
                                assert_eq!(method, "set-input");
                                assert_eq!(payload, json!(expected));
                                assert_eq!(
                                    remote_marker.exists(),
                                    local_first,
                                    "The last picture source must be attempted first"
                                );
                                let reply = if local_first && alternate_fails {
                                    Err(anyhow::anyhow!("inactive input unavailable"))
                                } else {
                                    // Legacy peers return true without picture verification.
                                    Ok(json!(true))
                                };
                                remote.reply(id, reply).await.unwrap();
                                return remote;
                            }
                        }
                        panic!("Missing same-target remote DDC write");
                    });
                    let link = runtime.link.lock().await.clone().unwrap();
                    runtime.command_switch(&link, target.clone()).await.unwrap();
                    let remote = receiver.await.unwrap();
                    assert_eq!(
                        std::fs::read_to_string(marker).unwrap(),
                        format!("{value}\n")
                    );
                    let state = runtime.snapshot().await;
                    assert_eq!(state.active_device_id, Some(target.clone()));
                    assert_eq!(state.display_device_id, Some(target.clone()));
                    assert_eq!(state.last_display_device_id, Some(target));
                    assert_eq!(state.display_status, "commanded");
                    remote.close();
                }
            }
        }
    }

    #[tokio::test]
    async fn stop_restart_keeps_receiver_picture_and_routes_return_command_through_receiver() {
        let directory = tempfile::tempdir().unwrap();
        let runtime = fixture(directory.path(), "host");
        runtime.stop().await.unwrap();
        let stopped = runtime.snapshot().await;
        assert!(!stopped.running && !stopped.connected);
        assert!(stopped.active_device_id.is_none());
        assert_eq!(stopped.display_device_id.as_deref(), Some("receiver"));
        assert_eq!(stopped.display_status, "commanded");

        // Recreate the control/input session while the physical screen still
        // displays Windows. The input engine starts locally, independently of video.
        let local = stopped.device_id.clone();
        {
            let mut i = runtime.inner.lock().await;
            i.state.running = true;
            i.state.control_connected(local.clone());
            i.state.engine = "ready".into();
        }
        runtime.active_session.store(2, Ordering::Release);
        let (remote, mut requests) = attach_with_requests(&runtime).await;
        let link = runtime.link.lock().await.clone().unwrap();
        let restarted = runtime.snapshot().await;
        assert_eq!(restarted.active_device_id.as_deref(), Some(local.as_str()));
        assert_eq!(restarted.display_device_id.as_deref(), Some("receiver"));
        // Returning to the still-visible receiver must not be rejected as a
        // hidden edge; this was the cause of the repeated cursor bounce.
        assert_eq!(
            crate::switching::decide(crate::switching::Policy {
                explicit: false,
                manual: true,
                keep: true,
                target_retained: false,
                video_source: restarted.display_device_id.as_deref(),
                target: "receiver",
                uncertain: false,
            })
            .unwrap(),
            crate::switching::Effect::None
        );
        let target = local.clone();
        let receiver = tokio::spawn(async move {
            while let Some(incoming) = requests.recv().await {
                if let Incoming::Request {
                    id,
                    method,
                    payload,
                } = incoming
                {
                    if method == "wake-display" {
                        remote.reply(id, Ok(json!(true))).await.unwrap();
                        continue;
                    }
                    assert_eq!(method, "set-input");
                    assert_eq!(payload, json!(target));
                    remote.reply(id, Ok(json!(true))).await.unwrap();
                    return remote;
                }
            }
            panic!("No input-source command reached the visible receiver");
        });
        // There is deliberately no local native binary. The supplementary
        // local attempt must not erase the accepted receiver command.
        runtime.command_switch(&link, local.clone()).await.unwrap();
        let remote = receiver.await.unwrap();
        let switched = runtime.snapshot().await;
        assert_eq!(switched.display_device_id.as_deref(), Some(local.as_str()));
        assert_eq!(switched.display_status, "commanded");
        remote.close();
    }

    #[tokio::test]
    async fn stop_keeps_picture_in_both_roles_and_marks_an_interrupted_switch_uncertain() {
        for role in ["host", "client"] {
            let directory = tempfile::tempdir().unwrap();
            let runtime = fixture(directory.path(), role);
            runtime.stop().await.unwrap();
            runtime.stop().await.unwrap();
            let state = runtime.snapshot().await;
            assert_eq!(state.display_device_id.as_deref(), Some("receiver"));
            assert_eq!(state.last_display_device_id.as_deref(), Some("receiver"));
            assert_eq!(state.display_status, "commanded");
            runtime.inner.lock().await.state.switching = true;
            runtime.stop().await.unwrap();
            let interrupted = runtime.snapshot().await;
            assert!(interrupted.display_device_id.is_none());
            assert_eq!(interrupted.display_status, "uncertain");
            assert_eq!(
                interrupted.last_display_device_id.as_deref(),
                Some("receiver")
            );
        }
    }

    #[tokio::test]
    async fn missing_panel_closes_input_session_but_preserves_reconnect_and_picture() {
        for role in ["host", "client"] {
            let directory = tempfile::tempdir().unwrap();
            let runtime = fixture(directory.path(), role);
            let remote = attach(&runtime).await;
            let link = runtime.link.lock().await.clone().unwrap();
            runtime.apply_topology(1, vec![]).await;
            assert!(!*runtime.topology_ready.borrow());
            assert!(!runtime.current(&link));
            assert!(link.session.closed.is_cancelled());
            // Even if a connection is accepted during a topology transition,
            // it cannot start an engine while the selected panel is absent.
            assert!(runtime
                .start_engine(
                    &link,
                    &super::super::tests::peer(),
                    "127.0.0.1".parse().unwrap()
                )
                .await
                .is_err());
            assert!(runtime.engine.lock().await.is_none());
            runtime.cleanup_session(1, 1).await;
            let paused = runtime.snapshot().await;
            assert!(paused.running);
            assert_eq!(paused.listening, role == "host");
            assert!(!paused.connected);
            assert_eq!(paused.display_device_id.as_deref(), Some("receiver"));
            assert_eq!(paused.display_status, "commanded");
            runtime.apply_topology(1, panels()).await;
            assert!(*runtime.topology_ready.borrow());
            let restored = runtime.snapshot().await;
            assert!(restored.running);
            assert_eq!(restored.display_device_id, paused.display_device_id);
            assert_eq!(restored.config.retained_display_id, "internal");
            assert_eq!(runtime.epoch.load(Ordering::Acquire), 1);
            remote.close();
        }
    }

    #[tokio::test]
    async fn windows_panel_with_new_handle_resumes_using_stable_device_identity() {
        fn scanned(handle: &str, name: &str, x: f64) -> Vec<Panel> {
            serde_json::from_value(json!([{
                "id":format!("win-monitor-{}", "a".repeat(64)),
                "handle":handle,
                "name":name,
                "internal":false,
                "bounds":{"x":x,"y":0.0,"width":1920.0,"height":1080.0}
            }]))
            .unwrap()
        }
        for role in ["host", "client"] {
            let directory = tempfile::tempdir().unwrap();
            let runtime = fixture(directory.path(), role);
            let before = scanned("100", "DISPLAY1", 0.0);
            let stable = before[0].id.clone();
            {
                let mut inner = runtime.inner.lock().await;
                inner.state.platform = "win32".into();
                inner.state.config.retained_display_id = stable.clone();
                inner.store.value.config.retained_display_id = stable.clone();
            }
            runtime.apply_topology(1, before).await;
            assert!(*runtime.topology_ready.borrow());
            runtime.apply_topology(1, vec![]).await;
            assert!(!*runtime.topology_ready.borrow());
            // An unrelated display, including one reusing the previous handle,
            // must not resume the session or replace the user's selection.
            let mut unrelated = scanned("100", "DISPLAY1", 0.0);
            unrelated[0].id = format!("win-monitor-{}", "b".repeat(64));
            runtime.apply_topology(1, unrelated).await;
            assert!(!*runtime.topology_ready.borrow());
            runtime
                .apply_topology(1, scanned("900", "DISPLAY3", 2560.0))
                .await;
            assert!(*runtime.topology_ready.borrow());
            let state = runtime.snapshot().await;
            assert!(state.running);
            assert_eq!(state.listening, role == "host");
            assert_eq!(state.config.retained_display_id, stable);
            let panel = pointer::selected(&state.cursor_displays, &stable).unwrap();
            assert_eq!(panel.name, "DISPLAY3");
            assert_eq!(panel.bounds.x, 2560.0);
            assert_eq!(state.display_device_id.as_deref(), Some("receiver"));
            assert_eq!(runtime.epoch.load(Ordering::Acquire), 1);
        }
    }

    #[tokio::test]
    async fn stopping_while_panel_missing_cannot_be_undone_by_a_late_scan() {
        let directory = tempfile::tempdir().unwrap();
        let runtime = fixture(directory.path(), "host");
        runtime.apply_topology(1, vec![]).await;
        runtime.stop().await.unwrap();
        runtime.apply_topology(1, panels()).await;
        let stopped = runtime.snapshot().await;
        assert!(!stopped.running && !stopped.listening && !stopped.connected);
        assert!(runtime.link.lock().await.is_none());
        assert!(runtime.engine.lock().await.is_none());
        assert!(stopped.cursor_displays.is_empty());
        // A late missing-panel result cannot suspend a subsequent explicit start.
        runtime.inner.lock().await.state.cursor_displays = panels();
        runtime.apply_topology(1, vec![]).await;
        assert!(*runtime.topology_ready.borrow());
        assert!(!runtime.snapshot().await.cursor_displays.is_empty());
    }

    #[tokio::test]
    async fn a_new_native_notification_invalidates_an_in_flight_topology_result() {
        let directory = tempfile::tempdir().unwrap();
        let runtime = fixture(directory.path(), "host");
        runtime.inner.lock().await.state.cursor_displays = panels();
        let generation = runtime.system_events.state().generation;
        runtime
            .system_events
            .emit(crate::system_events::Event::Displays);
        runtime
            .apply_topology_generation(1, generation, vec![])
            .await;
        assert!(!runtime.snapshot().await.cursor_displays.is_empty());
        assert!(*runtime.topology_ready.borrow());
        // Fresh results still pause when the selected independent display is gone.
        runtime.apply_topology(1, vec![]).await;
        assert!(!*runtime.topology_ready.borrow());
    }
}
