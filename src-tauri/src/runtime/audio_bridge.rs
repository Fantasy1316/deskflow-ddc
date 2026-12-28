use super::*;
use std::net::SocketAddr;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct AudioStartSendPayload {
    pub udp_port: u16,
    pub salt: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct AudioReceiveOffer {
    pub udp_port: u16,
    pub salt: String,
}

impl Runtime {
    async fn publish_audio_status(&self) {
        let status = self.audio.status();
        self.inner.lock().await.state.audio = status;
        self.publish();
    }

    pub(super) async fn stop_audio_local(&self) {
        self.audio.stop();
        self.audio.set_error(None);
        self.publish_audio_status().await;
    }

    async fn active_audio_link(&self) -> Result<(Arc<Link>, [u8; 32])> {
        let link = self
            .link
            .lock()
            .await
            .clone()
            .filter(|l| self.current(l))
            .context("请先连接另一台电脑")?;
        let peer = link
            .peer
            .borrow()
            .clone()
            .context("尚未识别对端设备")?;
        ensure!(
            peer.audio_protocol == crate::audio::PROTOCOL,
            "对端版本暂不支持跨设备音频转发"
        );
        let key = {
            let i = self.inner.lock().await;
            protocol::pairing_key(&i.store.pairing)?
        };
        Ok((link, key))
    }

    /// Receive peer's system audio and play it on this computer's default output.
    pub async fn audio_start_receive(&self) -> Result<()> {
        let (link, key) = self.active_audio_link().await?;
        let (udp_port, salt) = self
            .audio
            .start_receiving(key, link.address)
            .await
            .map_err(|e| {
                self.audio.set_error(Some(format!("{e:#}")));
                e
            })?;
        self.publish_audio_status().await;

        let res = link
            .session
            .request(
                "audio-start-send",
                json!({ "udpPort": udp_port, "salt": salt }),
                Duration::from_secs(6),
            )
            .await;
        if let Err(err) = res {
            self.audio.stop();
            self.audio.set_error(Some(format!("{err:#}")));
            self.publish_audio_status().await;
            return Err(err);
        }
        self.log("info", "已开启跨设备音频接收（48 kHz 立体声加密通道）")
            .await;
        self.publish_audio_status().await;
        Ok(())
    }

    /// Capture this computer's system audio and forward it to the peer's default output.
    pub async fn audio_start_send(&self) -> Result<()> {
        let (link, key) = self.active_audio_link().await?;
        ensure!(
            crate::audio::capture_supported(),
            "当前系统暂不支持系统音频采集（macOS 需 14.2 及以上）"
        );
        let reply = link
            .session
            .request("audio-start-receive", json!({}), Duration::from_secs(6))
            .await
            .map_err(|e| {
                self.audio.set_error(Some(format!("{e:#}")));
                e
            })?;
        let offer: AudioReceiveOffer = serde_json::from_value(reply)?;
        let target = SocketAddr::new(link.address, offer.udp_port);
        if let Err(err) = self.audio.start_sending(key, target, &offer.salt).await {
            let _ = link
                .session
                .request("audio-stop", json!({}), Duration::from_secs(2))
                .await;
            self.audio.set_error(Some(format!("{err:#}")));
            self.publish_audio_status().await;
            return Err(err);
        }
        self.log("info", "已开启跨设备音频发送（48 kHz 立体声加密通道）")
            .await;
        self.publish_audio_status().await;
        Ok(())
    }

    /// Stop audio forwarding on both sides.
    pub async fn audio_stop(&self) -> Result<()> {
        self.stop_audio_local().await;
        if let Some(link) = self.link.lock().await.clone().filter(|l| self.current(l)) {
            let _ = link
                .session
                .request("audio-stop", json!({}), Duration::from_secs(2))
                .await;
        }
        Ok(())
    }

    pub async fn audio_set_volume(&self, volume: u8) -> Result<()> {
        self.audio.set_volume(volume);
        self.publish_audio_status().await;
        Ok(())
    }

    pub async fn audio_set_muted(&self, muted: bool) -> Result<()> {
        self.audio.set_muted(muted);
        self.publish_audio_status().await;
        Ok(())
    }

    // ---- Incoming RPC handlers ----

    pub(super) async fn handle_audio_start_send(
        &self,
        link: &Link,
        payload: Value,
    ) -> Result<()> {
        let req: AudioStartSendPayload = serde_json::from_value(payload)?;
        ensure!(req.udp_port > 0, "无效的音频端口");
        let key = {
            let i = self.inner.lock().await;
            protocol::pairing_key(&i.store.pairing)?
        };
        let target = SocketAddr::new(link.address, req.udp_port);
        if let Err(err) = self.audio.start_sending(key, target, &req.salt).await {
            self.audio.set_error(Some(format!("{err:#}")));
            self.publish_audio_status().await;
            return Err(err);
        }
        self.log("info", "已向对端发送系统音频（48 kHz 立体声）").await;
        self.publish_audio_status().await;
        Ok(())
    }

    pub(super) async fn handle_audio_start_receive(
        &self,
        link: &Link,
    ) -> Result<AudioReceiveOffer> {
        let key = {
            let i = self.inner.lock().await;
            protocol::pairing_key(&i.store.pairing)?
        };
        let (udp_port, salt) = self
            .audio
            .start_receiving(key, link.address)
            .await
            .map_err(|e| {
                self.audio.set_error(Some(format!("{e:#}")));
                e
            })?;
        self.log("info", "已开始接收对端系统音频").await;
        self.publish_audio_status().await;
        Ok(AudioReceiveOffer { udp_port, salt })
    }

    pub(super) async fn handle_audio_stop(&self) -> Result<()> {
        self.stop_audio_local().await;
        Ok(())
    }
}
