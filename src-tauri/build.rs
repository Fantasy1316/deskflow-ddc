fn main() {
    if std::env::var_os("CARGO_FEATURE_DESKTOP").is_some() {
        if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
            println!("cargo:rerun-if-changed=../native/mac-lifecycle.m");
            println!("cargo:rerun-if-changed=../native/mac-system-events.m");
            println!("cargo:rerun-if-changed=../native/mac-source-popover.m");
            println!("cargo:rerun-if-changed=../native/mac-tray-file-drop.m");
            println!("cargo:rerun-if-changed=../native/mac-clipboard-files.m");
            println!("cargo:rerun-if-changed=../native/mac-audio.m");
            cc::Build::new()
                .file("../native/mac-lifecycle.m")
                .file("../native/mac-system-events.m")
                .file("../native/mac-source-popover.m")
                .file("../native/mac-tray-file-drop.m")
                .file("../native/mac-clipboard-files.m")
                .file("../native/mac-audio.m")
                .flag("-fobjc-arc")
                .flag("-std=c11")
                .compile("deskflow-ddc-lifecycle");
            println!("cargo:rustc-link-lib=framework=AppKit");
            println!("cargo:rustc-link-lib=framework=CoreGraphics");
            println!("cargo:rustc-link-lib=framework=QuartzCore");
            println!("cargo:rustc-link-lib=framework=CoreAudio");
            println!("cargo:rustc-link-lib=framework=AudioToolbox");
        }
        if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
            println!("cargo:rerun-if-changed=../resources/windows-engine-hashes.json");
        }
        tauri_build::build()
    }
}
