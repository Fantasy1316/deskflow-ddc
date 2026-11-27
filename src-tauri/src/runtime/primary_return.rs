//! The native emergency chord returns input immediately. Its marker only grants
//! that specific return permission to bypass ordinary hidden-screen edge policy.
use super::*;
use std::{sync::Mutex as SyncMutex, time::Instant};

#[derive(Default)]
pub(super) struct Intent(SyncMutex<Option<Request>>);

struct Request {
    session: u64,
    generation: u64,
    received: Instant,
    confirmed: bool,
    finished: Option<Instant>,
}

impl Intent {
    pub(super) fn active(&self, session: u64) -> bool {
        self.0
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|r| r.session == session && r.finished.is_none())
    }
    pub(super) fn pending(&self, link: &Link) -> bool {
        self.0.lock().unwrap().as_ref().is_some_and(|r| {
            r.session == link.id
                && r.finished.is_none()
                && r.generation == link.input_generation.load(Ordering::Acquire)
        })
    }

    pub(super) fn blocks_transition(
        &self,
        link: &Link,
        generation: u64,
        received: Instant,
    ) -> bool {
        self.0.lock().unwrap().as_ref().is_some_and(|r| {
            r.session == link.id
                && r.generation == generation
                && received >= r.received
                && r.finished.is_none_or(|finished| received <= finished)
        })
    }

    fn confirm(&self, link: &Link, generation: u64, received: Instant) -> bool {
        let mut state = self.0.lock().unwrap();
        let Some(request) = state.as_mut() else {
            return false;
        };
        if request.session != link.id
            || request.generation != generation
            || request.confirmed
            || request.finished.is_some()
            || received < request.received
            || received.duration_since(request.received) > Duration::from_millis(2500)
        {
            return false;
        }
        request.confirmed = true;
        true
    }

    fn clear(&self, link: &Link, generation: u64) {
        let mut state = self.0.lock().unwrap();
        if state
            .as_ref()
            .is_some_and(|r| r.session == link.id && r.generation == generation)
        {
            // Keep a cutoff for engine transitions queued behind slow output
            // restoration. A fresh edge after completion remains allowed.
            state.as_mut().unwrap().finished = Some(Instant::now());
        }
    }
}

impl Runtime {
    pub(super) fn ensure_input_generation(&self, link: &Link, generation: u64) -> Result<()> {
        ensure!(self.current(link), "共享会话已结束");
        ensure!(
            link.input_generation.load(Ordering::Acquire) == generation,
            "键鼠连接或恢复请求已变化，已取消旧切换"
        );
        Ok(())
    }

    pub(super) async fn request_primary_return(self: &Arc<Self>, link: &Arc<Link>, provider: &str) {
        let s = self.snapshot().await;
        if !self.current(link)
            || s.config.role != "host"
            || s.device_id != provider
            || !s.connected
            || s.engine != "ready"
            || s.emergency_stopping
            || self.primary_return.pending(link)
        {
            return;
        }
        let generation = link.input_generation.fetch_add(1, Ordering::AcqRel) + 1;
        *self.primary_return.0.lock().unwrap() = Some(Request {
            session: link.id,
            generation,
            received: Instant::now(),
            confirmed: false,
            finished: None,
        });
        // Cancel old waiters before subscribing for the new native confirmation.
        self.fail_input_waiters(link, &s);
        let mut completed = self.completed.subscribe();
        self.interrupt_switch_wait();
        let _ = self.disable_primary_route();
        self.trace(
            "input.primaryReturnRequested",
            json!({"session":link.id,
            "generation":generation,"target":provider,"entry":"emergencyShortcut"}),
        )
        .await;
        let rt = self.clone();
        let link = link.clone();
        let provider = provider.to_owned();
        tokio::spawn(async move {
            let wait = async {
                loop {
                    let result = completed.recv().await?;
                    if result.session == link.id && result.to == provider {
                        ensure!(result.error.is_none(), "键鼠连接已中断");
                        return Ok::<_, anyhow::Error>(());
                    }
                }
            };
            let confirmed = tokio::select! {
                _ = link.session.closed.cancelled() => false,
                result = tokio::time::timeout(Duration::from_millis(2500), wait) => matches!(result, Ok(Ok(()))),
            };
            rt.finish_primary_return(&link, generation, confirmed).await;
            rt.primary_return.clear(&link, generation);
        });
    }

    pub(super) async fn observe_primary_return(
        &self,
        link: &Link,
        change: &Transition,
        generation: u64,
        received: Instant,
        s: &Snapshot,
    ) -> bool {
        if change.to != s.device_id || !self.primary_return.confirm(link, generation, received) {
            return false;
        }
        {
            let mut i = self.inner.lock().await;
            if self.ensure_input_generation(link, generation).is_err() {
                return false;
            }
            i.state.active_device_id = Some(s.device_id.clone());
        }
        self.trace(
            "input.primaryReturnConfirmed",
            json!({"session":link.id,
            "generation":generation,"from":change.from,"to":change.to,"position":change.position}),
        )
        .await;
        let _ = self.completed.send(Completed {
            session: link.id,
            to: change.to.clone(),
            error: None,
            position: change.position,
        });
        self.publish_control(link, None).await;
        true
    }

    async fn finish_primary_return(&self, link: &Link, generation: u64, confirmed: bool) {
        // Let an already-running native command finish. Its generation checks
        // prevent subsequent output changes and rollback to the receiver.
        let _commands = self.commands.lock().await;
        self.switch_protection.wait_released().await;
        let _effects = self.effects.lock().await;
        if self.ensure_input_generation(link, generation).is_err() {
            return;
        }
        let s = self.snapshot().await;
        let result = if s.config.display_method == DisplayMethod::Signal {
            self.restore_outputs(link).await
        } else {
            self.write_primary_recovery_display(link, &s.device_id)
                .await
        };
        if self.ensure_input_generation(link, generation).is_err() {
            return;
        }
        {
            let mut i = self.inner.lock().await;
            if s.config.display_method == DisplayMethod::Signal {
                // Both outputs were restored. Automatic selection is unknown.
                i.state.reset_display();
                i.state.display_status = "uncertain".into();
            }
            i.state.switching = false;
            i.state.switch_progress = None;
        }
        let error = result
            .err()
            .map(|e| format!("返回主控后恢复画面失败：{e:#}；不会将键鼠退回被控端"));
        let error = error.or_else(|| {
            (!confirmed).then(|| {
                "未收到新的返回主控确认，已请求恢复显示输出；请检查本机键鼠，必要时停止共享".into()
            })
        });
        self.trace("input.primaryReturnCompleted", json!({"session":link.id,
            "generation":generation,"engineConfirmed":confirmed,"error":error,"pictureVerified":false})).await;
        if let Some(error) = &error {
            self.log("error", error).await;
        } else {
            self.log(
                "info",
                "键鼠已返回主控，已请求恢复画面；请以显示器实际画面为准",
            )
            .await;
        }
        self.publish_control(link, error).await;
        self.remind_signal_source(&self.snapshot().await);
    }
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn helper(rt: &Runtime, name: &str, body: &str) -> PathBuf {
        let path = rt.platform.resources.join("native/bin").join(name);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(
            &path,
            format!("#!/bin/sh\necho \"$*\" >> \"$0.calls\"\n{body}\n"),
        )
        .unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).unwrap();
        path.with_extension("calls")
    }

    async fn setup(
        path: &std::path::Path,
        method: DisplayMethod,
        video: &str,
    ) -> (Arc<Runtime>, Arc<Link>, Session, mpsc::Receiver<Incoming>) {
        let rt = super::super::pointer_bridge::tests::fixture(path, "host");
        {
            let mut i = rt.inner.lock().await;
            i.state.engine = "ready".into();
            i.state.config.display_method = method;
            i.state.config.retained_display_id.clear();
            i.state.config.local_input = Some(15);
            i.state.config.peer_input = Some(18);
            i.state.config.display_id = "1".into();
            i.state.config.output_id = uuid::Uuid::new_v4().to_string();
            i.state.session_layout = Some(Layout {
                host_side: "off".into(),
                video: video.into(),
            });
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
            i.state.active_device_id = Some("receiver".into());
        }
        let (remote, requests) =
            super::super::pointer_bridge::tests::attach_with_requests(&rt).await;
        let link = rt.link.lock().await.clone().unwrap();
        (rt, link, remote, requests)
    }

    async fn wait_finished(rt: &Runtime, link: &Link) {
        tokio::time::timeout(Duration::from_secs(3), async {
            while rt.primary_return.pending(link) {
                tokio::time::sleep(Duration::from_millis(2)).await;
            }
        })
        .await
        .unwrap();
    }

    #[tokio::test]
    async fn marked_return_keeps_primary_input_even_when_video_recovery_fails_in_every_mode() {
        for (method, videos) in [
            (DisplayMethod::Ddc, vec!["manual", "keep", "follow"]),
            (DisplayMethod::Signal, vec!["manual"]),
        ] {
            for video in videos {
                let dir = tempfile::tempdir().unwrap();
                let (rt, link, remote, mut requests) = setup(dir.path(), method, video).await;
                let replies = remote.clone();
                let server = tokio::spawn(async move {
                    while let Some(message) = requests.recv().await {
                        if let Incoming::Request { id, method, .. } = message {
                            assert!(matches!(method.as_str(), "set-input" | "output-action"));
                            replies
                                .reply(id, Err(anyhow::anyhow!("simulated video failure")))
                                .await
                                .unwrap();
                        }
                    }
                });
                let commands = rt.commands.lock().await;
                let local = rt.snapshot().await.device_id;
                // No input helper exists: any accidental rollback would fail.
                rt.request_primary_return(&link, &local).await;
                let generation = link.input_generation.load(Ordering::Acquire);
                rt.request_primary_return(&link, &local).await;
                assert_eq!(link.input_generation.load(Ordering::Acquire), generation);
                assert!(rt.ensure_switch_available().is_err());
                rt.observe_engine_transition_at(
                    &link,
                    Transition {
                        from: "receiver".into(),
                        to: local.clone(),
                        position: None,
                    },
                    Instant::now(),
                    generation,
                )
                .await;
                assert_eq!(rt.snapshot().await.active_device_id, Some(local.clone()));
                drop(commands);
                wait_finished(&rt, &link).await;
                let after = rt.snapshot().await;
                assert_eq!(after.active_device_id, Some(local));
                assert_eq!(after.display_status, "uncertain");
                assert!(after
                    .logs
                    .iter()
                    .any(|log| log.message.contains("不会将键鼠退回被控端")));
                assert!(after
                    .logs
                    .iter()
                    .all(|log| !log.message.contains("目标没有可见屏幕")));
                assert!(rt.ensure_switch_available().is_ok());
                remote.close();
                server.await.unwrap();
            }
        }
    }

    #[tokio::test]
    async fn emergency_return_cancels_old_signal_switch_without_rolling_input_back() {
        let dir = tempfile::tempdir().unwrap();
        let (rt, link, remote, mut requests) =
            setup(dir.path(), DisplayMethod::Signal, "manual").await;
        helper(&rt, "mac-output", "echo '{}'");
        let calls = helper(&rt, "mac-hotkey", "echo sent");
        let replies = remote.clone();
        let server = tokio::spawn(async move {
            let mut operations = vec![];
            while let Some(message) = requests.recv().await {
                if let Incoming::Request {
                    id,
                    method,
                    payload,
                } = message
                {
                    assert_eq!(method, "output-action");
                    operations.push(payload.as_str().unwrap().to_owned());
                    replies.reply(id, Ok(json!(true))).await.unwrap();
                }
            }
            operations
        });
        let local = rt.snapshot().await.device_id;
        let switching = {
            let rt = rt.clone();
            let link = link.clone();
            let local = local.clone();
            tokio::spawn(async move { rt.command_output_switch(&link, Some(local)).await })
        };
        tokio::time::timeout(Duration::from_secs(3), async {
            while !std::fs::read_to_string(&calls).is_ok_and(|s| s.ends_with('\n')) {
                tokio::time::sleep(Duration::from_millis(2)).await;
            }
        })
        .await
        .unwrap();
        let old_generation = link.input_generation.load(Ordering::Acquire);
        rt.request_primary_return(&link, &local).await;
        let generation = link.input_generation.load(Ordering::Acquire);
        assert_ne!(generation, old_generation);
        let state = rt.snapshot().await;
        assert!(
            rt.observe_primary_return(
                &link,
                &Transition {
                    from: "receiver".into(),
                    to: local.clone(),
                    position: None
                },
                generation,
                Instant::now(),
                &state
            )
            .await
        );
        assert!(switching.await.unwrap().is_err());
        wait_finished(&rt, &link).await;
        assert_eq!(rt.snapshot().await.active_device_id, Some(local));
        assert_eq!(
            std::fs::read_to_string(calls)
                .unwrap()
                .lines()
                .filter(|line| *line != "diagnose")
                .collect::<Vec<_>>(),
            vec!["host"]
        );
        remote.close();
        assert_eq!(server.await.unwrap(), vec!["restore"]);
    }

    #[tokio::test]
    async fn recovery_intent_is_session_generation_and_time_bound() {
        let dir = tempfile::tempdir().unwrap();
        let (rt, link, remote, _requests) =
            setup(dir.path(), DisplayMethod::Signal, "manual").await;
        let now = Instant::now();
        *rt.primary_return.0.lock().unwrap() = Some(Request {
            session: link.id,
            generation: 0,
            received: now,
            confirmed: false,
            finished: None,
        });
        assert!(!rt
            .primary_return
            .confirm(&link, 0, now - Duration::from_millis(1)));
        assert!(!rt.primary_return.confirm(&link, 1, now));
        assert!(!rt
            .primary_return
            .confirm(&link, 0, now + Duration::from_secs(3)));
        assert!(rt.primary_return.confirm(&link, 0, now));
        assert!(!rt.primary_return.confirm(&link, 0, now));
        link.input_generation.fetch_add(1, Ordering::AcqRel);
        assert!(!rt.primary_return.pending(&link));
        assert!(rt.ensure_input_generation(&link, 0).is_err());
        rt.primary_return.clear(&link, 1);
        assert!(rt.primary_return.active(link.id));
        rt.primary_return.clear(&link, 0);
        assert!(!rt.primary_return.active(link.id));
        assert!(rt.primary_return.blocks_transition(&link, 0, now));
        assert!(!rt.primary_return.blocks_transition(
            &link,
            0,
            Instant::now() + Duration::from_millis(1)
        ));
        assert!(!rt.primary_return.blocks_transition(&link, 1, now));
        remote.close();
    }

    #[tokio::test]
    async fn unmarked_hidden_primary_return_keeps_the_existing_manual_edge_gate() {
        let dir = tempfile::tempdir().unwrap();
        let (rt, link, remote, _requests) =
            setup(dir.path(), DisplayMethod::Signal, "manual").await;
        let calls = helper(&rt, "mac-hotkey", "echo sent");
        let local = rt.snapshot().await.device_id;
        let observer = {
            let rt = rt.clone();
            let calls = calls.clone();
            let local = local.clone();
            tokio::spawn(async move {
                tokio::time::timeout(Duration::from_secs(2), async {
                    while !std::fs::read_to_string(calls.clone()).is_ok_and(|s| s.ends_with('\n')) {
                        tokio::time::sleep(Duration::from_millis(2)).await;
                    }
                })
                .await
                .unwrap();
                let _ = rt.observed.send((
                    1,
                    Transition {
                        from: local,
                        to: "receiver".into(),
                        position: None,
                    },
                ));
            })
        };
        rt.observe_engine_transition_at(
            &link,
            Transition {
                from: "receiver".into(),
                to: local,
                position: None,
            },
            Instant::now(),
            0,
        )
        .await;
        observer.await.unwrap();
        assert_eq!(
            rt.snapshot().await.active_device_id,
            Some("receiver".into())
        );
        assert_eq!(std::fs::read_to_string(calls).unwrap(), "peer\n");
        assert!(rt
            .snapshot()
            .await
            .logs
            .iter()
            .any(|l| l.message.contains("目标没有可见屏幕")));
        remote.close();
    }

    #[tokio::test]
    async fn recovery_writes_one_explicit_primary_target_when_ddc_source_is_unknown() {
        let dir = tempfile::tempdir().unwrap();
        let (rt, link, remote, mut requests) =
            setup(dir.path(), DisplayMethod::Ddc, "manual").await;
        let calls = helper(&rt, "monitor", "echo ok");
        // Apple Silicon routes DDC through m1ddc; Intel uses monitor.
        helper(&rt, "m1ddc", "echo ok");
        {
            let mut i = rt.inner.lock().await;
            i.state.display_device_id = None;
            i.state.display_status = "uncertain".into();
        }
        let local = rt.snapshot().await.device_id;
        let reply = remote.clone();
        let expected = local.clone();
        let server = tokio::spawn(async move {
            let mut writes = 0;
            while let Some(message) = requests.recv().await {
                if let Incoming::Request {
                    id,
                    method,
                    payload,
                } = message
                {
                    assert_eq!(method, "set-input");
                    assert_eq!(payload, json!(expected));
                    writes += 1;
                    reply.reply(id, Ok(json!(true))).await.unwrap();
                }
            }
            writes
        });
        let commands = rt.commands.lock().await;
        rt.request_primary_return(&link, &local).await;
        let generation = link.input_generation.load(Ordering::Acquire);
        rt.observe_engine_transition_at(
            &link,
            Transition {
                from: "receiver".into(),
                to: local.clone(),
                position: None,
            },
            Instant::now(),
            generation,
        )
        .await;
        // An old peer-bound record cannot override the new native confirmation.
        rt.observe_engine_transition_at(
            &link,
            Transition {
                from: local.clone(),
                to: "receiver".into(),
                position: None,
            },
            Instant::now(),
            generation - 1,
        )
        .await;
        drop(commands);
        wait_finished(&rt, &link).await;
        let s = rt.snapshot().await;
        assert_eq!(s.active_device_id, Some(local.clone()));
        assert_eq!(s.display_device_id, Some(local));
        assert_eq!(s.display_status, "commanded");
        assert!(s.logs.iter().all(|l| l.level != "error"));
        let native_calls = std::fs::read_to_string(calls).unwrap_or_default();
        assert!(!native_calls.contains("get"));
        remote.close();
        assert_eq!(server.await.unwrap(), 1);
    }

    #[tokio::test]
    async fn closed_session_cancels_primary_return_before_any_display_operation() {
        let dir = tempfile::tempdir().unwrap();
        let (rt, link, remote, mut requests) =
            setup(dir.path(), DisplayMethod::Signal, "manual").await;
        let local = rt.snapshot().await.device_id;
        rt.request_primary_return(&link, &local).await;
        link.session.close();
        wait_finished(&rt, &link).await;
        assert_eq!(
            rt.snapshot().await.active_device_id,
            Some("receiver".into())
        );
        while let Ok(message) = requests.try_recv() {
            assert!(matches!(message, Incoming::Event { .. }));
        }
        remote.close();
    }
}
