use super::*;

impl Runtime {
    pub(super) async fn read_display_source(&self, peer_id: &str) -> Result<Option<String>> {
        let s = self.snapshot().await;
        if s.config.display_method != DisplayMethod::Ddc {
            return Ok(None);
        }
        let value = self
            .platform
            .current_input_with_protocol(&s.config.display_id, s.config.input_protocol())
            .await?;
        Ok(value.and_then(|value| {
            if Some(value) == s.config.local_input {
                Some(s.device_id)
            } else if Some(value) == s.config.peer_input {
                Some(peer_id.into())
            } else {
                None
            }
        }))
    }
    /// Best-effort pre-wake of the target computer's display output before
    /// sending a DDC input switch so the target GPU restores its video clock.
    /// Never blocks or aborts switching when the peer runs an older version.
    async fn pre_wake_target(&self, link: &Link, target: &str) {
        let local_id = self.snapshot().await.device_id;
        let is_local = target == local_id;
        let result = if is_local {
            self.platform.wake_display().await
        } else {
            link.session
                .request("wake-display", Value::Null, Duration::from_millis(1200))
                .await
                .map(|_| ())
        };
        self.trace(
            "display.preWake",
            json!({
                "target": target,
                "local": is_local,
                "ok": result.is_ok(),
                "error": result.as_ref().err().map(|e| e.to_string()),
            }),
        )
        .await;
        if result.is_ok() {
            #[cfg(not(test))]
            tokio::time::sleep(Duration::from_millis(200)).await;
        }
    }
    pub(super) async fn write_display_with_retry(&self, link: &Link, target: &str) -> Result<()> {
        let initial = self.snapshot().await;
        // A read reply may be stale, cached or connection-specific. It is not
        // evidence of the physical picture and must not rewrite routing/target.
        ensure!(
            initial.display_status != "uncertain",
            "画面状态不确定，请手动恢复提供端画面并重新开始共享"
        );
        let source = initial
            .display_device_id
            .as_ref()
            .context("尚未确定外接屏的画面来源")?;
        if source != target {
            self.pre_wake_target(link, target).await;
            ensure!(self.current(link), "共享会话已结束");
        }
        if let Some(ddc_owner) = initial.peer_ddc_owner() {
            let switching_from_inactive = source != &ddc_owner;
            let result = self
                .attempt_display_input(link, &ddc_owner, target)
                .await
                .with_context(|| {
                    if switching_from_inactive {
                        "通过 DDC 端从非活动输入口代理切屏失败：当前显示器可能不支持从非活动口接收 DDC，可尝试关闭显示器 OSD 的 DP Deep Sleep，或将无 DDC 一端改为「Signal Switch 信号切屏」启用混合模式"
                    } else {
                        "通过 DDC 端代理切屏失败：请检查 DDC 端显示器连接与输入源配置；若显示器不支持从非活动口切回，可尝试关闭显示器 OSD 的 DP Deep Sleep，或改用「Signal Switch 信号切屏」"
                    }
                });
            ensure!(self.current(link), "共享会话已结束");
            return self
                .finish_display_write(link, target, initial, result)
                .await;
        }
        let alternate = if source == &initial.device_id {
            initial.peer.as_ref().map(|peer| peer.id.clone())
        } else {
            Some(initial.device_id.clone())
        };
        let first = self.attempt_display_input(link, source, target).await;
        ensure!(self.current(link), "共享会话已结束");
        let confirmed_single = {
            let mut i = self.inner.lock().await;
            if first.is_err() {
                if i.ddc_single_write_confirmed.remove(source).is_some() {
                    i.persist_ddc_write_learning();
                }
                i.ddc_last_write = Some((source.clone(), false));
                0
            } else {
                let count = i
                    .ddc_single_write_confirmed
                    .get(source)
                    .copied()
                    .unwrap_or(0);
                i.ddc_last_write = Some((source.clone(), true));
                count
            }
        };
        let result = if let Some(alternate) = alternate {
            if first.is_ok() && confirmed_single >= 2 {
                self.trace(
                    "display.supplementarySkipped",
                    json!({
                        "source": source,
                        "alternate": alternate,
                        "target": target,
                        "confirmedCount": confirmed_single,
                    }),
                )
                .await;
                Ok(())
            } else {
                self.trace(
                    if first.is_ok() {
                        "display.unverifiedRetry"
                    } else {
                        "display.failedRetry"
                    },
                    json!({"source":alternate,"target":target,
                        "firstCommandAccepted":first.is_ok(),"pictureVerified":false,
                        "firstError":first.as_ref().err().map(|e|e.to_string())}),
                )
                .await;
                // A successful API call proves bus acceptance, not a visible picture.
                // The inactive input may silently ignore it. Send the SAME target
                // once through the other endpoint until readback proves this
                // direction switches reliably on the first command.
                if first.is_ok() {
                    tokio::time::sleep(Duration::from_millis(250)).await;
                }
                ensure!(self.current(link), "共享会话已结束");
                let second = self.attempt_display_input(link, &alternate, target).await;
                match (first, second) {
                    (Ok(()), _) | (_, Ok(())) => Ok(()),
                    (Err(first), Err(second)) => Err(second)
                        .with_context(|| format!("首次输入源写入失败：{first}；另一端重试也失败")),
                }
            }
        } else {
            first
        };
        // Commit only once: a failed supplementary write must not erase an
        // accepted first command or cause the keyboard to be restored incorrectly.
        self.finish_display_write(link, target, initial, result)
            .await
    }
    async fn send_display_input(&self, link: &Link, source: &str, target: &str) -> Result<Value> {
        let s = self.snapshot().await;
        ensure!(self.current(link), "共享会话已结束");
        if source == s.device_id {
            let value = if target == s.device_id {
                s.config.local_input.context("未设置本机输入源")?
            } else {
                s.config.peer_input.context("未设置对端输入源")?
            };
            let display_id = self.verified_display_id().await?;
            self.trace(
                "display.localWriteRequested",
                json!({"target":target,"monitor":display_id,"value":value,"inputProtocol":s.config.input_protocol()}),
            )
            .await;
            self.platform
                .input_with_protocol(&display_id, value, s.config.input_protocol())
                .await?;
            Ok(
                json!({"monitor":display_id,"value":value,"inputProtocol":s.config.input_protocol(),
                "commandAccepted":true,"pictureVerified":false}),
            )
        } else {
            // Older peers return true; newer peers also include their configured
            // monitor/input value for diagnosis. Neither is picture verification.
            link.session
                .request("set-input", json!(target), Duration::from_secs(10))
                .await
        }
    }
    pub(super) async fn publish_control(&self, link: &Link, error: Option<String>) {
        if !self.current(link) {
            return;
        }
        let s = self.snapshot().await;
        if let Err(error) = self.update_primary_route(&s) {
            self.log("error", &format!("更新本机鼠标落点失败：{error:#}"))
                .await;
        }
        let mut payload = json!({"active":s.active_device_id,"display":s.display_device_id,"lastDisplay":s.last_display_device_id,"displayStatus":s.display_status,"busy":s.switching||self.command_pending.load(Ordering::Acquire),"error":error});
        // Legacy DDC peers reject unknown fields. Signal peers negotiate the
        // matching output protocol before exchanging this additional state.
        if s.config.display_method == DisplayMethod::Signal {
            payload["outputSwitch"] = json!(s.output_switch);
        }
        if link
            .peer
            .borrow()
            .as_ref()
            .is_some_and(|p| p.output_protocol == crate::output_guard::PROTOCOL)
        {
            // The existing output protocol predates WaitingDisplay. Keep its
            // wire enum compatible so an older receiver does not disconnect.
            payload["switchProgress"] = json!(s.switch_progress.map(|mut progress| {
                if progress.stage == SwitchStage::WaitingDisplay {
                    progress.stage = if s.config.display_method == DisplayMethod::Signal {
                        SwitchStage::Committing
                    } else {
                        SwitchStage::WritingInput
                    };
                }
                progress
            }));
        }
        let _ = link.session.notify("display-state", payload).await;
        // Additional named events are ignored by legacy peers. Do not add
        // fields/enums to their strictly validated display-state payload.
        if let Some(source) = s.display_source {
            let _ = link.session.notify("display-source", json!(source)).await;
        }
        self.publish();
    }
    pub(super) async fn attempt_display_input(&self, link: &Link, source: &str, target: &str) -> Result<()> {
        let s = self.snapshot().await;
        self.trace(
            "display.writeRequested",
            json!({"source":source,"target":target}),
        )
        .await;
        let result = self.send_display_input(link, source, target).await;
        ensure!(self.current(link), "共享会话已结束");
        self.trace(
            "display.writeCompleted",
            json!({
                "source": source,
                "target": target,
                "transport": if source == s.device_id { "local" } else { "remote" },
                "commandAccepted": result.is_ok(),
                "pictureVerified": false,
                "details": result.as_ref().ok(),
                "error": result.as_ref().err().map(|e| e.to_string()),
            }),
        )
        .await;
        result.map(|_| ())
    }
    async fn finish_display_write(
        &self,
        link: &Link,
        target: &str,
        before: Snapshot,
        result: Result<()>,
    ) -> Result<()> {
        let mut i = self.inner.lock().await;
        ensure!(self.current(link), "共享会话已结束");
        i.state.display_source = None;
        match result {
            Ok(()) => {
                i.state.display_device_id = Some(target.into());
                i.state.last_display_device_id = Some(target.into());
                i.state.display_status = "commanded".into();
                Ok(())
            }
            Err(e) => {
                i.state.last_display_device_id =
                    before.display_device_id.or(before.last_display_device_id);
                i.state.display_device_id = None;
                i.state.display_status = "uncertain".into();
                Err(e)
            }
        }
    }
    #[cfg(test)]
    pub(super) async fn observe_transition(self: &Arc<Self>, link: &Arc<Link>, change: Transition) {
        self.observe_transition_at(link, change, std::time::Instant::now())
            .await;
    }
    #[cfg(test)]
    pub(super) async fn observe_transition_at(
        self: &Arc<Self>,
        link: &Arc<Link>,
        change: Transition,
        received: std::time::Instant,
    ) {
        self.observe_engine_transition_at(
            link,
            change,
            received,
            link.input_generation.load(Ordering::Acquire),
        )
        .await;
    }
    pub(super) async fn observe_engine_transition_at(
        self: &Arc<Self>,
        link: &Arc<Link>,
        change: Transition,
        received: std::time::Instant,
        generation: u64,
    ) {
        let effects = self.effects.lock().await;
        if !self.current(link) || link.input_generation.load(Ordering::Acquire) != generation {
            return;
        }
        let s = self.snapshot().await;
        let host_cursor = pointer::cursor().ok();
        self.trace(
            "engine.transition",
            json!({
                "session": link.id,
                "from": change.from,
                "to": change.to,
                "position": change.position,
                "hostCursor": host_cursor,
                "active": s.active_device_id,
                "display": s.display_device_id,
                "displayStatus": s.display_status,
                "layout": s.session_layout,
                "retainedDisplayId": s.config.retained_display_id,
                "peerRetained": s.peer.as_ref().map(|p| p.retained_display),
                "displays": s.cursor_displays.iter().map(|p| json!({"id": p.id, "internal": p.internal, "bounds": p.bounds})).collect::<Vec<_>>(),
                "commandPending": self.command_pending.load(Ordering::Acquire),
            }),
        )
        .await;
        let Some(peer) = &s.peer else { return };
        if ![s.device_id.as_str(), peer.id.as_str()].contains(&change.from.as_str())
            || ![s.device_id.as_str(), peer.id.as_str()].contains(&change.to.as_str())
            || change.from == change.to
        {
            return;
        }
        if s.active_device_id.as_ref() == Some(&change.to) {
            // A queued edge can complete the requested move before its injected
            // hotkey is processed. Still acknowledge the real engine transition.
            let _ = self.completed.send(Completed {
                session: link.id,
                to: change.to,
                error: None,
                position: change.position,
            });
            return;
        }
        self.inner.lock().await.state.switching = true;
        self.publish_control(link, None).await;
        let mut protection = None;
        let mut suppressed = false;
        let result: Result<crate::switching::Effect> = async {
            let retained = if change.to == s.device_id {
                pointer::selected(&s.cursor_displays, &s.config.retained_display_id).is_some()
            } else {
                peer.retained_display
            };
            let explicit = self.command_pending.load(Ordering::Acquire)
                && self
                    .switch_protection
                    .expected_transfer(&change.to, received);
            let protected = self.switch_protection.blocks(received);
            if protected
                && !explicit
                && !retained
                && (s.display_status == "uncertain"
                    || s.display_device_id.as_ref() != Some(&change.to))
            {
                suppressed = true;
                bail!("正在等待显示器稳定，已忽略本次边缘切源");
            }
            let effect = if protected && !explicit && retained {
                // Returning to an independent visible screen never changes the
                // monitor input, even when follow mode normally would do so.
                crate::switching::Effect::Land
            } else {
                crate::switching::decide(crate::switching::Policy {
                    explicit,
                    manual: s
                        .session_layout
                        .as_ref()
                        .is_some_and(|l| l.video == "manual"),
                    keep: keep_mode(&s),
                    target_retained: retained,
                    video_source: s.display_device_id.as_deref(),
                    target: &change.to,
                    uncertain: s.display_status == "uncertain",
                })?
            };
            match effect {
                crate::switching::Effect::None => {}
                crate::switching::Effect::Write => {
                    ensure!(!protected, "正在等待显示器稳定，已忽略本次边缘切源");
                    protection = Some(self.switch_protection.enter(Some(&change.to))?);
                    // Edge and explicit switching share the same endpoint retry
                    // contract. Retry one fixed target, never a second toggle.
                    self.write_display_with_retry(link, &change.to).await?;
                }
                crate::switching::Effect::Land => {
                    if change.to == s.device_id {
                        self.land_at(link.id, change.position).await?;
                    } else {
                        link.session
                            .request("land-pointer", Value::Null, Duration::from_secs(10))
                            .await?;
                    }
                }
            }
            Ok(effect)
        }
        .await;
        if !self.current(link) || link.input_generation.load(Ordering::Acquire) != generation {
            drop(protection);
            if self.current(link) && !self.command_pending.load(Ordering::Acquire) {
                self.inner.lock().await.state.switching = self.switch_protection.busy();
                self.publish_control(link, None).await;
            }
            return;
        }
        let wrote_display = matches!(result.as_ref(), Ok(crate::switching::Effect::Write));
        let error = result.err().map(|e| e.to_string());
        let active = if error.is_some() {
            match self.inject_wait(link, &change.from).await {
                Ok(()) => {
                    if change.from == s.device_id {
                        let _ = self.recover_pointer(link.id).await;
                    }
                    Some(change.from.clone())
                }
                Err(_) => None,
            }
        } else {
            Some(change.to.clone())
        };
        {
            let mut i = self.inner.lock().await;
            if !self.current(link) || link.input_generation.load(Ordering::Acquire) != generation {
                return;
            }
            i.state.active_device_id = active;
            i.state.switching = protection.is_some() || self.switch_protection.settling();
        }
        if let Some(error) = &error {
            if suppressed {
                self.trace("switch.suppressed", json!({"entry":"edge","to":change.to,"receivedBeforeRelease":!self.switch_protection.busy()})).await;
            } else {
                self.log("error", error).await;
            }
        } else {
            self.log(
                "success",
                if wrote_display {
                    "显示器输入指令已发送，请以实际画面为准"
                } else {
                    "键鼠已切换"
                },
            )
            .await;
        }
        self.publish_control(link, error.clone().filter(|_| !suppressed))
            .await;
        let _ = self.completed.send(Completed {
            session: link.id,
            to: change.to.clone(),
            error: error.clone(),
            position: change.position,
        });
        drop(effects);
        if let Some(permit) = protection {
            permit.settling();
            let this = self.clone();
            let context = link.clone();
            let settling = async move {
                this.settle_display(&permit, Some(&context), &change.to, wrote_display)
                    .await;
                let mut i = this.inner.lock().await;
                if this.current(&context) {
                    i.state.switching = false;
                    i.state.switch_progress = None;
                }
                // Admission opens only after the old progress is cleared.
                drop(permit);
                drop(i);
                this.publish_control(&context, error).await;
            };
            if self.switch_protection.waits_for_display() {
                // The observer must continue consuming and reconciling input
                // transitions instead of filling its queue during settling.
                tokio::spawn(settling);
            } else {
                settling.await;
            }
        }
    }
    pub(super) async fn inject_wait(&self, link: &Link, target: &str) -> Result<()> {
        ensure!(self.current(link), "共享会话已结束");
        let mut observed = self.observed.subscribe();
        let host = self.snapshot().await.device_id == target;
        ensure!(self.current(link), "共享会话已结束");
        self.post_input_switch(link, target, host).await?;
        let wait = async {
            loop {
                let (session, change) = observed.recv().await?;
                if session == link.id && change.to == target {
                    return Ok::<_, anyhow::Error>(());
                }
            }
        };
        tokio::select! {
            _=link.session.closed.cancelled()=>bail!("共享会话已结束"),
            result=tokio::time::timeout(Duration::from_millis(2500),wait)=>result.context("未收到 Deskflow 键鼠恢复确认")?,
        }
    }
    async fn post_input_switch(&self, link: &Link, target: &str, host: bool) -> Result<()> {
        self.trace(
            "input.injectRequested",
            json!({"session":link.id,"target":target}),
        )
        .await;
        ensure!(self.current(link), "共享会话已结束");
        let result = self.platform.inject(host).await;
        self.trace(
            "input.injectReturned",
            json!({
                "session":link.id,"target":target,"nativeAccepted":result.is_ok(),
                "engineConfirmed":false,"nativeReply":result.as_ref().ok(),
                "error":result.as_ref().err().map(|e|format!("{e:#}"))
            }),
        )
        .await;
        result.map(|_| ())
    }
    pub(super) async fn keyboard_switch(
        &self,
        link: &Arc<Link>,
        target: String,
        cross: Option<f64>,
    ) -> Result<()> {
        // Serialize the owner check and injection with transition effects. Drop
        // this before awaiting completion so the observer can acknowledge it.
        let effects = self.effects.lock().await;
        ensure!(self.current(link), "共享会话已结束");
        let s = self.snapshot().await;
        ensure!(
            s.engine == "ready" && (!s.switching || self.switch_protection.settling()),
            "键鼠尚未就绪或正在切换"
        );
        ensure!(
            target == s.device_id || s.peer.as_ref().is_some_and(|p| p.id == target),
            "无效的切换目标"
        );
        ensure!(
            cross.is_none_or(|p| p.is_finite() && (0.0..=1.0).contains(&p)),
            "跨屏位置无效"
        );
        if s.active_device_id.as_ref() == Some(&target) {
            self.trace(
                "input.transferSkipped",
                json!({"session":link.id,"target":target,"reason":"alreadyActive"}),
            )
            .await;
            return Ok(());
        }
        let manual = s
            .session_layout
            .as_ref()
            .is_some_and(|l| l.video == "manual");
        let retained = if target == s.device_id {
            pointer::selected(&s.cursor_displays, &s.config.retained_display_id).is_some()
        } else {
            s.peer.as_ref().is_some_and(|p| p.retained_display)
        };
        let gated_edge = manual && !retained;
        let open_peer_edge =
            gated_edge && target != s.device_id && self.engine_provider_edges().await.outgoing;
        let native_edge = cfg!(target_os = "macos")
            && gated_edge
            && !open_peer_edge
            && cross.is_some()
            && target != s.device_id;
        if !self.command_pending.load(Ordering::Acquire) && manual {
            ensure!(
                retained
                    || (s.display_status != "uncertain"
                        && s.display_device_id.as_ref() == Some(&target)),
                "目标没有可见屏幕，请使用快捷键或按钮切换画面"
            );
        }
        ensure!(
            self.keyboard_pending
                .compare_exchange(0, link.id, Ordering::AcqRel, Ordering::Acquire)
                .is_ok(),
            "正在切换，请稍后"
        );
        let started = std::time::Instant::now();
        let generation = link.input_generation.load(Ordering::Acquire);
        self.trace(
            "input.transferStarted",
            json!({
                "session": link.id,
                "target": target,
                "cross": cross,
                "gatedEdge": gated_edge,
                "openPeerEdge": open_peer_edge,
                "nativeEdge": native_edge,
                "cursor": pointer::cursor().ok(),
                "layout": s.session_layout,
                "display": s.display_device_id,
                "retained": retained,
            }),
        )
        .await;
        let result=async {
            if self.command_pending.load(Ordering::Acquire) { self.disable_primary_route()?; }
            let mut completed=self.completed.subscribe();
            ensure!(self.current(link),"共享会话已结束");
            let mut edge_retry: Option<(Point, Point, (i32, i32), String)> = None;
            if native_edge {
                #[cfg(target_os = "macos")]
                self.cross_visible_native_edge(link, &target, cross.unwrap()).await?;
            } else if let Some(position)=cross.filter(|_| (!gated_edge || open_peer_edge) && target != s.device_id) {
                let side=s.session_layout.as_ref().context("未设置布局")?.host_side.as_str();
                let (inside, exit)=pointer::edge_approach(&s.cursor_displays,side,position)?;
                let nudge = pointer::edge_exit_nudge(side);
                let on_exit_edge = |current: Point| {
                    if matches!(side, "left" | "right") {
                        (current.x - exit.x).abs() < 2.0
                    } else {
                        (current.y - exit.y).abs() < 2.0
                    }
                };
                if open_peer_edge && pointer::cursor().ok().is_some_and(on_exit_edge) {
                    self.platform.point(inside.x,inside.y).await?;
                    tokio::time::sleep(Duration::from_millis(16)).await;
                }
                self.trace("input.nativeEdgeExit", json!({"session":link.id,"target":target,"openPeerEdge":open_peer_edge,"fraction":position,"exit":exit,"nudge":nudge})).await;
                self.platform.point_with_nudge(exit.x,exit.y,nudge).await?;
                if open_peer_edge {
                    edge_retry = Some((inside, exit, nudge, side.to_owned()));
                }
            } else { self.post_input_switch(link,&target,target==s.device_id).await?; }
            drop(effects);
            let wait=async {
                loop {
                    let change=completed.recv().await?;
                    if change.session==link.id && change.to==target {
                        return match change.error { Some(error)=>Err(anyhow::anyhow!(error)),None=>Ok(change.position) };
                    }
                }
            };
            let entry_point = if let Some((inside, exit, nudge, side)) = edge_retry {
                tokio::pin!(wait);
                let first = tokio::select! {
                    _=link.session.closed.cancelled()=>bail!("共享会话已结束"),
                    result=tokio::time::timeout(Duration::from_millis(200), &mut wait)=>result,
                };
                match first {
                    Ok(done) => done?,
                    Err(_) => {
                        self.trace("input.nativeEdgeRetry", json!({"session":link.id,"target":target,"exit":exit,"nudge":nudge})).await;
                        let _ = self.platform.point(inside.x, inside.y).await;
                        tokio::time::sleep(Duration::from_millis(16)).await;
                        let _ = self.platform.point_with_nudge(exit.x, exit.y, nudge).await;
                        let second = tokio::select! {
                            _=link.session.closed.cancelled()=>bail!("共享会话已结束"),
                            result=tokio::time::timeout(Duration::from_millis(400), &mut wait)=>result,
                        };
                        match second {
                            Ok(done) => done?,
                            Err(_) => {
                                // Pull cursor back onto the retained display immediately so it
                                // is never stranded on an invisible shared monitor.
                                if let Some(panel) = pointer::selected(&s.cursor_displays, &s.config.retained_display_id) {
                                    let back = pointer::landing(&panel.bounds, exit, &side);
                                    let _ = self.platform.point(back.x, back.y).await;
                                }
                                bail!("未收到 Deskflow 边缘穿屏确认，已将鼠标拉回当前屏幕");
                            }
                        }
                    }
                }
            } else {
                tokio::select! {
                    _=link.session.closed.cancelled()=>bail!("共享会话已结束"),
                    result=tokio::time::timeout(Duration::from_secs(12),wait)=>result.context("未收到 Deskflow 键鼠转移确认；请停止共享后重新连接，若再次发生请导出诊断日志")?,
                }?
            };
            ensure!(link.input_generation.load(Ordering::Acquire) == generation && self.snapshot().await.engine == "ready", "键鼠连接已中断，请等待重新连接");
            if let Some(position) = cross.filter(|_| gated_edge && !native_edge && !open_peer_edge) {
                // Only adjust the provider's own OS cursor when returning to a
                // shared-only provider. Never warp a remote receiver's OS cursor
                // after a jump hotkey: Deskflow Server owns the receiver position
                // and immediately overwrites it with absolute coordinates on the
                // next mouse move, causing cursor snap-back and drift.
                ensure!(self.current(link) && self.snapshot().await.active_device_id.as_ref() == Some(&target), "键鼠归属已变化，取消鼠标落点");
                if target == s.device_id {
                    let _effects = self.effects.lock().await;
                    self.place_shared_pointer_after_entry(link, position, entry_point)
                        .await?;
                }
            }
            Ok(())
        }.await;
        self.keyboard_pending
            .compare_exchange(link.id, 0, Ordering::AcqRel, Ordering::Acquire)
            .ok();
        let diagnostics = if result.is_err() && self.current(link) && platform() == "darwin" {
            match tokio::time::timeout(Duration::from_secs(1), self.platform.input_diagnostics())
                .await
            {
                Ok(Ok(status)) => status,
                Ok(Err(error)) => json!({"error":format!("{error:#}")}),
                Err(_) => json!({"error":"键鼠状态诊断超时"}),
            }
        } else {
            Value::Null
        };
        let after = self.snapshot().await;
        self.trace(
            "input.transferCompleted",
            json!({
                "session":link.id,"target":target,"from":s.active_device_id,
                "active":after.active_device_id,"engine":after.engine,
                "engineConfirmed":result.is_ok(),"elapsedMs":started.elapsed().as_millis(),
                "error":result.as_ref().err().map(|e|format!("{e:#}")),"diagnostics":diagnostics,
            }),
        )
        .await;
        result
    }
    pub(super) async fn command_switch(
        self: &Arc<Self>,
        link: &Arc<Link>,
        target: String,
    ) -> Result<()> {
        self.command_switch_target(link, Some(target)).await
    }
    pub(super) async fn command_switch_target(
        self: &Arc<Self>,
        link: &Arc<Link>,
        target: Option<String>,
    ) -> Result<()> {
        if self.session_uses_signal(link).await {
            self.remind_signal_source(&self.snapshot().await);
            return self.command_output_switch(link, target).await;
        }
        let _command = self
            .commands
            .try_lock()
            .map_err(|_| anyhow::anyhow!("正在切换，请稍后"))?;
        let protection = self.switch_protection.enter(target.as_deref())?;
        ensure!(self.current(link), "共享会话已结束");
        let recovery = self.display_recovery.lock().await.pending();
        if let Some(token) = recovery {
            let _effects = self.effects.lock().await;
            self.prepare_resumed_switch(link, token).await?;
        }
        let mut s = self.snapshot().await;
        if s.display_status == "uncertain" {
            // Recover routing before resolving a toggle, without changing its
            // direction based on keyboard ownership or a pre-failure cache.
            let source = self
                .query_display_source(link)
                .await
                .context("画面来源尚未恢复，请稍后重试或使用显示器实体按键恢复")?;
            let mut i = self.inner.lock().await;
            ensure!(self.current(link), "共享会话已结束");
            i.state.display_source = Some(DisplaySource::Ddc {
                device: source.clone(),
            });
            i.state.display_device_id = Some(source);
            i.state.display_status = "commanded".into();
            s = i.state.clone();
        }
        // Resolve toggles at the provider using the last picture command,
        // except after resume, when a fresh DDC observation is required above.
        let target = match target {
            Some(target) => target,
            None if s.display_device_id.as_ref() == Some(&s.device_id) => {
                s.peer.as_ref().context("对端未连接")?.id.clone()
            }
            None => s.device_id.clone(),
        };
        protection.target(&target);
        self.trace("switch.command", json!({"target":target,"active":s.active_device_id,"display":s.display_device_id,"session":link.id})).await;
        ensure!(
            s.display_status != "uncertain",
            "画面状态不确定，请手动恢复提供端画面后重新开始共享"
        );
        // An inactive input may not appear in the target's display enumeration.
        // Send the chosen target through the current source instead of vetoing
        // it on enumeration; recovery verifies the result with a fresh readback.
        self.command_pending.store(true, Ordering::Release);
        let result = async {
            self.switch_stage(link, SwitchStage::TransferringInput)
                .await?;
            self.keyboard_switch(link, target.clone(), None)
                .await
                .context("转移键鼠失败")?;
            let _effects = self.effects.lock().await;
            ensure!(self.current(link), "共享会话已结束");
            ensure!(
                self.snapshot().await.active_device_id.as_ref() == Some(&target),
                "键鼠已发生新的跨屏，请重试"
            );
            self.inner.lock().await.state.switching = true;
            self.switch_stage(link, SwitchStage::WritingInput).await?;
            let result = match self
                .write_display_with_retry(link, &target)
                .await
                .context("发送输入源指令失败")
            {
                Ok(()) => match recovery {
                    Some(token) => self.confirm_resumed_switch(link, token, &target).await,
                    None => Ok(()),
                },
                Err(error) => Err(error),
            };
            // An accepted DDC write with temporarily unavailable readback is
            // not a failed input transfer. Rolling it back causes the first
            // press to move input twice while the monitor is changing source.
            let rollback = result
                .as_ref()
                .err()
                .is_some_and(|error| !error.is::<super::display_recovery::ReadbackUnavailable>());
            if rollback && self.current(link) {
                if let Some(from) = &s.active_device_id {
                    if from != &target {
                        let restored = self.inject_wait(link, from).await.is_ok();
                        self.inner.lock().await.state.active_device_id =
                            restored.then(|| from.clone());
                    }
                }
            }
            result
        }
        .await;
        let restore_owner = if result.is_ok() && target != s.device_id {
            Some(target.as_str())
        } else {
            None
        };
        if self.current(link) {
            self.sync_windows_provider_edge(link, restore_owner).await;
        }
        self.command_pending.store(false, Ordering::Release);
        if self.current(link) {
            self.settle_display(&protection, Some(link), &target, result.is_ok())
                .await;
        }
        if self.current(link) {
            {
                let mut i = self.inner.lock().await;
                i.state.switching = false;
                i.state.switch_progress = None;
                drop(protection);
            }
            self.publish_control(link, result.as_ref().err().map(|e| format!("{e:#}")))
                .await;
        } else {
            drop(protection);
        }
        result
    }
    pub async fn switch_to(self: &Arc<Self>, local: bool) -> Result<()> {
        if self.snapshot().await.config.mode == OperationMode::DisplayOnly {
            return self.switch_display_only(Some(local)).await;
        }
        let link = self
            .link
            .lock()
            .await
            .clone()
            .context("另一台电脑尚未连接")?;
        let s = self.snapshot().await;
        if s.config.role != "host" {
            self.remind_signal_source(&s);
        }
        let target = if local {
            s.device_id
        } else {
            s.peer.context("另一台电脑尚未连接")?.id
        };
        if s.config.role == "host" {
            self.command_switch(&link, target).await
        } else {
            link.session
                .request("switch", json!(target), Duration::from_secs(60))
                .await
                .map(|_| ())
        }
    }
    pub async fn toggle(self: &Arc<Self>) -> Result<()> {
        if self.snapshot().await.config.mode == OperationMode::DisplayOnly {
            return self.switch_display_only(None).await;
        }
        let s = self.snapshot().await;
        if s.config.role != "host" {
            self.remind_signal_source(&s);
        }
        let link = self
            .link
            .lock()
            .await
            .clone()
            .context("另一台电脑尚未连接")?;
        if s.config.role == "host" {
            self.command_switch_target(&link, None).await
        } else {
            link.session
                .request("toggle", Value::Null, Duration::from_secs(60))
                .await
                .map(|_| ())
        }
    }
    pub async fn test_input(&self, value: u16) -> Result<()> {
        let _lifecycle = self
            .start_stop
            .try_lock()
            .map_err(|_| anyhow::anyhow!("正在处理其他操作，请稍候再切换"))?;
        let s = self.snapshot().await;
        let epoch = self.epoch.load(Ordering::Acquire);
        ensure!(!s.running, "请先停止共享");
        s.config.ready()?;
        ensure!(
            s.config.display_method == DisplayMethod::Ddc,
            "自动选源模式请通过切换按钮测试，不发送 DDC 指令"
        );
        ensure!(
            Some(value) == s.config.local_input || Some(value) == s.config.peer_input,
            "只能测试已保存输入源"
        );
        let label = if Some(value) == s.config.local_input {
            "local"
        } else {
            "peer"
        };
        let protection = self.switch_protection.enter(Some(label))?;
        let target = {
            let mut i = self.inner.lock().await;
            let target = if Some(value) == s.config.local_input {
                Some(s.device_id.clone())
            } else {
                i.store
                    .value
                    .trusted_peer
                    .as_ref()
                    .map(|p| p.id.to_string())
            };
            // A timed-out or cancelled call may already have changed the monitor.
            // Never retain the previous source as a usable DDC sender.
            i.state.display_device_id = None;
            i.state.display_target = None;
            i.state.display_status = "uncertain".into();
            i.state.display_source = None;
            target
        };
        self.publish();
        self.record_ddc_test(&s.config, value, false).await;
        let result = self
            .platform
            .input_with_protocol(&s.config.display_id, value, s.config.input_protocol())
            .await;
        ensure!(
            self.epoch.load(Ordering::Acquire) == epoch,
            "切换已取消，正在恢复输出"
        );
        if result.is_ok() && s.config.mode == OperationMode::DisplayOnly {
            let mut i = self.inner.lock().await;
            i.state.display_target = Some(
                if Some(value) == s.config.local_input {
                    "local"
                } else {
                    "peer"
                }
                .into(),
            );
            i.state.display_status = "commanded".into();
        } else if let Some(target) = target.filter(|_| result.is_ok()) {
            let mut i = self.inner.lock().await;
            i.state.display_device_id = Some(target.clone());
            i.state.last_display_device_id = Some(target);
            i.state.display_status = "commanded".into();
        }
        self.settle_display(&protection, None, label, result.is_ok())
            .await;
        self.record_ddc_test(
            &s.config,
            value,
            result.is_ok() && self.epoch.load(Ordering::Acquire) == epoch,
        )
        .await;
        {
            let mut i = self.inner.lock().await;
            i.state.switching = false;
            i.state.switch_progress = None;
            drop(protection);
        }
        self.publish();
        result?;
        self.log("info", "输入切换指令已发送，请以实际画面为准")
            .await;
        Ok(())
    }
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    #[tokio::test]
    async fn automatic_edges_preserve_ddc_policy_and_never_use_the_manual_gate() {
        for mode in ["keep", "follow"] {
            for target_local in [false, true] {
                for retained in [false, true] {
                    for side in ["left", "right", "top", "bottom"] {
                        let directory = tempfile::tempdir().unwrap();
                        let runtime =
                            super::super::pointer_bridge::tests::fixture(directory.path(), "host");
                        let local = runtime.snapshot().await.device_id;
                        let peer = uuid::Uuid::new_v4().to_string();
                        let (source, target) = if target_local {
                            (peer.clone(), local.clone())
                        } else {
                            (local.clone(), peer.clone())
                        };
                        let writes = mode == "follow" || !retained;
                        {
                            let mut i = runtime.inner.lock().await;
                            i.state.engine = "ready".into();
                            i.state.session_layout = Some(Layout {
                                host_side: side.into(),
                                video: mode.into(),
                            });
                            i.state.config.layout_side = side.into();
                            i.state.config.cross_screen_video = mode.into();
                            i.state.config.retained_display_id = if !target_local || retained {
                                "internal".into()
                            } else {
                                String::new()
                            };
                            i.state.config.display_id = "external".into();
                            i.state.config.local_input = Some(3);
                            i.state.config.peer_input = Some(1);
                            i.state.active_device_id = Some(source.clone());
                            i.state.display_device_id = Some(source.clone());
                            i.state.last_display_device_id = Some(source.clone());
                            i.state.peer = Some(Peer {
                                id: peer,
                                name: "Receiver".into(),
                                platform: "win32".into(),
                                fingerprint: "a".repeat(64),
                                file_transfer: false,
                                lock_control: false,
                                input_configured: true,
                                retained_display: !target_local && retained,
                                modifier_mapping: ModifierMapping::Original,
                            });
                        }
                        // No engine/reloader is installed. Automatic modes must
                        // use their ordinary native links, never the manual gate.
                        let config = directory.path().join("deskflow/server.conf");
                        std::fs::create_dir_all(config.parent().unwrap()).unwrap();
                        std::fs::write(&config, "unchanged automatic layout").unwrap();
                        let native = runtime.platform.resources.join("native/bin");
                        std::fs::create_dir_all(&native).unwrap();
                        let input = native.join("mac-hotkey");
                        let ddc = runtime.platform.mac_ddc_helper();
                        for (path, script) in [
                            (&input, "#!/bin/sh\ncase \"$1\" in\nhost|pointer) echo \"$*\" >> \"$0.calls\"; echo sent ;;\n*) exit 9 ;;\nesac\n"),
                            (&ddc, "#!/bin/sh\ntest \"$1\" = display && test \"$2\" = external && test \"$3\" = set && test \"$4\" = input || exit 9\ncase \"$5\" in 1|3) ;; *) exit 9 ;; esac\necho \"$*\" >> \"$0.calls\"\n"),
                        ] {
                            std::fs::write(path, script).unwrap();
                            std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o700)).unwrap();
                        }
                        let (remote, mut requests) =
                            super::super::pointer_bridge::tests::attach_with_requests(&runtime)
                                .await;
                        let link = runtime.link.lock().await.clone().unwrap();
                        let replying = remote.clone();
                        let received = Arc::new(AtomicU64::new(0));
                        let count = received.clone();
                        let destination = target.clone();
                        let receiver = tokio::spawn(async move {
                            while let Some(next) = requests.recv().await {
                                if let Incoming::Request {
                                    id,
                                    method,
                                    payload,
                                } = next
                                {
                                    if method == "wake-display" {
                                        assert!(payload.is_null());
                                        replying.reply(id, Ok(json!(true))).await.unwrap();
                                        continue;
                                    }
                                    if writes {
                                        // Both endpoints receive one fixed
                                        // target, whichever endpoint is first.
                                        assert_eq!(method, "set-input");
                                        assert_eq!(payload, json!(destination));
                                    } else {
                                        assert!(!target_local, "Local independent-screen landing uses the local helper");
                                        assert_eq!(method, "land-pointer");
                                        assert!(payload.is_null());
                                    }
                                    count.fetch_add(1, Ordering::AcqRel);
                                    replying.reply(id, Ok(json!(true))).await.unwrap();
                                }
                            }
                        });
                        let observing = runtime.clone();
                        let context = link.clone();
                        let marker = input.with_extension("calls");
                        let from = source.clone();
                        let to = target.clone();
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
                                        from,
                                        to,
                                        position: Some(Point { x: 1.0, y: 300.0 }),
                                    },
                                )
                                .await;
                        });
                        runtime
                            .keyboard_switch(&link, target.clone(), Some(0.4))
                            .await
                            .unwrap();
                        observer.await.unwrap();
                        let state = runtime.snapshot().await;
                        assert_eq!(
                            state.active_device_id,
                            Some(target.clone()),
                            "{mode}/{side}/{target_local}/{retained}"
                        );
                        assert_eq!(
                            state.display_device_id,
                            Some(if writes { target } else { source })
                        );
                        assert!(!state.switching);
                        assert_eq!(state.display_status, "commanded");
                        assert_eq!(ddc.with_extension("calls").exists(), writes);
                        if writes {
                            assert_eq!(
                                std::fs::read_to_string(ddc.with_extension("calls"))
                                    .unwrap()
                                    .trim(),
                                format!(
                                    "display external set input {}",
                                    if target_local { 3 } else { 1 }
                                )
                            );
                        }
                        assert_eq!(
                            received.load(Ordering::Acquire),
                            u64::from(writes || !target_local)
                        );
                        let calls = std::fs::read_to_string(input.with_extension("calls")).unwrap();
                        let calls: Vec<_> = calls.lines().collect();
                        // This fixture has just one visible Mac panel. Native
                        // entry is already on it; do not issue a second warp.
                        assert_eq!(calls.len(), 1);
                        assert_eq!(
                            calls[0].split_whitespace().next().unwrap(),
                            if target_local { "host" } else { "pointer" }
                        );
                        assert_eq!(
                            std::fs::read_to_string(config).unwrap(),
                            "unchanged automatic layout"
                        );
                        assert!(runtime.engine.lock().await.is_none());
                        assert!(!runtime.command_pending.load(Ordering::Acquire));
                        assert_eq!(runtime.keyboard_pending.load(Ordering::Acquire), 0);
                        remote.close();
                        receiver.abort();
                        let _ = receiver.await;
                    }
                }
            }
        }
    }

    #[tokio::test]
    async fn native_acceptance_needs_engine_confirmation_before_ddc() {
        for confirm in [false, true] {
            let directory = tempfile::tempdir().unwrap();
            let runtime = super::super::pointer_bridge::tests::fixture(directory.path(), "host");
            let local = runtime.snapshot().await.device_id;
            {
                let mut i = runtime.inner.lock().await;
                i.state.engine = "ready".into();
                i.state.active_device_id = Some(local.clone());
                i.state.display_device_id = Some(local.clone());
                i.state.last_display_device_id = Some(local.clone());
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
            let native = runtime.platform.resources.join("native/bin");
            std::fs::create_dir_all(&native).unwrap();
            let hotkey = native.join("mac-hotkey");
            let ddc = runtime.platform.mac_ddc_helper();
            for (path, script) in [
                (&hotkey, "#!/bin/sh\ncase \"$1\" in\ndiagnose) echo '{\"accessibility\":true,\"postEventAccess\":true,\"secureEventInput\":false}' ;;\npeer) echo sent >> \"$0.calls\"; echo sent ;;\n*) exit 9 ;;\nesac\n"),
                (&ddc, "#!/bin/sh\necho ddc >> \"$0.calls\"\n"),
            ] {
                std::fs::write(path, script).unwrap();
                std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o700)).unwrap();
            }
            let (remote, mut requests) =
                super::super::pointer_bridge::tests::attach_with_requests(&runtime).await;
            let link = runtime.link.lock().await.clone().unwrap();
            let remote_count = Arc::new(AtomicU64::new(0));
            let count = remote_count.clone();
            let replying = remote.clone();
            let receiver = tokio::spawn(async move {
                while let Some(next) = requests.recv().await {
                    if let Incoming::Request {
                        id,
                        method,
                        payload,
                    } = next
                    {
                        if method == "wake-display" {
                            replying.reply(id, Ok(json!(true))).await.unwrap();
                            continue;
                        }
                        assert_eq!(
                            method, "set-input",
                            "DDC must never run signal output actions"
                        );
                        assert_eq!(payload, json!("receiver"));
                        count.fetch_add(1, Ordering::AcqRel);
                        replying.reply(id, Ok(json!(true))).await.unwrap();
                    }
                }
            });
            let observer = if confirm {
                let rt = runtime.clone();
                let context = link.clone();
                let marker = hotkey.with_extension("calls");
                let ddc_marker = ddc.with_extension("calls");
                Some(tokio::spawn(async move {
                    tokio::time::timeout(Duration::from_secs(3), async {
                        while !marker.exists() {
                            tokio::time::sleep(Duration::from_millis(5)).await;
                        }
                    })
                    .await
                    .unwrap();
                    assert!(
                        !ddc_marker.exists(),
                        "Native acceptance alone cannot start DDC"
                    );
                    rt.observe_transition(
                        &context,
                        Transition {
                            from: local,
                            to: "receiver".into(),
                            position: None,
                        },
                    )
                    .await;
                }))
            } else {
                None
            };
            let result = runtime.command_switch(&link, "receiver".into()).await;
            assert_eq!(result.is_ok(), confirm);
            if let Some(observer) = observer {
                observer.await.unwrap();
            }
            assert_eq!(ddc.with_extension("calls").exists(), confirm);
            assert_eq!(remote_count.load(Ordering::Acquire), u64::from(confirm));
            assert!(!runtime.command_pending.load(Ordering::Acquire));
            assert_eq!(runtime.keyboard_pending.load(Ordering::Acquire), 0);
            let state = runtime.snapshot().await;
            let expected = if confirm {
                "receiver"
            } else {
                &state.device_id
            };
            assert_eq!(state.active_device_id.as_deref(), Some(expected));
            assert_eq!(state.display_device_id.as_deref(), Some(expected));
            let records: Vec<Value> =
                std::fs::read_to_string(directory.path().join("logs/deskflow-ddc.jsonl"))
                    .unwrap()
                    .lines()
                    .map(|line| serde_json::from_str(line).unwrap())
                    .collect();
            let accepted = records
                .iter()
                .find(|r| r["event"] == "input.injectReturned")
                .unwrap();
            assert_eq!(accepted["details"]["nativeAccepted"], true);
            assert_eq!(accepted["details"]["engineConfirmed"], false);
            let completed = records
                .iter()
                .find(|r| r["event"] == "input.transferCompleted")
                .unwrap();
            assert_eq!(completed["details"]["engineConfirmed"], confirm);
            if !confirm {
                assert_eq!(completed["details"]["diagnostics"]["postEventAccess"], true);
                let message = format!("{:#}", result.unwrap_err());
                assert!(message.contains("停止共享后重新连接"));
                assert!(!message.contains("辅助功能权限"));
            }
            remote.close();
            receiver.await.unwrap();
        }
    }

    #[tokio::test]
    async fn open_peer_edge_uses_native_exit_without_hotkey_or_remote_warp() {
        for side in ["left", "right", "top", "bottom"] {
            let directory = tempfile::tempdir().unwrap();
            let runtime = super::super::pointer_bridge::tests::fixture(directory.path(), "host");
            let local = runtime.snapshot().await.device_id;
            let peer = uuid::Uuid::new_v4().to_string();
            {
                let mut i = runtime.inner.lock().await;
                i.state.engine = "ready".into();
                i.state.config.layout_side = side.into();
                i.state.config.cross_screen_video = "manual".into();
                i.state.config.retained_display_id = "retained".into();
                i.state.cursor_displays = vec![
                    Panel {
                        id: "retained".into(),
                        name: "DISPLAY1".into(),
                        internal: false,
                        bounds: crate::pointer::Bounds {
                            x: 0.0,
                            y: 0.0,
                            width: 3840.0,
                            height: 2160.0,
                        },
                    },
                    Panel {
                        id: "shared".into(),
                        name: "DISPLAY2".into(),
                        internal: false,
                        bounds: crate::pointer::Bounds {
                            x: 3840.0,
                            y: 0.0,
                            width: 3840.0,
                            height: 2160.0,
                        },
                    },
                ];
                i.state.session_layout = Some(Layout {
                    host_side: side.into(),
                    video: "manual".into(),
                });
                i.state.active_device_id = Some(local.clone());
                i.state.display_device_id = Some(peer.clone());
                i.state.last_display_device_id = Some(peer.clone());
                i.state.display_status = "commanded".into();
                i.state.peer = Some(Peer {
                    id: peer.clone(),
                    name: "Mac".into(),
                    platform: "darwin".into(),
                    fingerprint: "a".repeat(64),
                    file_transfer: false,
                    lock_control: false,
                    input_configured: true,
                    retained_display: false,
                    modifier_mapping: ModifierMapping::Original,
                });
            }
            *runtime.engine.lock().await =
                Some(Engine::test_with_provider_edges(engine::ProviderEdges {
                    outgoing: true,
                    incoming: false,
                }));
            let native = runtime.platform.resources.join("native/bin");
            std::fs::create_dir_all(&native).unwrap();
            let helper = native.join("mac-hotkey");
            // Reject any jump hotkey (`host` or `peer`); only `pointer` is allowed.
            std::fs::write(
                &helper,
                "#!/bin/sh\n[ \"$1\" = pointer ] || exit 9\necho \"$*\" >> \"$0.calls\"\necho positioned\n",
            )
            .unwrap();
            std::fs::set_permissions(&helper, std::fs::Permissions::from_mode(0o700)).unwrap();
            let (remote, mut requests) =
                super::super::pointer_bridge::tests::attach_with_requests(&runtime).await;
            let link = runtime.link.lock().await.clone().unwrap();
            let observing = runtime.clone();
            let context = link.clone();
            let marker = helper.with_extension("calls");
            let from = local.clone();
            let to = peer.clone();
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
                            from,
                            to,
                            position: Some(Point { x: 0.0, y: 720.0 }),
                        },
                    )
                    .await;
            });
            runtime
                .keyboard_switch(&link, peer.clone(), Some(0.5))
                .await
                .unwrap();
            observer.await.unwrap();
            let state = runtime.snapshot().await;
            assert_eq!(state.active_device_id.as_deref(), Some(peer.as_str()));
            assert_eq!(state.display_device_id.as_deref(), Some(peer.as_str()));
            let calls = std::fs::read_to_string(helper.with_extension("calls")).unwrap();
            let last = calls.lines().last().unwrap();
            let expected_exit = pointer::exit(&state.cursor_displays, side, 0.5).unwrap();
            assert_eq!(
                last,
                format!("pointer {} {}", expected_exit.x, expected_exit.y),
                "{side}"
            );
            while let Ok(message) = requests.try_recv() {
                assert!(
                    matches!(message, Incoming::Event { .. }),
                    "Open peer edge must never send remote place-shared-pointer RPC"
                );
            }
            runtime
                .engine
                .lock()
                .await
                .as_mut()
                .unwrap()
                .stop()
                .await
                .unwrap();
            remote.close();
        }
    }

    #[tokio::test]
    async fn pre_wake_target_wakes_remote_and_local_displays_and_ignores_unsupported_peer() {
        let directory = tempfile::tempdir().unwrap();
        let runtime = super::super::pointer_bridge::tests::fixture(directory.path(), "host");
        let local_id = runtime.snapshot().await.device_id;
        let peer_id = uuid::Uuid::new_v4().to_string();
        let (remote, mut requests) =
            super::super::pointer_bridge::tests::attach_with_requests(&runtime).await;
        let link = runtime.link.lock().await.clone().unwrap();

        // 1. Remote target: sends wake-display RPC and tolerates an older peer returning an error.
        let responder = tokio::spawn(async move {
            let mut saw_wake = false;
            if let Some(Incoming::Request { id, method, .. }) = requests.recv().await {
                if method == "wake-display" {
                    saw_wake = true;
                    let _ = remote.reply(id, Err(anyhow::anyhow!("未知控制指令"))).await;
                }
            }
            remote.close();
            saw_wake
        });
        runtime.pre_wake_target(&link, &peer_id).await;
        assert!(
            responder.await.unwrap(),
            "expected wake-display RPC for remote target"
        );
        assert_eq!(runtime.platform.wake_display_calls(), 0);

        // 2. Local target: wakes local display directly without sending a remote RPC.
        runtime.pre_wake_target(&link, &local_id).await;
        assert_eq!(runtime.platform.wake_display_calls(), 1);
    }

    #[tokio::test]
    async fn adaptive_ddc_skips_redundant_supplementary_write_after_verified_readbacks() {
        let directory = tempfile::tempdir().unwrap();
        let runtime = super::super::pointer_bridge::tests::fixture(directory.path(), "host");
        let local_id = runtime.snapshot().await.device_id;
        let peer_id = uuid::Uuid::new_v4().to_string();
        {
            let mut i = runtime.inner.lock().await;
            i.state.connected = true;
            i.state.config.display_id = "external".into();
            i.state.config.local_input = Some(3);
            i.state.config.peer_input = Some(1);
            i.state.display_device_id = Some(local_id.clone());
            i.state.last_display_device_id = Some(local_id.clone());
            i.state.display_status = "known".into();
            i.state.peer = Some(Peer {
                id: peer_id.clone(),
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
        let native = runtime.platform.resources.join("native/bin");
        std::fs::create_dir_all(&native).unwrap();
        let ddc = runtime.platform.mac_ddc_helper();
        std::fs::write(&ddc, "#!/bin/sh\necho \"$*\" >> \"$0.calls\"\n").unwrap();
        std::fs::set_permissions(&ddc, std::fs::Permissions::from_mode(0o700)).unwrap();

        let (remote, mut requests) =
            super::super::pointer_bridge::tests::attach_with_requests(&runtime).await;
        let link = runtime.link.lock().await.clone().unwrap();
        let remote_writes = Arc::new(AtomicU64::new(0));
        let remote_writes_clone = remote_writes.clone();
        let replying = remote.clone();
        let receiver = tokio::spawn(async move {
            while let Some(next) = requests.recv().await {
                if let Incoming::Request { id, method, .. } = next {
                    if method == "set-input" {
                        remote_writes_clone.fetch_add(1, Ordering::AcqRel);
                    }
                    let _ = replying.reply(id, Ok(json!(true))).await;
                }
            }
        });

        // 1. Before 2 verified readbacks, supplementary write is still sent to alternate.
        runtime.write_display_with_retry(&link, &peer_id).await.unwrap();
        assert_eq!(remote_writes.load(Ordering::Acquire), 1);

        // 2. Once 2 readbacks confirm single-write reliability for this source, skip supplementary write.
        {
            let mut i = runtime.inner.lock().await;
            i.state.display_device_id = Some(local_id.clone());
            i.ddc_single_write_confirmed.insert(local_id.clone(), 2);
        }
        runtime.write_display_with_retry(&link, &peer_id).await.unwrap();
        assert_eq!(
            remote_writes.load(Ordering::Acquire),
            1,
            "verified source should skip redundant 250ms supplementary write"
        );

        // 3. Clearing confirmation (e.g. after readback bounce/timeout) restores supplementary write.
        {
            let mut i = runtime.inner.lock().await;
            i.state.display_device_id = Some(local_id.clone());
            i.ddc_single_write_confirmed.remove(&local_id);
        }
        runtime.write_display_with_retry(&link, &peer_id).await.unwrap();
        assert_eq!(remote_writes.load(Ordering::Acquire), 2);

        remote.close();
        receiver.await.unwrap();
    }
}
