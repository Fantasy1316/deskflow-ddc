//! Install a verified bundled runtime once into the application's private data tree.
//! An archive avoids duplicate Qt frameworks when packagers dereference symlinks.
use anyhow::{ensure, Context, Result};
use flate2::read::GzDecoder;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::Read,
    path::{Component, Path, PathBuf},
};
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    version: String,
    platform: String,
    arch: String,
    binary: String,
    sha256: String,
    archive_sha256: String,
    upstream_archive_sha256: String,
    #[serde(default)]
    patch_sha256: Option<String>,
    #[serde(default)]
    provider_binary: Option<String>,
    #[serde(default)]
    provider_sha256: Option<String>,
}
pub fn pointer_routing(resources: &Path) -> bool {
    fs::read(resources.join("deskflow/manifest.json"))
        .ok()
        .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok())
        .is_some_and(|m| m["pointerRouting"] == 1)
}

/// The Windows provider may use a patched core in its own dependency folder.
/// The privileged receiver continues to use the separately pinned upstream
/// payload: no new untrusted binary is admitted to the service allowlist.
pub fn install_provider(resources: &Path, data: &Path) -> Result<PathBuf> {
    let official = install(resources, data)?;
    let m: Manifest = serde_json::from_slice(&fs::read(resources.join("deskflow/manifest.json"))?)?;
    match (m.provider_binary, m.provider_sha256) {
        (None, None) => Ok(official),
        (Some(path), Some(expected)) => {
            ensure!(
                relative(Path::new(&path)) && crate::model::valid_fingerprint(&expected),
                "内置主控引擎清单无效"
            );
            // Locate the same archive extraction root used by install().
            let mut root = official;
            for _ in Path::new(&m.binary).components() {
                root.pop();
            }
            let provider = root.join(path);
            ensure!(digest(&provider)? == expected, "内置主控引擎校验失败");
            Ok(provider)
        }
        _ => anyhow::bail!("内置主控引擎清单不完整"),
    }
}
fn digest(path: &Path) -> Result<String> {
    let mut f = File::open(path)?;
    let mut hash = Sha256::new();
    let mut buf = [0u8; 65536];
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hash.update(&buf[..n]);
    }
    Ok(hex::encode(hash.finalize()))
}
fn relative(path: &Path) -> bool {
    !path.as_os_str().is_empty() && path.components().all(|c| matches!(c, Component::Normal(_)))
}
fn safe_link(path: &Path, target: &Path) -> bool {
    if target.is_absolute() {
        return false;
    }
    let mut depth = path.parent().map_or(0, |p| p.components().count());
    for c in target.components() {
        match c {
            Component::Normal(_) => depth += 1,
            Component::CurDir => {}
            Component::ParentDir => {
                if depth == 0 {
                    return false;
                }
                depth -= 1;
            }
            _ => return false,
        }
    }
    true
}
pub fn install(resources: &Path, data: &Path) -> Result<PathBuf> {
    let root = resources.join("deskflow");
    let manifest: Manifest = serde_json::from_slice(
        &fs::read(root.join("manifest.json"))
            .context("内置 Deskflow 未准备，请运行 pnpm prepare:engine")?,
    )?;
    ensure!(
        manifest.version == "1.27.0" && manifest.platform == crate::model::platform(),
        "内置引擎版本或平台不匹配"
    );
    let arch = if cfg!(target_arch = "aarch64") {
        "arm64"
    } else if cfg!(target_arch = "x86_64") {
        "x64"
    } else {
        "unsupported"
    };
    ensure!(manifest.arch == arch, "内置引擎架构不匹配");
    ensure!(
        [
            &manifest.sha256,
            &manifest.archive_sha256,
            &manifest.upstream_archive_sha256
        ]
        .iter()
        .all(|s| crate::model::valid_fingerprint(s)),
        "内置引擎清单校验值无效"
    );
    let binary = Path::new(&manifest.binary);
    ensure!(
        relative(binary) && manifest.binary.len() <= 1024,
        "内置引擎路径无效"
    );
    // Official binaries retain their stable upstream cache. Source-built cores
    // also need the actual binary digest: compiler/CPU changes can produce a
    // different binary from the same source recipe and must not reuse it.
    if let Some(patch) = &manifest.patch_sha256 {
        ensure!(
            crate::model::valid_fingerprint(patch),
            "内置引擎补丁校验值无效"
        );
    }
    if let Some(provider) = &manifest.provider_sha256 {
        ensure!(
            crate::model::valid_fingerprint(provider),
            "内置主控引擎校验值无效"
        );
    }
    let destination = data.join("engine").join(format!(
        "{}-{}{}{}",
        manifest.version,
        &manifest.upstream_archive_sha256[..16],
        manifest
            .patch_sha256
            .as_ref()
            .map(|p| format!("-{}-{}-{}", manifest.arch, &p[..16], &manifest.sha256[..16]))
            .unwrap_or_default(),
        manifest
            .provider_sha256
            .as_ref()
            .map(|p| format!("-{}", &p[..16]))
            .unwrap_or_default()
    ));
    if !destination.exists() {
        let archive = root.join("runtime.tar.gz");
        ensure!(
            digest(&archive)? == manifest.archive_sha256,
            "内置引擎压缩包校验失败"
        );
        let parent = destination.parent().unwrap();
        fs::create_dir_all(parent)?;
        let staging = parent.join(format!(".prepare-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&staging)?;
        let result = (|| -> Result<()> {
            let mut tar = tar::Archive::new(GzDecoder::new(File::open(archive)?));
            let mut total = 0u64;
            for entry in tar.entries()? {
                let mut entry = entry?;
                let path = entry.path()?.into_owned();
                ensure!(relative(&path), "引擎压缩包包含无效路径");
                let kind = entry.header().entry_type();
                ensure!(
                    kind.is_file() || kind.is_dir() || kind.is_symlink() || kind.is_hard_link(),
                    "引擎压缩包包含不支持的文件类型"
                );
                if let Some(target) = entry.link_name()? {
                    ensure!(
                        if kind.is_hard_link() {
                            relative(&target)
                        } else {
                            safe_link(&path, &target)
                        },
                        "引擎压缩包包含越界链接"
                    );
                }
                total = total
                    .checked_add(entry.size())
                    .context("引擎压缩包大小无效")?;
                ensure!(total <= 500 * 1024 * 1024, "引擎压缩包过大");
                ensure!(entry.unpack_in(&staging)?, "引擎压缩包路径越界");
            }
            ensure!(
                digest(&staging.join(binary))? == manifest.sha256,
                "解压后的引擎校验失败"
            );
            fs::rename(&staging, &destination).context("保存内置引擎缓存失败")?;
            Ok(())
        })();
        if staging.exists() {
            let _ = fs::remove_dir_all(&staging);
        }
        result?;
    }
    let executable = destination.join(binary);
    ensure!(
        digest(&executable)? == manifest.sha256,
        "缓存引擎校验失败；未覆盖已有文件，请停止共享后重新准备"
    );
    Ok(executable)
}
#[cfg(test)]
mod tests {
    use super::*;
    fn fixture(root: &Path) -> PathBuf {
        let bundle = root.join("resources/deskflow");
        fs::create_dir_all(&bundle).unwrap();
        let archive = bundle.join("runtime.tar.gz");
        let mut tar = tar::Builder::new(flate2::write::GzEncoder::new(
            File::create(&archive).unwrap(),
            flate2::Compression::default(),
        ));
        let bytes = b"test executable";
        let mut h = tar::Header::new_gnu();
        h.set_size(bytes.len() as u64);
        h.set_mode(0o755);
        h.set_cksum();
        tar.append_data(&mut h, "runtime/core", &bytes[..]).unwrap();
        tar.into_inner().unwrap().finish().unwrap();
        fs::write(bundle.join("manifest.json"),serde_json::to_vec(&serde_json::json!({"version":"1.27.0","platform":crate::model::platform(),"arch":if cfg!(target_arch="aarch64"){"arm64"}else{"x64"},"binary":"runtime/core","sha256":hex::encode(Sha256::digest(bytes)),"archiveSha256":digest(&archive).unwrap(),"upstreamArchiveSha256":"a".repeat(64)})).unwrap()).unwrap();
        root.join("resources")
    }
    #[test]
    fn caches_once_and_never_overwrites_a_changed_binary() {
        let dir = tempfile::tempdir().unwrap();
        let resources = fixture(dir.path());
        let data = dir.path().join("profile");
        let binary = install(&resources, &data).unwrap();
        fs::remove_file(resources.join("deskflow/runtime.tar.gz")).unwrap();
        assert_eq!(install(&resources, &data).unwrap(), binary);
        fs::write(&binary, b"changed").unwrap();
        assert!(install(&resources, &data).is_err());
        assert_eq!(fs::read(binary).unwrap(), b"changed");
    }
    #[test]
    fn provider_selection_is_separate_from_receiver_and_verified_against_its_own_digest() {
        let dir = tempfile::tempdir().unwrap();
        let resources = fixture(dir.path());
        let data = dir.path().join("profile");
        let official = install(&resources, &data).unwrap();
        assert_eq!(install_provider(&resources, &data).unwrap(), official);
        let manifest_path = resources.join("deskflow/manifest.json");
        let mut m: serde_json::Value =
            serde_json::from_slice(&fs::read(&manifest_path).unwrap()).unwrap();
        let archive = resources.join("deskflow/runtime.tar.gz");
        let mut tar = tar::Builder::new(flate2::write::GzEncoder::new(
            File::create(&archive).unwrap(),
            flate2::Compression::default(),
        ));
        for (name, bytes) in [
            ("runtime/core", &b"test executable"[..]),
            ("runtime/provider/core", &b"patched provider"[..]),
        ] {
            let mut h = tar::Header::new_gnu();
            h.set_size(bytes.len() as u64);
            h.set_mode(0o755);
            h.set_cksum();
            tar.append_data(&mut h, name, bytes).unwrap();
        }
        tar.into_inner().unwrap().finish().unwrap();
        m["archiveSha256"] = digest(&archive).unwrap().into();
        m["providerBinary"] = "runtime/provider/core".into();
        m["providerSha256"] = hex::encode(Sha256::digest(b"patched provider")).into();
        m["pointerRouting"] = 1.into();
        fs::write(&manifest_path, serde_json::to_vec(&m).unwrap()).unwrap();
        assert!(pointer_routing(&resources));
        let receiver = install(&resources, &data).unwrap();
        let provider = install_provider(&resources, &data).unwrap();
        assert_ne!(receiver, official); // Never reuse an old cache missing the provider.
        assert_ne!(provider, receiver);
        assert_eq!(fs::read(receiver).unwrap(), b"test executable");
        assert_eq!(fs::read(&provider).unwrap(), b"patched provider");
        fs::write(&provider, b"corrupted").unwrap();
        assert!(install_provider(&resources, &data).is_err());
        // A bad provider cannot substitute for or invalidate the official receiver.
        assert!(install(&resources, &data).is_ok());
        m["providerBinary"] = "../outside".into();
        fs::write(&manifest_path, serde_json::to_vec(&m).unwrap()).unwrap();
        assert!(install_provider(&resources, &data).is_err());
    }
    #[test]
    fn rejects_damaged_download_before_extracting() {
        let dir = tempfile::tempdir().unwrap();
        let resources = fixture(dir.path());
        fs::write(resources.join("deskflow/runtime.tar.gz"), b"bad").unwrap();
        assert!(install(&resources, &dir.path().join("profile")).is_err());
        assert!(!dir.path().join("profile/engine").exists());
    }
    #[test]
    fn patched_builds_use_a_separate_cache_and_never_reuse_another_binary() {
        let dir = tempfile::tempdir().unwrap();
        let resources = fixture(dir.path());
        let manifest_path = resources.join("deskflow/manifest.json");
        let mut manifest: serde_json::Value =
            serde_json::from_slice(&fs::read(&manifest_path).unwrap()).unwrap();
        let data = dir.path().join("profile");
        let official = install(&resources, &data).unwrap();
        manifest["patchSha256"] = serde_json::json!("b".repeat(64));
        fs::write(&manifest_path, serde_json::to_vec(&manifest).unwrap()).unwrap();
        let patched = install(&resources, &data).unwrap();
        assert_ne!(official, patched);
        // The same recipe compiled by another toolchain must extract a new
        // artifact, not select the prior binary and report it as corrupted.
        manifest["sha256"] = serde_json::json!("c".repeat(64));
        manifest["archiveSha256"] = serde_json::json!("d".repeat(64));
        fs::write(&manifest_path, serde_json::to_vec(&manifest).unwrap()).unwrap();
        let error = install(&resources, &data).unwrap_err().to_string();
        assert!(error.contains("压缩包校验失败"), "{error}");
        assert_eq!(fs::read(official).unwrap(), b"test executable");
        assert_eq!(fs::read(patched).unwrap(), b"test executable");
    }
    #[test]
    fn paths_and_links_stay_inside_extraction_root() {
        assert!(!relative(Path::new("../core")));
        assert!(!safe_link(
            Path::new("runtime/link"),
            Path::new("../../outside")
        ));
        assert!(!safe_link(Path::new("runtime/link"), Path::new("/outside")));
        assert!(safe_link(
            Path::new("QtCore.framework/QtCore"),
            Path::new("Versions/Current/QtCore")
        ));
    }
}
