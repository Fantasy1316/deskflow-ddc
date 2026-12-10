//! Ephemeral, authenticated clipboard file-transfer helpers built on top of
//! the main transfer wire/stream/congestion engine without polluting the user's
//! persistent manual transfer queue.
use super::{
    delivery, manifest, metrics, scheduling, stream, wire, Decision, Invitation, Manager, Offer,
    Record, View,
};
use anyhow::{ensure, Context, Result};
use serde::{Deserialize, Serialize};
use std::{
    net::{IpAddr, SocketAddr},
    path::{Path, PathBuf},
    sync::{atomic::Ordering, Arc},
    time::Duration,
};
use tokio::net::{TcpListener, TcpStream};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

pub const CLIPBOARD_AUTO_MAX_BYTES: u64 = 100 * 1024 * 1024;
pub const CLIPBOARD_PREFETCH_MAX_BYTES: u64 = 25 * 1024 * 1024;
pub const CLIPBOARD_AUTO_MAX_ENTRIES: usize = 200;
pub const CLIPBOARD_CACHE_MAX_BYTES: u64 = 300 * 1024 * 1024;
pub const CLIPBOARD_CACHE_MAX_ITEMS: usize = 5;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClipboardOffer {
    pub id: Uuid,
    pub label: String,
    pub entries: usize,
    pub bytes: u64,
    pub hash: String,
    pub auto_sync: bool,
    pub prefetch: bool,
}

impl ClipboardOffer {
    pub fn validate(&self) -> Result<()> {
        ensure!(
            self.entries > 0
                && self.entries <= manifest::MAX_ENTRIES
                && self.bytes <= 9_007_199_254_740_991
                && !self.label.is_empty()
                && self.label.len() <= 1024
                && crate::model::valid_fingerprint(&self.hash),
            "剪贴板文件元数据无效"
        );
        Ok(())
    }
    pub fn to_offer(&self) -> Offer {
        Offer {
            id: self.id,
            label: self.label.clone(),
            entries: self.entries,
            bytes: self.bytes,
            hash: self.hash.clone(),
        }
    }
}

pub struct ClipboardPrepared {
    pub offer: ClipboardOffer,
    pub manifest: Option<manifest::Manifest>,
}

pub type ServeReport = Arc<dyn Fn(&'static str, Option<String>, u128) + Send + Sync>;

impl Manager {
    pub async fn scan_clipboard(
        self: &Arc<Self>,
        paths: Vec<PathBuf>,
        cancel: CancellationToken,
    ) -> Result<ClipboardPrepared> {
        ensure!(!self.closing.load(Ordering::Acquire), "应用正在退出");
        ensure!(
            !self.suspended.load(Ordering::Acquire),
            "仅切换显示器模式不支持剪贴板文件同步"
        );
        ensure!(!paths.is_empty(), "没有可扫描的剪贴板文件");
        let manifest = scheduling::executor()?
            .spawn_blocking(move || manifest::scan(paths, &cancel))
            .await??;
        let id = Uuid::new_v4();
        let first = manifest
            .sources
            .first()
            .context("剪贴板中没有有效文件")?
            .entry
            .path
            .clone();
        let top_count = manifest
            .sources
            .iter()
            .filter(|s| !s.entry.path.contains('/'))
            .count();
        let label = if top_count > 1 {
            format!("{first} 等 {top_count} 个项目")
        } else {
            first
        };
        let entries = manifest.sources.len();
        let bytes = manifest.bytes;
        let auto_sync = entries <= CLIPBOARD_AUTO_MAX_ENTRIES && bytes <= CLIPBOARD_AUTO_MAX_BYTES;
        let prefetch = auto_sync && bytes <= CLIPBOARD_PREFETCH_MAX_BYTES;
        let offer = ClipboardOffer {
            id,
            label,
            entries,
            bytes,
            hash: manifest.hash.clone(),
            auto_sync,
            prefetch,
        };
        Ok(ClipboardPrepared {
            offer,
            manifest: auto_sync.then_some(manifest),
        })
    }

    pub async fn serve_clipboard(
        self: &Arc<Self>,
        offer: Offer,
        manifest: manifest::Manifest,
        peer_ip: IpAddr,
        cancel: CancellationToken,
    ) -> Result<Invitation> {
        self.serve_clipboard_with_report(offer, manifest, peer_ip, cancel, None)
            .await
    }

    pub async fn serve_clipboard_with_report(
        self: &Arc<Self>,
        offer: Offer,
        manifest: manifest::Manifest,
        peer_ip: IpAddr,
        cancel: CancellationToken,
        report: Option<ServeReport>,
    ) -> Result<Invitation> {
        ensure!(!self.closing.load(Ordering::Acquire), "应用正在退出");
        ensure!(
            !self.suspended.load(Ordering::Acquire),
            "仅切换显示器模式不支持剪贴板文件同步"
        );
        ensure!(
            offer.entries <= CLIPBOARD_AUTO_MAX_ENTRIES && offer.bytes <= CLIPBOARD_AUTO_MAX_BYTES,
            "文件超过剪贴板自动同步上限"
        );
        let listener = TcpListener::bind(("0.0.0.0", 0))
            .await
            .context("无法创建剪贴板文件端口")?;
        let port = listener.local_addr()?.port();
        let secret_text = crate::protocol::nonce();
        let secret: [u8; 32] = hex::decode(&secret_text)?.try_into().unwrap();
        let network = self.network.clone();
        let offer_send = offer.clone();
        let handle = scheduling::executor()?.spawn(async move {
            let started = std::time::Instant::now();
            let emit = |outcome: &'static str, error: Option<String>| {
                if let Some(cb) = &report {
                    cb(outcome, error, started.elapsed().as_millis());
                }
            };
            let accept_deadline = tokio::time::Instant::now() + Duration::from_secs(30);
            let mut mismatched_ips = 0u32;
            loop {
                let remaining =
                    accept_deadline.saturating_duration_since(tokio::time::Instant::now());
                if remaining.is_zero() {
                    emit(
                        if mismatched_ips > 0 {
                            "peerIpMismatchTimeout"
                        } else {
                            "acceptTimeout"
                        },
                        None,
                    );
                    break;
                }
                let accepted = tokio::select! {
                    biased;
                    _ = cancel.cancelled() => {
                        emit("cancelled", None);
                        break;
                    }
                    res = tokio::time::timeout(remaining, listener.accept()) => res,
                };
                let (socket, remote) = match accepted {
                    Ok(Ok(pair)) => pair,
                    Ok(Err(err)) => {
                        emit("acceptError", Some(format!("{err:#}")));
                        break;
                    }
                    Err(_) => {
                        emit(
                            if mismatched_ips > 0 {
                                "peerIpMismatchTimeout"
                            } else {
                                "acceptTimeout"
                            },
                            None,
                        );
                        break;
                    }
                };
                if remote.ip() != peer_ip {
                    mismatched_ips += 1;
                    continue;
                }
                let mut w = match tokio::time::timeout(
                    Duration::from_secs(10),
                    wire::Wire::handshake(socket, &secret, true),
                )
                .await
                {
                    Ok(Ok(wire)) => wire,
                    Ok(Err(err)) => {
                        emit("handshakeError", Some(format!("{err:#}")));
                        break;
                    }
                    Err(_) => {
                        emit("handshakeTimeout", None);
                        break;
                    }
                };
                w.configure(network, Arc::new(metrics::Metrics::default()));
                match stream::send(&mut w, &offer_send, &manifest, &cancel, Arc::new(|_, _| {}))
                    .await
                {
                    Ok(()) => emit("sent", None),
                    Err(err) => emit("sendError", Some(format!("{err:#}"))),
                }
                break;
            }
        });
        let mut tasks = self.tasks.lock().unwrap();
        tasks.retain(|t| !t.is_finished());
        tasks.push(handle);
        Ok(Invitation {
            offer,
            port,
            secret: secret_text,
        })
    }

    pub async fn fetch_clipboard(
        self: &Arc<Self>,
        invite: Invitation,
        peer_ip: IpAddr,
        destination: PathBuf,
        cancel: CancellationToken,
        progress: stream::Progress,
    ) -> Result<Vec<PathBuf>> {
        ensure!(!self.closing.load(Ordering::Acquire), "应用正在退出");
        ensure!(
            !self.suspended.load(Ordering::Acquire),
            "仅切换显示器模式不支持剪贴板文件同步"
        );
        let o = &invite.offer;
        ensure!(
            o.entries > 0
                && o.entries <= CLIPBOARD_AUTO_MAX_ENTRIES
                && o.bytes <= CLIPBOARD_AUTO_MAX_BYTES
                && o.label.len() <= 1024
                && crate::model::valid_fingerprint(&o.hash)
                && invite.secret.len() == 64
                && invite.port >= 1024,
            "剪贴板文件邀请无效"
        );
        let secret: [u8; 32] = hex::decode(&invite.secret)?
            .try_into()
            .map_err(|_| anyhow::anyhow!("剪贴板文件认证参数无效"))?;
        tokio::fs::create_dir_all(&destination).await?;
        let canonical = std::fs::canonicalize(&destination)?;
        let journal = destination.with_extension("delivery");
        let record = Record {
            view: View {
                id: o.id,
                label: o.label.clone(),
                direction: "receive".into(),
                status: "transferring".into(),
                peer_name: String::new(),
                entries: o.entries,
                total_bytes: o.bytes,
                completed_bytes: 0,
                current_file: String::new(),
                destination: None,
                error: None,
                created_at: chrono::Utc::now().to_rfc3339(),
                conflict: None,
                performance: metrics::View::default(),
            },
            peer: Uuid::nil(),
            offer: o.clone(),
            manifest: None,
            target: Some(canonical.clone()),
        };
        let network = self.network.clone();
        let addr = SocketAddr::new(peer_ip, invite.port);
        let receive_result: Result<()> = scheduling::executor()?
            .spawn(async move {
                let socket = tokio::select! {
                    biased;
                    _ = cancel.cancelled() => anyhow::bail!("剪贴板传输已取消"),
                    res = tokio::time::timeout(Duration::from_secs(10), TcpStream::connect(addr)) => {
                        res.context("剪贴板文件连接超时")??
                    }
                };
                let mut w = tokio::select! {
                    biased;
                    _ = cancel.cancelled() => anyhow::bail!("剪贴板传输已取消"),
                    res = tokio::time::timeout(
                        Duration::from_secs(10),
                        wire::Wire::handshake(socket, &secret, false),
                    ) => res.context("剪贴板文件认证超时")??
                };
                w.configure(network, Arc::new(metrics::Metrics::default()));
                let resolve: delivery::Resolver =
                    Arc::new(|_| Box::pin(async { Ok(Decision::Replace) }));
                let _ = stream::receive(
                    &mut w,
                    &record,
                    &cancel,
                    progress,
                    Arc::new(|_| {}),
                    &delivery::Options {
                        journal: journal.clone(),
                        resolve,
                        fsync: false,
                    },
                )
                .await?;
                let _ = tokio::fs::remove_file(&journal).await;
                Ok(())
            })
            .await?;

        if let Err(err) = receive_result {
            let _ = tokio::fs::remove_dir_all(&destination).await;
            let _ = tokio::fs::remove_file(destination.with_extension("delivery")).await;
            return Err(err);
        }

        let mut paths = Vec::new();
        for entry in std::fs::read_dir(&canonical)? {
            let entry = entry?;
            let name = entry.file_name();
            let name_str = name.to_string_lossy();
            if name_str.starts_with(".deskflow-") {
                continue;
            }
            paths.push(entry.path());
        }
        paths.sort();
        ensure!(!paths.is_empty(), "剪贴板文件接收后为空");
        Ok(paths)
    }
}

pub fn prune_clipboard_cache(cache_root: &Path, keep: Option<&Path>) {
    let Ok(entries) = std::fs::read_dir(cache_root) else {
        return;
    };
    let keep_canon = keep.and_then(|p| std::fs::canonicalize(p).ok());
    let mut dirs: Vec<(PathBuf, std::time::SystemTime, u64)> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = std::fs::symlink_metadata(&path) else {
            continue;
        };
        if !meta.is_dir() {
            let _ = std::fs::remove_file(&path);
            continue;
        }
        if let Some(kc) = &keep_canon {
            if std::fs::canonicalize(&path).ok().as_ref() == Some(kc) {
                continue;
            }
        }
        let modified = meta.modified().unwrap_or(std::time::UNIX_EPOCH);
        let size = dir_size(&path);
        dirs.push((path, modified, size));
    }
    // Newest first.
    dirs.sort_by(|a, b| b.1.cmp(&a.1));
    let mut kept_items = usize::from(keep_canon.is_some());
    let mut kept_bytes = keep_canon.as_deref().map(dir_size).unwrap_or(0);
    for (path, _, size) in dirs {
        if kept_items < CLIPBOARD_CACHE_MAX_ITEMS
            && kept_bytes.saturating_add(size) <= CLIPBOARD_CACHE_MAX_BYTES
        {
            kept_items += 1;
            kept_bytes = kept_bytes.saturating_add(size);
        } else {
            let _ = std::fs::remove_dir_all(&path);
        }
    }
}

fn dir_size(path: &Path) -> u64 {
    let mut total = 0u64;
    let Ok(entries) = std::fs::read_dir(path) else {
        return 0;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if let Ok(meta) = std::fs::symlink_metadata(&p) {
            if meta.is_file() {
                total = total.saturating_add(meta.len());
            } else if meta.is_dir() {
                total = total.saturating_add(dir_size(&p));
            }
        }
    }
    total
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn clipboard_scan_serve_fetch_roundtrip_and_cache_pruning() {
        let src_dir = tempfile::tempdir().unwrap();
        let file_a = src_dir.path().join("notes.txt");
        let sub = src_dir.path().join("folder");
        std::fs::create_dir_all(&sub).unwrap();
        let file_b = sub.join("data.bin");
        std::fs::write(&file_a, b"hello clipboard").unwrap();
        std::fs::write(&file_b, vec![42u8; 4096]).unwrap();

        let sender_dir = tempfile::tempdir().unwrap();
        let receiver_dir = tempfile::tempdir().unwrap();
        let sender = Manager::new(sender_dir.path().join("transfers")).unwrap();
        let receiver = Manager::new(receiver_dir.path().join("transfers")).unwrap();

        let prepared = sender
            .scan_clipboard(vec![file_a.clone(), sub.clone()], CancellationToken::new())
            .await
            .unwrap();
        assert!(prepared.offer.auto_sync);
        assert!(prepared.offer.prefetch);
        assert_eq!(prepared.offer.entries, 3);
        assert_eq!(prepared.offer.bytes, 15 + 4096);
        // Must not pollute persistent transfer queue.
        assert!(sender.snapshot().is_empty());

        let invite = sender
            .serve_clipboard(
                prepared.offer.to_offer(),
                prepared.manifest.unwrap(),
                std::net::IpAddr::V4(std::net::Ipv4Addr::LOCALHOST),
                CancellationToken::new(),
            )
            .await
            .unwrap();

        let cache_root = receiver_dir.path().join("clipboard-cache");
        let dest = cache_root.join(prepared.offer.id.to_string());
        let received = receiver
            .fetch_clipboard(
                invite,
                std::net::IpAddr::V4(std::net::Ipv4Addr::LOCALHOST),
                dest.clone(),
                CancellationToken::new(),
                Arc::new(|_, _| {}),
            )
            .await
            .unwrap();
        assert_eq!(received.len(), 2);
        assert!(receiver.snapshot().is_empty());
        assert_eq!(
            std::fs::read(dest.join("notes.txt")).unwrap(),
            b"hello clipboard"
        );
        assert_eq!(
            std::fs::read(dest.join("folder/data.bin")).unwrap(),
            vec![42u8; 4096]
        );

        // Create extra cache directories and verify pruning keeps the active dir and respects limit.
        for i in 0..8 {
            let old = cache_root.join(format!("old-{i}"));
            std::fs::create_dir_all(&old).unwrap();
            std::fs::write(old.join("x.bin"), vec![1u8; 16]).unwrap();
        }
        prune_clipboard_cache(&cache_root, Some(&dest));
        assert!(dest.exists());
        let remaining = std::fs::read_dir(&cache_root).unwrap().count();
        assert!(remaining <= CLIPBOARD_CACHE_MAX_ITEMS);

        sender.shutdown().await;
        receiver.shutdown().await;
    }
}
