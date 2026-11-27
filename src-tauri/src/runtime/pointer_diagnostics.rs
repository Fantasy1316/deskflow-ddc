use super::*;

impl Runtime {
    pub(super) fn start_pointer_diagnostics(self: &Arc<Self>) {
        let this = self.clone();
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_millis(8));
            interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
            let mut previous = None;
            let mut context = None;
            let mut last_flush = std::time::Instant::now();
            crate::pointer_trace::running(false);
            this.trace(
                "input.pointerTrace.enabled",
                json!({
                    "build":"cursor-trace-20261120","sampleIntervalMs":8,"beforeMs":500,
                    "afterMs":2000,"engineMotion":true,"keys":false,"clipboard":false,
                    "note":"OS cursor samples are observations, not proof of physical monitor input"
                }),
            )
            .await;
            loop {
                tokio::select! {
                    _ = this.shutdown.cancelled() => break,
                    _ = interval.tick() => {}
                }
                let session = this.active_session.load(Ordering::Acquire);
                let i = this.inner.lock().await;
                let s = &i.state;
                let enabled = s.running && s.config.mode == OperationMode::Sharing && session != 0;
                crate::pointer_trace::running(enabled);
                let current = (
                    session,
                    s.engine.clone(),
                    s.active_device_id.clone(),
                    s.display_device_id.clone(),
                );
                if enabled && context.as_ref() != Some(&current) {
                    crate::pointer_trace::mark(
                        "context",
                        json!({
                            "session":session,"engine":s.engine,"role":s.config.role,
                            "local":s.device_id,"owner":s.active_device_id,"display":s.display_device_id,
                            "method":s.config.display_method,"video":s.config.cross_screen_video,
                            "layout":local_side(s),"retained":s.config.retained_display_id,
                            "panels":s.cursor_displays,"commandPending":this.command_pending.load(Ordering::Acquire)
                        }),
                    );
                }
                context = enabled.then_some(current);
                drop(i);
                if enabled {
                    match pointer::cursor() {
                        Ok(point) => {
                            let delta = previous.map(|p: Point| Point {
                                x: point.x - p.x,
                                y: point.y - p.y,
                            });
                            crate::pointer_trace::record(
                                "os.cursor",
                                json!({"session":session,"position":point,"delta":delta}),
                            );
                            previous = Some(point);
                        }
                        Err(error) if previous.is_some() => {
                            crate::pointer_trace::record(
                                "os.cursorUnavailable",
                                json!({"session":session,"error":error.to_string()}),
                            );
                            previous = None;
                        }
                        Err(_) => {}
                    }
                } else {
                    previous = None;
                }
                if last_flush.elapsed() >= Duration::from_millis(100) {
                    if let Some(batch) = crate::pointer_trace::take() {
                        // One disk write per batch. Do not publish UI updates or
                        // await anything in the engine stdout drain/input path.
                        let mut i = this.inner.lock().await;
                        if let Err(error) = i.diagnostics.record("input.pointerTrace.batch", batch)
                        {
                            i.state.diagnostics["error"] = error.to_string().into();
                        }
                    }
                    last_flush = std::time::Instant::now();
                }
            }
            crate::pointer_trace::running(false);
            if let Some(batch) = crate::pointer_trace::take() {
                let _ = this
                    .inner
                    .lock()
                    .await
                    .diagnostics
                    .record("input.pointerTrace.batch", batch);
            }
        });
    }
}
