use anyhow::{ensure, Result};
use serde::{Deserialize, Serialize};

pub fn platform() -> &'static str {
    if cfg!(target_os = "macos") {
        "darwin"
    } else if cfg!(target_os = "windows") {
        "win32"
    } else if cfg!(target_os = "linux") {
        "linux"
    } else {
        "unsupported"
    }
}
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ModifierMapping {
    #[default]
    Original,
    Common,
}
impl ModifierMapping {
    pub fn swaps_between(self, source: &str, target: &str) -> bool {
        self == Self::Common
            && ((source == "darwin" && matches!(target, "win32" | "linux"))
                || (target == "darwin" && matches!(source, "win32" | "linux")))
    }
    pub fn receiver_shortcut(self, shortcut: &str, source: &str, target: &str) -> String {
        if !self.swaps_between(source, target) {
            return shortcut.into();
        }
        shortcut
            .split('+')
            .map(|key| match key {
                "control" => "super",
                "super" => "control",
                _ => key,
            })
            .collect::<Vec<_>>()
            .join("+")
    }
}
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum OperationMode {
    #[default]
    Sharing,
    DisplayOnly,
}
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum DisplayMethod {
    #[default]
    Ddc,
    Signal,
    PeerDdc,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Config {
    #[serde(default)]
    pub display_method: DisplayMethod,
    /// Native display UUID on macOS; stable logical screen ID on Windows.
    #[serde(default)]
    pub output_id: String,
    #[serde(default)]
    pub mode: OperationMode,
    pub device_name: String,
    pub role: String,
    pub peer_address: String,
    #[serde(default)]
    pub fallback_ips: Vec<std::net::IpAddr>,
    pub control_port: u16,
    pub deskflow_port: u16,
    pub deskflow_path: String,
    pub display_id: String,
    #[serde(default)]
    pub display_identity: String,
    #[serde(default)]
    pub ddc_protocol: crate::ddc::ProtocolChoice,
    #[serde(default)]
    pub ddc_auto_protocol: crate::ddc::InputProtocol,
    pub local_input: Option<u16>,
    pub peer_input: Option<u16>,
    pub shortcut: String,
    #[serde(default)]
    pub modifier_mapping: ModifierMapping,
    #[serde(default)]
    pub windows_secure_input: bool,
    pub clipboard: bool,
    pub clipboard_megabytes: u8,
    pub layout_side: String,
    pub cross_screen_video: String,
    pub retained_display_id: String,
}
impl Default for Config {
    fn default() -> Self {
        Self {
            display_method: DisplayMethod::Ddc,
            output_id: String::new(),
            mode: OperationMode::Sharing,
            device_name: hostname::get()
                .unwrap_or_default()
                .to_string_lossy()
                .chars()
                .take(48)
                .collect(),
            role: "host".into(),
            peer_address: String::new(),
            fallback_ips: vec![],
            // Keep the 0.2 ports separate from the 0.1 application.
            control_port: 49729,
            deskflow_port: 24801,
            deskflow_path: String::new(),
            display_id: String::new(),
            display_identity: String::new(),
            ddc_protocol: Default::default(),
            ddc_auto_protocol: Default::default(),
            local_input: None,
            peer_input: None,
            shortcut: "control+alt+F10".into(),
            modifier_mapping: ModifierMapping::Original,
            windows_secure_input: false,
            clipboard: true,
            clipboard_megabytes: 4,
            layout_side: "off".into(),
            cross_screen_video: "manual".into(),
            retained_display_id: String::new(),
        }
    }
}
fn clean(s: &str, max: usize) -> bool {
    s.chars().count() <= max && !s.contains(['\r', '\n', '\0'])
}
impl Config {
    pub fn input_protocol(&self) -> crate::ddc::InputProtocol {
        self.ddc_protocol.resolve(self.ddc_auto_protocol)
    }
    pub fn validate(&self) -> Result<()> {
        ensure!(clean(&self.output_id, 128), "显示输出标识无效");
        if self.display_method == DisplayMethod::Signal {
            ensure!(
                self.mode == OperationMode::Sharing,
                "自动选源兜底需要两端联网共享"
            );
            ensure!(
                self.cross_screen_video == "manual",
                "自动选源兜底仅允许快捷键或按钮切换画面"
            );
        } else if self.display_method == DisplayMethod::PeerDdc {
            ensure!(
                self.mode == OperationMode::Sharing,
                "由对端代理 DDC 切屏仅支持完整共享模式"
            );
        }
        ensure!(
            clean(&self.device_name, 48) && !self.device_name.trim().is_empty(),
            "设备名称无效"
        );
        ensure!(
            ["host", "client"].contains(&self.role.as_str()),
            "键鼠角色无效"
        );
        ensure!(
            clean(&self.peer_address, 253) && !self.peer_address.chars().any(char::is_whitespace),
            "提供端地址无效"
        );
        ensure!(self.fallback_ips.len() <= 8, "备用 IP 最多填写 8 个");
        ensure!(
            self.control_port >= 1024
                && self.deskflow_port >= 1024
                && self.control_port != self.deskflow_port,
            "端口无效或重复"
        );
        ensure!(
            clean(&self.display_id, 512)
                && clean(&self.display_identity, 512)
                && clean(&self.deskflow_path, 4096),
            "显示器或引擎路径无效"
        );
        ensure!(
            self.display_method != DisplayMethod::Ddc
                || self.local_input.is_none()
                || self.local_input != self.peer_input,
            "两端输入源不能相同"
        );
        ensure!(
            (1..=32).contains(&self.clipboard_megabytes),
            "剪贴板大小无效"
        );
        ensure!(
            regex::Regex::new(r"^control\+alt\+(shift\+)?F([1-9]|1[0-7])$")?
                .is_match(&self.shortcut),
            "快捷键格式无效"
        );
        ensure!(
            ["off", "left", "right", "top", "bottom"].contains(&self.layout_side.as_str()),
            "布局无效"
        );
        ensure!(
            ["manual", "keep", "follow"].contains(&self.cross_screen_video.as_str()),
            "画面模式无效"
        );
        ensure!(
            self.retained_display_id.len() <= 128
                && self
                    .retained_display_id
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-'),
            "独立屏幕无效"
        );
        Ok(())
    }
    pub fn ready(&self) -> Result<()> {
        self.validate()?;
        match self.display_method {
            DisplayMethod::Ddc => {
                ensure!(
                    self.input_protocol().supported(platform()),
                    "当前系统暂不支持 input-alt，请选择标准输入控制"
                );
                ensure!(
                    !self.display_id.is_empty()
                        && self.local_input.is_some()
                        && self.peer_input.is_some(),
                    "请先配置显示器和两端输入源"
                );
            }
            DisplayMethod::Signal => {
                ensure!(
                    !self.output_id.is_empty(),
                    "请先配置自动选源使用的本机显示输出"
                );
                ensure!(
                    cfg!(windows) || cfg!(target_os = "macos"),
                    "自动选源兜底暂只支持 macOS 和 Windows"
                );
            }
            DisplayMethod::PeerDdc => {
                ensure!(
                    self.mode == OperationMode::Sharing,
                    "由对端代理 DDC 切屏仅支持完整共享模式"
                );
            }
        }
        ensure!(
            platform() != "unsupported",
            "当前支持 macOS、Windows 和 Ubuntu Linux"
        );
        ensure!(
            !(platform() == "win32"
                && (self.role == "host" || self.mode == OperationMode::DisplayOnly)
                && self.shortcut.ends_with("F12")),
            "F12 是 Windows 保留键，请选择 F10 或 F9"
        );
        Ok(())
    }
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Pin {
    pub id: uuid::Uuid,
    pub fingerprint: String,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Identity {
    #[serde(default)]
    pub display_method: DisplayMethod,
    #[serde(default)]
    pub output_protocol: u8,
    #[serde(default)]
    pub file_protocol: u8,
    #[serde(default)]
    pub clipboard_file_protocol: u8,
    #[serde(default)]
    pub audio_protocol: u8,
    #[serde(default)]
    pub audio_capture_supported: bool,
    #[serde(default)]
    pub lock_control: bool,
    #[serde(default)]
    pub app_version: String,
    pub id: uuid::Uuid,
    pub name: String,
    pub platform: String,
    pub fingerprint: String,
    pub role: String,
    pub local_input: u16,
    pub peer_input: u16,
    pub shortcut: String,
    #[serde(default)]
    pub modifier_mapping: ModifierMapping,
    pub clipboard: bool,
    pub clipboard_megabytes: u8,
    pub deskflow_port: u16,
    pub layout_version: u8,
    pub layout_side: String,
    pub cross_screen_video: String,
    pub retained_display: bool,
}
impl Identity {
    pub fn validate(&self) -> Result<()> {
        ensure!(
            self.app_version.len() <= 64
                && self
                    .app_version
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b".-+".contains(&c)),
            "对端应用版本无效"
        );
        ensure!(
            self.app_version == env!("CARGO_PKG_VERSION"),
            "两端应用版本不一致（本机 {}，对端 {}），已阻止启动键鼠引擎；请先停止两端共享并更新到相同版本",
            env!("CARGO_PKG_VERSION"),
            if self.app_version.is_empty() { "旧版，未提供版本号" } else { &self.app_version }
        );
        ensure!(
            ["darwin", "win32", "linux"].contains(&self.platform.as_str())
                && ["host", "client"].contains(&self.role.as_str()),
            "对端平台或角色无效"
        );
        ensure!(
            self.layout_version == 1 && valid_fingerprint(&self.fingerprint),
            "对端协议或证书身份无效"
        );
        ensure!(
            self.display_method != DisplayMethod::Signal
                || self.output_protocol == crate::output_guard::PROTOCOL,
            "对端自动选源协议无效"
        );
        let c = Config {
            display_method: self.display_method,
            device_name: self.name.clone(),
            role: self.role.clone(),
            local_input: Some(self.local_input),
            peer_input: Some(self.peer_input),
            shortcut: self.shortcut.clone(),
            modifier_mapping: self.modifier_mapping,
            clipboard_megabytes: self.clipboard_megabytes,
            deskflow_port: self.deskflow_port,
            layout_side: self.layout_side.clone(),
            cross_screen_video: self.cross_screen_video.clone(),
            ..Config::default()
        };
        c.validate()
    }
}
pub fn valid_fingerprint(s: &str) -> bool {
    s.len() == 64
        && s.bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn legacy_config_defaults_to_original_modifiers_and_rejects_unknown_modes() {
        let mut config = serde_json::to_value(Config::default()).unwrap();
        config.as_object_mut().unwrap().remove("modifierMapping");
        let decoded: Config = serde_json::from_value(config.clone()).unwrap();
        assert_eq!(decoded.modifier_mapping, ModifierMapping::Original);
        config["modifierMapping"] = "common".into();
        let decoded: Config = serde_json::from_value(config.clone()).unwrap();
        assert_eq!(decoded.modifier_mapping, ModifierMapping::Common);
        config["modifierMapping"] = "invalid".into();
        assert!(serde_json::from_value::<Config>(config).is_err());
    }
    #[test]
    fn old_profiles_keep_full_sharing_and_unknown_operation_modes_are_rejected() {
        let mut value = serde_json::to_value(Config::default()).unwrap();
        value.as_object_mut().unwrap().remove("mode");
        assert_eq!(
            serde_json::from_value::<Config>(value.clone())
                .unwrap()
                .mode,
            OperationMode::Sharing
        );
        value["mode"] = "display-only".into();
        assert_eq!(
            serde_json::from_value::<Config>(value.clone())
                .unwrap()
                .mode,
            OperationMode::DisplayOnly
        );
        value["mode"] = "other".into();
        assert!(serde_json::from_value::<Config>(value).is_err());
    }
    #[test]
    fn receiver_registers_the_translated_video_shortcut_in_both_directions() {
        for (source, target) in [
            ("darwin", "win32"),
            ("win32", "darwin"),
            ("darwin", "linux"),
            ("linux", "darwin"),
        ] {
            assert_eq!(
                ModifierMapping::Common.receiver_shortcut("control+alt+shift+F10", source, target),
                "super+alt+shift+F10"
            );
            assert_eq!(
                ModifierMapping::Original.receiver_shortcut("control+alt+F10", source, target),
                "control+alt+F10"
            );
        }
        for system in ["darwin", "win32", "linux"] {
            assert_eq!(
                ModifierMapping::Common.receiver_shortcut("control+alt+F10", system, system),
                "control+alt+F10"
            );
        }
    }
    #[test]
    fn windows_and_linux_keep_control_and_super_even_in_common_mode() {
        assert!(!ModifierMapping::Common.swaps_between("win32", "linux"));
        assert!(!ModifierMapping::Common.swaps_between("linux", "win32"));
    }
    #[test]
    fn rejects_injection_and_collision() {
        let mut c = Config::default();
        c.peer_address = "pc\n[security]".into();
        assert!(c.validate().is_err());
        c.peer_address = "pc.local".into();
        c.control_port = c.deskflow_port;
        assert!(c.validate().is_err());
    }
    #[test]
    fn accepts_hostname_and_ip_fallback() {
        let c = Config {
            peer_address: "pc.local".into(),
            fallback_ips: vec!["192.168.1.5".parse().unwrap()],
            ..Config::default()
        };
        c.validate().unwrap();
    }
    #[test]
    fn peer_ddc_serializes_kebab_case_and_validates_ready_by_mode() {
        assert_eq!(
            serde_json::to_value(DisplayMethod::PeerDdc).unwrap(),
            serde_json::json!("peer-ddc")
        );
        let sharing = Config {
            display_method: DisplayMethod::PeerDdc,
            mode: OperationMode::Sharing,
            display_id: String::new(),
            local_input: None,
            peer_input: None,
            output_id: String::new(),
            ..Config::default()
        };
        sharing.ready().unwrap();

        let display_only = Config {
            display_method: DisplayMethod::PeerDdc,
            mode: OperationMode::DisplayOnly,
            ..sharing
        };
        let err = display_only.ready().unwrap_err().to_string();
        assert!(err.contains("完整共享"), "unexpected error: {err}");
    }
}
