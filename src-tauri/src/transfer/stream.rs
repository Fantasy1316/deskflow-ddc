//! Streaming content with verified resume prefixes, per-file SHA-256 and a
//! durable per-root commit. Data is never published as a complete file early.
use super::{
    manifest::{self, Entry, Manifest},
    metrics,
    wire::{Wire, CHUNK, SEND_CHUNK},
    Offer, Record,
};
use anyhow::{ensure, Context, Result};
use ring::digest::{Context as Sha256Context, SHA256};
use serde::{Deserialize, Serialize};
use std::{
    io::{Read as _, Seek as _, SeekFrom, Write as _},
    path::{Path, PathBuf},
    sync::Arc,
    time::Instant,
};
use tokio::{
    fs::{self, File, OpenOptions},
    io::{AsyncReadExt, AsyncWriteExt},
};
use tokio_util::sync::CancellationToken;

const PIPELINE_DEPTH: usize = 4;
const BATCH_FSYNC_MIN_FILE_BYTES: u64 = 1024 * 1024;
const EMPTY_SHA256: &str = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

pub type Progress = Arc<dyn Fn(u64, String) + Send + Sync>;
pub type Committed = Arc<dyn Fn(PathBuf) + Send + Sync>;
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Resume {
    offset: u64,
    hash: String,
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Header {
    id: uuid::Uuid,
    hash: String,
    count: usize,
    bytes: u64,
}
async fn prefix(
    file: &mut File,
    len: u64,
    cancel: &CancellationToken,
    w: &mut Wire,
    source: bool,
) -> Result<Sha256Context> {
    let mut h = Sha256Context::new(&SHA256);
    if len == 0 {
        return Ok(h);
    }
    let mut last_ping = std::time::Instant::now();
    let mut left = len;
    let mut buffer = vec![0; CHUNK];
    while left > 0 {
        ensure!(!cancel.is_cancelled(), "传输已暂停");
        let n = left.min(CHUNK as u64) as usize;
        let io = Instant::now();
        let read = file.read_exact(&mut buffer[..n]).await;
        metrics::elapsed(&w.metrics.file_read, io);
        if source {
            read.context(manifest::SourceFailure)?;
        } else {
            read?;
        }
        let hashing = Instant::now();
        h.update(&buffer[..n]);
        metrics::elapsed(&w.metrics.hash, hashing);
        left -= n as u64;
        if last_ping.elapsed() >= std::time::Duration::from_secs(1) {
            w.send(&[]).await?;
            last_ping = std::time::Instant::now();
        }
    }
    Ok(h)
}
pub async fn send(
    w: &mut Wire,
    offer: &Offer,
    manifest: &Manifest,
    cancel: &CancellationToken,
    progress: Progress,
) -> Result<()> {
    w.json(&Header {
        id: offer.id,
        hash: manifest.hash.clone(),
        count: manifest.sources.len(),
        bytes: manifest.bytes,
    })
    .await?;
    let ready: String = w.read_json().await?;
    if ready == "complete" {
        progress(manifest.bytes, String::new());
        return Ok(());
    }
    ensure!(ready == "manifest", "接收端未就绪");
    for source in &manifest.sources {
        w.json(&source.entry).await?;
    }
    ensure!(w.read_json::<String>().await? == "ready", "接收清单未确认");
    let mut done = 0u64;
    for source in &manifest.sources {
        let e = &source.entry;
        if e.directory {
            continue;
        }
        manifest::unchanged(source).context(manifest::SourceFailure)?;
        let resume: Resume = w.read_json().await?;
        ensure!(resume.offset <= e.size, "续传位置无效");
        let mut file = File::open(&source.source)
            .await
            .context(manifest::SourceFailure)?;
        let (offset, mut hash) = if resume.offset == 0 {
            let same = resume.hash == EMPTY_SHA256;
            w.json(&same).await?;
            (0, Sha256Context::new(&SHA256))
        } else {
            let hash = prefix(&mut file, resume.offset, cancel, w, true).await?;
            let same = hex::encode(hash.clone().finish().as_ref()) == resume.hash;
            w.json(&same).await?;
            if same {
                (resume.offset, hash)
            } else {
                file = File::open(&source.source)
                    .await
                    .context(manifest::SourceFailure)?;
                (0, Sha256Context::new(&SHA256))
            }
        };
        progress(done + offset, e.path.clone());
        let left = e.size - offset;
        let final_hash = if left == 0 {
            hex::encode(hash.finish().as_ref())
        } else if left <= SEND_CHUNK as u64 {
            let n = left as usize;
            let mut buffer = vec![0; n];
            let io = Instant::now();
            file.read_exact(&mut buffer)
                .await
                .context(manifest::SourceFailure)?;
            metrics::elapsed(&w.metrics.file_read, io);
            let hashing = Instant::now();
            hash.update(&buffer);
            metrics::elapsed(&w.metrics.hash, hashing);
            w.send(&buffer).await?;
            progress(done + e.size, e.path.clone());
            hex::encode(hash.finish().as_ref())
        } else {
            drop(file);
            let src_path = source.source.clone();
            let read_metrics = w.metrics.clone();
            let cancel_reader = cancel.clone();
            let (chunk_tx, mut chunk_rx) = tokio::sync::mpsc::channel::<Vec<u8>>(PIPELINE_DEPTH);
            let (pool_tx, mut pool_rx) = tokio::sync::mpsc::channel::<Vec<u8>>(PIPELINE_DEPTH);
            for _ in 0..PIPELINE_DEPTH {
                let _ = pool_tx.try_send(Vec::with_capacity(SEND_CHUNK));
            }
            let reader = tokio::task::spawn_blocking(move || -> Result<String> {
                let mut f = std::fs::File::open(&src_path).context(manifest::SourceFailure)?;
                if offset > 0 {
                    f.seek(SeekFrom::Start(offset))
                        .context(manifest::SourceFailure)?;
                }
                let mut remaining = left;
                while remaining > 0 {
                    ensure!(!cancel_reader.is_cancelled(), "传输已暂停");
                    let Some(mut buf) = pool_rx.blocking_recv() else {
                        break;
                    };
                    let n = remaining.min(SEND_CHUNK as u64) as usize;
                    buf.resize(n, 0);
                    let io = Instant::now();
                    f.read_exact(&mut buf).context(manifest::SourceFailure)?;
                    metrics::elapsed(&read_metrics.file_read, io);
                    let hashing = Instant::now();
                    hash.update(&buf);
                    metrics::elapsed(&read_metrics.hash, hashing);
                    remaining -= n as u64;
                    if chunk_tx.blocking_send(buf).is_err() {
                        break;
                    }
                }
                Ok(hex::encode(hash.finish().as_ref()))
            });
            let mut sent_in_file = offset;
            let mut send_err: Option<anyhow::Error> = None;
            while let Some(buf) = chunk_rx.recv().await {
                if cancel.is_cancelled() {
                    send_err = Some(anyhow::anyhow!("传输已暂停"));
                    break;
                }
                let n = buf.len() as u64;
                if let Err(err) = w.send(&buf).await {
                    send_err = Some(err);
                    break;
                }
                sent_in_file += n;
                progress(done + sent_in_file, e.path.clone());
                let _ = pool_tx.try_send(buf);
            }
            drop(chunk_rx);
            drop(pool_tx);
            let reader_result = reader.await?;
            if let Some(err) = send_err {
                return Err(err);
            }
            reader_result?
        };
        manifest::unchanged(source).context(manifest::SourceFailure)?;
        w.json(&final_hash).await?;
        ensure!(
            w.read_json::<String>().await? == "verified",
            "文件完整性确认失败"
        );
        done += e.size;
    }
    w.json(&"finish").await?;
    ensure!(
        w.read_json::<String>().await? == "complete",
        "接收端尚未完成落盘"
    );
    progress(manifest.bytes, String::new());
    Ok(())
}
pub(super) fn real_directory(path: &Path) -> Result<()> {
    let m = std::fs::symlink_metadata(path)?;
    ensure!(
        m.is_dir() && !m.file_type().is_symlink(),
        "接收目录已改变或不是实际目录"
    );
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        ensure!(m.file_attributes() & 0x400 == 0, "接收目录不能是重解析点");
    }
    Ok(())
}
pub fn stage_path(record: &Record) -> Result<PathBuf> {
    Ok(record
        .target
        .as_ref()
        .context("尚未选择接收目录")?
        .join(format!(".deskflow-ddc-{}.partial", record.offer.id)))
}
pub fn final_path(record: &Record) -> Result<PathBuf> {
    Ok(record
        .target
        .as_ref()
        .context("尚未选择接收目录")?
        .join(format!("Deskflow-{}", record.offer.id)))
}
pub async fn receive(
    w: &mut Wire,
    record: &Record,
    cancel: &CancellationToken,
    progress: Progress,
    committed: Committed,
    delivery: &super::delivery::Options,
) -> Result<PathBuf> {
    let header: Header = w.read_json().await?;
    ensure!(
        header.id == record.offer.id
            && header.hash == record.offer.hash
            && header.count == record.offer.entries
            && header.bytes == record.offer.bytes,
        "文件请求与已确认清单不一致"
    );
    let destination = record.target.as_ref().context("尚未选择接收目录")?;
    real_directory(destination)?;
    let staging = stage_path(record)?;
    let final_dir = final_path(record)?;
    if super::delivery::recover(record, delivery)? {
        committed(destination.clone());
        if staging.try_exists()? {
            real_directory(&staging)?;
            let _ = fs::remove_dir_all(&staging).await;
        }
        w.json(&"complete").await?;
        progress(header.bytes, String::new());
        return Ok(destination.clone());
    }
    // Recognize already-completed results from the earlier test build. New
    // transfers keep their durable receipt in application storage instead.
    if record.view.destination.as_deref() == final_dir.to_str() && final_dir.try_exists()? {
        real_directory(&final_dir)?;
        let receipt: Offer =
            serde_json::from_slice(&fs::read(final_dir.join(".deskflow-receipt.json")).await?)?;
        ensure!(
            receipt == record.offer,
            "目标目录已存在且不是此传输的完整结果"
        );
        committed(final_dir.clone());
        w.json(&"complete").await?;
        progress(header.bytes, String::new());
        return Ok(final_dir);
    }
    if !staging.try_exists()? {
        #[cfg(unix)]
        let mut builder = std::fs::DirBuilder::new();
        #[cfg(not(unix))]
        let builder = std::fs::DirBuilder::new();
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            builder.mode(0o700);
        }
        builder.create(&staging)?;
    }
    real_directory(&staging)?;
    let tree = staging.join("files");
    let layout_ready = staging.join("layout.ready");
    w.json(&"manifest").await?;
    let mut entries: Vec<Entry> = Vec::with_capacity(header.count);
    let mut path_bytes = 0usize;
    for _ in 0..header.count {
        let entry: Entry = w.read_json().await?;
        ensure!(
            entry.path.len() <= 2048 && entry.modified.len() <= 40,
            "文件路径过长"
        );
        path_bytes += entry.path.len();
        ensure!(path_bytes <= 16 * 1024 * 1024, "文件清单过大");
        entries.push(entry);
    }
    ensure!(
        manifest::validate(&entries)? == header.bytes && manifest::hash(&entries)? == header.hash,
        "文件清单校验失败"
    );
    let metadata = staging.join("manifest.json");
    if metadata.try_exists()? {
        manifest::regular(&metadata)?;
        let saved: Vec<Entry> = serde_json::from_slice(&fs::read(&metadata).await?)?;
        ensure!(saved == entries, "续传清单与缓存不一致");
    } else {
        crate::store::atomic_write(&metadata, &serde_json::to_vec(&entries)?)?;
    }
    // Reserve directories and files with exclusive creation, detecting even
    // filesystem-specific Unicode/case collisions before receiving any bytes.
    if layout_ready.try_exists()? {
        manifest::regular(&layout_ready)?;
    }
    if tree.try_exists()? && !layout_ready.try_exists()? {
        real_directory(&tree)?;
        fs::remove_dir_all(&tree).await?;
    }
    if !tree.try_exists()? {
        fs::create_dir(&tree).await?;
        let result: Result<()> = async {
            for e in &entries {
                let path = tree.join(&e.path);
                if e.directory {
                    fs::create_dir(path).await?;
                } else {
                    OpenOptions::new()
                        .write(true)
                        .create_new(true)
                        .open(path)
                        .await?;
                }
            }
            Ok(())
        }
        .await;
        if let Err(e) = result {
            let _ = fs::remove_dir_all(&tree).await;
            return Err(e).context("文件名冲突或接收目录无法创建");
        }
        crate::store::atomic_write(&layout_ready, b"ready")?;
    }
    real_directory(&tree)?;
    let mut remaining = 0u64;
    for e in &entries {
        if !e.directory {
            let m = fs::symlink_metadata(tree.join(&e.path)).await?;
            remaining = remaining
                .checked_add(e.size.saturating_sub(m.len()))
                .context("接收大小溢出")?;
        }
    }
    ensure!(
        super::disk::available(destination)? >= remaining.saturating_add(1024 * 1024),
        "接收磁盘空间不足，请释放空间后继续"
    );
    w.json(&"ready").await?;
    let total_files = entries.iter().filter(|e| !e.directory).count();
    let mut files_done = 0usize;
    let mut done = 0u64;
    let mut small_rx_buf = Vec::with_capacity(CHUNK + 16);
    for e in &entries {
        let path = tree.join(&e.path);
        // Check every ancestor so a replaced cache symlink cannot escape staging.
        let mut cursor = tree.clone();
        let parts: Vec<_> = e.path.split('/').collect();
        for part in &parts[..parts.len() - 1] {
            cursor.push(part);
            real_directory(&cursor)?;
        }
        if e.directory {
            real_directory(&path)?;
            continue;
        }
        files_done += 1;
        manifest::regular(&path)?;
        let mut file = OpenOptions::new()
            .read(true)
            .write(true)
            .open(&path)
            .await?;
        let existing_offset = file.metadata().await?.len();
        ensure!(existing_offset <= e.size, "续传缓存大小异常");
        let (offset, mut hash) = if existing_offset == 0 {
            w.json(&Resume {
                offset: 0,
                hash: EMPTY_SHA256.to_owned(),
            })
            .await?;
            let _ = w.read_json::<bool>().await?;
            (0, Sha256Context::new(&SHA256))
        } else {
            let hash = prefix(&mut file, existing_offset, cancel, w, false).await?;
            w.json(&Resume {
                offset: existing_offset,
                hash: hex::encode(hash.clone().finish().as_ref()),
            })
            .await?;
            if w.read_json::<bool>().await? {
                (existing_offset, hash)
            } else {
                file.set_len(0).await?;
                use tokio::io::AsyncSeekExt;
                file.rewind().await?;
                (0, Sha256Context::new(&SHA256))
            }
        };
        let left = e.size - offset;
        let should_fsync = delivery.fsync
            && (e.size >= BATCH_FSYNC_MIN_FILE_BYTES
                || total_files <= 4
                || files_done == total_files);
        progress(done + offset, e.path.clone());
        let computed_hash = if left == 0 {
            if should_fsync {
                let sync = Instant::now();
                file.sync_all().await?;
                metrics::elapsed(&w.metrics.sync, sync);
            }
            hex::encode(hash.finish().as_ref())
        } else if left <= CHUNK as u64 {
            let mut remaining = left;
            while remaining > 0 {
                w.receive_into(&mut small_rx_buf).await?;
                ensure!(
                    !small_rx_buf.is_empty()
                        && small_rx_buf.len() as u64 <= remaining
                        && small_rx_buf.len() <= CHUNK,
                    "文件数据大小无效"
                );
                let io = Instant::now();
                file.write_all(&small_rx_buf).await?;
                metrics::elapsed(&w.metrics.file_write, io);
                let hashing = Instant::now();
                hash.update(&small_rx_buf);
                metrics::elapsed(&w.metrics.hash, hashing);
                remaining -= small_rx_buf.len() as u64;
                progress(done + e.size - remaining, e.path.clone());
            }
            if should_fsync {
                let sync = Instant::now();
                file.sync_all().await?;
                metrics::elapsed(&w.metrics.sync, sync);
            }
            hex::encode(hash.finish().as_ref())
        } else {
            drop(file);
            let dst_path = path.clone();
            let write_metrics = w.metrics.clone();
            let writer_progress = progress.clone();
            let writer_path = e.path.clone();
            let (chunk_tx, mut chunk_rx) = tokio::sync::mpsc::channel::<Vec<u8>>(PIPELINE_DEPTH);
            let (pool_tx, mut pool_rx) = tokio::sync::mpsc::channel::<Vec<u8>>(PIPELINE_DEPTH);
            for _ in 0..PIPELINE_DEPTH {
                let _ = pool_tx.try_send(Vec::with_capacity(CHUNK + 16));
            }
            let writer = tokio::task::spawn_blocking(move || -> Result<String> {
                let mut f = std::fs::OpenOptions::new()
                    .read(true)
                    .write(true)
                    .open(&dst_path)?;
                if offset > 0 {
                    f.seek(SeekFrom::Start(offset))?;
                }
                let mut written = offset;
                while let Some(buf) = chunk_rx.blocking_recv() {
                    let io = Instant::now();
                    f.write_all(&buf)?;
                    metrics::elapsed(&write_metrics.file_write, io);
                    let hashing = Instant::now();
                    hash.update(&buf);
                    metrics::elapsed(&write_metrics.hash, hashing);
                    written += buf.len() as u64;
                    writer_progress(done + written, writer_path.clone());
                    let _ = pool_tx.try_send(buf);
                }
                if should_fsync {
                    let sync = Instant::now();
                    f.sync_all()?;
                    metrics::elapsed(&write_metrics.sync, sync);
                }
                Ok(hex::encode(hash.finish().as_ref()))
            });
            let mut remaining = left;
            let mut recv_err: Option<anyhow::Error> = None;
            while remaining > 0 {
                let mut buf = match pool_rx.recv().await {
                    Some(b) => b,
                    None => break,
                };
                if let Err(err) = w.receive_into(&mut buf).await {
                    recv_err = Some(err);
                    break;
                }
                if buf.is_empty() || buf.len() as u64 > remaining || buf.len() > CHUNK {
                    recv_err = Some(anyhow::anyhow!("文件数据大小无效"));
                    break;
                }
                let n = buf.len() as u64;
                if chunk_tx.send(buf).await.is_err() {
                    break;
                }
                remaining -= n;
            }
            drop(chunk_tx);
            drop(pool_rx);
            let writer_result = writer.await?;
            if let Some(err) = recv_err {
                return Err(err);
            }
            writer_result?
        };
        let expected: String = w.read_json().await?;
        if expected != computed_hash {
            let f = OpenOptions::new().write(true).open(&path).await?;
            f.set_len(0).await?;
            f.sync_all().await?;
            anyhow::bail!("文件 SHA-256 校验失败：{}", e.path);
        }
        w.json(&"verified").await?;
        done += e.size;
    }
    ensure!(w.read_json::<String>().await? == "finish", "传输未完成");
    super::delivery::deliver(record, &entries, delivery, w, cancel).await?;
    committed(destination.clone());
    let _ = fs::remove_dir_all(&staging).await;
    w.json(&"complete").await?;
    progress(header.bytes, String::new());
    Ok(destination.clone())
}
