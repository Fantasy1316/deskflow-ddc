//! Input protocols are local to a connection. Never infer input-alt from a value
//! or change protocols during a switch/retry transaction.
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum InputProtocol {
    #[default]
    Standard,
    InputAlt,
}
impl InputProtocol {
    pub fn command(self) -> &'static str {
        match self {
            Self::Standard => "input",
            Self::InputAlt => "input-alt",
        }
    }
    pub fn supported(self, platform: &str) -> bool {
        self == Self::Standard || platform == "darwin"
    }
}
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum ProtocolChoice {
    #[default]
    Auto,
    Standard,
    InputAlt,
}
impl ProtocolChoice {
    pub fn resolve(self, detected: InputProtocol) -> InputProtocol {
        match self {
            Self::Auto => detected,
            Self::Standard => InputProtocol::Standard,
            Self::InputAlt => InputProtocol::InputAlt,
        }
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Profile {
    pub identity: String,
    pub name: String,
    pub platform: String,
    pub protocol: InputProtocol,
    pub local_input: u16,
    pub peer_input: u16,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reading {
    pub protocol: InputProtocol,
    pub current_input: Option<u16>,
    pub error: Option<String>,
}
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Capabilities {
    pub declares_input_select: bool,
    pub declares_input_alt: bool,
    pub supported_inputs: Vec<u16>,
    pub model: Option<String>,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Detection {
    pub display_id: String,
    pub identity: Option<String>,
    pub readings: Vec<Reading>,
    pub recommended: Option<InputProtocol>,
    pub saved_profile: Option<Profile>,
    pub capabilities: Option<Capabilities>,
}
impl Detection {
    pub fn new(
        display_id: String,
        identity: Option<String>,
        readings: Vec<Reading>,
        saved_profile: Option<Profile>,
    ) -> Self {
        let recommended = saved_profile
            .as_ref()
            .map(|p| p.protocol)
            .or_else(|| {
                readings
                    .iter()
                    .find(|r| r.protocol == InputProtocol::Standard && r.current_input.is_some())
                    .map(|r| r.protocol)
            })
            .or_else(|| {
                readings
                    .iter()
                    .find(|r| r.current_input.is_some())
                    .map(|r| r.protocol)
            });
        Self {
            display_id,
            identity,
            readings,
            recommended,
            saved_profile,
            capabilities: None,
        }
    }
    pub fn with_capabilities(mut self, capabilities: Option<Capabilities>) -> Self {
        self.capabilities = capabilities;
        self
    }
}

fn extract_paren_section<'a>(text: &'a str, tag: &str) -> Option<&'a str> {
    let lower = text.to_ascii_lowercase();
    let needle = format!("{tag}(");
    let mut search_from = 0;
    while let Some(rel) = lower[search_from..].find(&needle) {
        let start = search_from + rel;
        let boundary_ok = start == 0
            || !lower.as_bytes()[start - 1].is_ascii_alphanumeric()
                && lower.as_bytes()[start - 1] != b'_';
        if boundary_ok {
            let content_start = start + needle.len();
            let mut depth = 1usize;
            for (offset, ch) in text[content_start..].char_indices() {
                match ch {
                    '(' => depth += 1,
                    ')' => {
                        depth -= 1;
                        if depth == 0 {
                            return Some(&text[content_start..content_start + offset]);
                        }
                    }
                    _ => {}
                }
            }
            return None;
        }
        search_from = start + needle.len();
    }
    None
}

fn parse_hex_u16(token: &str) -> Option<u16> {
    let trimmed = token.trim().trim_start_matches("0x").trim_start_matches("0X");
    if trimmed.is_empty() || trimmed.len() > 4 || !trimmed.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    u16::from_str_radix(trimmed, 16).ok()
}

fn push_unique(values: &mut Vec<u16>, value: u16) {
    if !values.contains(&value) {
        values.push(value);
    }
}

/// Parses either a raw MCCS capabilities string (Windows dxva2 / ddcutil --terse)
/// or ddcutil's human-readable `capabilities` output.
pub fn parse_capabilities(raw: &str) -> Option<Capabilities> {
    if let Some(vcp_body) = extract_paren_section(raw, "vcp") {
        let model = extract_paren_section(raw, "model")
            .map(|m| m.trim().to_owned())
            .filter(|m| !m.is_empty());
        let mut caps = Capabilities {
            model,
            ..Default::default()
        };
        let bytes = vcp_body.as_bytes();
        let mut i = 0;
        while i < bytes.len() {
            while i < bytes.len() && bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            if i >= bytes.len() {
                break;
            }
            let code_start = i;
            while i < bytes.len()
                && !bytes[i].is_ascii_whitespace()
                && bytes[i] != b'('
                && bytes[i] != b')'
            {
                i += 1;
            }
            let code = parse_hex_u16(&vcp_body[code_start..i]);
            while i < bytes.len() && bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            let mut sub_body: Option<&str> = None;
            if i < bytes.len() && bytes[i] == b'(' {
                i += 1;
                let inner_start = i;
                let mut depth = 1usize;
                while i < bytes.len() && depth > 0 {
                    match bytes[i] {
                        b'(' => depth += 1,
                        b')' => depth -= 1,
                        _ => {}
                    }
                    i += 1;
                }
                if depth == 0 {
                    sub_body = Some(&vcp_body[inner_start..i - 1]);
                }
            }
            if let Some(vcp) = code {
                if vcp == 0x60 {
                    caps.declares_input_select = true;
                    if let Some(values) = sub_body {
                        for tok in values.split_whitespace() {
                            if let Some(val) = parse_hex_u16(tok) {
                                push_unique(&mut caps.supported_inputs, val);
                            }
                        }
                    }
                } else if vcp == 0xF4 {
                    caps.declares_input_alt = true;
                }
            }
        }
        return Some(caps);
    }

    // Fallback: human-readable `ddcutil capabilities` output
    let mut caps = Capabilities::default();
    let mut saw_feature = false;
    let mut in_feature_60 = false;
    let mut in_values = false;
    for line in raw.lines() {
        let trimmed = line.trim();
        if let Some(model) = trimmed.strip_prefix("Model:") {
            let m = model.trim();
            if !m.is_empty() {
                caps.model = Some(m.to_owned());
            }
            continue;
        }
        if let Some(rest) = trimmed.strip_prefix("Feature:") {
            saw_feature = true;
            in_values = false;
            let code = rest.split_whitespace().next().and_then(parse_hex_u16);
            in_feature_60 = code == Some(0x60);
            if in_feature_60 {
                caps.declares_input_select = true;
            } else if code == Some(0xF4) {
                caps.declares_input_alt = true;
            }
            continue;
        }
        if in_feature_60 {
            if trimmed.starts_with("Values") {
                in_values = true;
                continue;
            }
            if in_values {
                if let Some((hex_part, _)) = trimmed.split_once(':') {
                    if let Some(val) = parse_hex_u16(hex_part) {
                        push_unique(&mut caps.supported_inputs, val);
                    }
                } else if !trimmed.is_empty() {
                    in_values = false;
                }
            }
        }
    }
    saw_feature.then_some(caps)
}
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestReceipt {
    pub display_id: String,
    pub identity: Option<String>,
    pub protocol: InputProtocol,
    pub local_input: Option<u16>,
    pub peer_input: Option<u16>,
    pub local: bool,
    pub peer: bool,
    pub returned_local: bool,
}
impl TestReceipt {
    pub fn for_config(c: &crate::model::Config) -> Self {
        Self {
            display_id: c.display_id.clone(),
            identity: None,
            protocol: c.input_protocol(),
            local_input: c.local_input,
            peer_input: c.peer_input,
            local: false,
            peer: false,
            returned_local: false,
        }
    }
    pub fn matches(&self, c: &crate::model::Config) -> bool {
        let mut key = self.clone();
        key.local = false;
        key.peer = false;
        key.returned_local = false;
        key.identity = None;
        key == Self::for_config(c)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn recommendations_prefer_verified_local_history_then_standard_reading() {
        let readings = vec![
            Reading {
                protocol: InputProtocol::InputAlt,
                current_input: Some(208),
                error: None,
            },
            Reading {
                protocol: InputProtocol::Standard,
                current_input: Some(15),
                error: None,
            },
        ];
        assert_eq!(
            Detection::new("id".into(), None, readings.clone(), None).recommended,
            Some(InputProtocol::Standard)
        );
        let saved = Profile {
            identity: "stable".into(),
            name: "LG".into(),
            platform: "darwin".into(),
            protocol: InputProtocol::InputAlt,
            local_input: 208,
            peer_input: 144,
        };
        assert_eq!(
            Detection::new("id".into(), None, readings, Some(saved)).recommended,
            Some(InputProtocol::InputAlt)
        );
        assert!(Detection::new("LG".into(), None, vec![], None)
            .recommended
            .is_none());
    }
    #[test]
    fn explicit_choice_and_test_receipts_do_not_follow_values_or_stale_mapping() {
        let mut c = crate::model::Config {
            local_input: Some(208),
            peer_input: Some(144),
            ..Default::default()
        };
        assert_eq!(c.input_protocol(), InputProtocol::Standard);
        let receipt = TestReceipt::for_config(&c);
        c.ddc_auto_protocol = InputProtocol::InputAlt;
        assert!(!receipt.matches(&c));
        c.ddc_protocol = ProtocolChoice::Standard;
        assert_eq!(c.input_protocol(), InputProtocol::Standard);
        assert!(receipt.matches(&c));
        c.display_id = "new monitor".into();
        assert!(!receipt.matches(&c));
        assert!(!InputProtocol::InputAlt.supported("win32"));
    }

    #[test]
    fn parses_mccs_capabilities_with_input_source_values_and_alt_vcp() {
        let raw = "(prot(monitor)type(lcd)model(DELL U2723QE)cmds(01 02 03)vcp(02 10 12 60(0F 11 12 1B 11) 62 F4(01 02) C8)mccs_ver(2.1))";
        let caps = parse_capabilities(raw).expect("valid MCCS string");
        assert_eq!(caps.model.as_deref(), Some("DELL U2723QE"));
        assert!(caps.declares_input_select);
        assert!(caps.declares_input_alt);
        assert_eq!(caps.supported_inputs, vec![15, 17, 18, 27]);
    }

    #[test]
    fn detects_missing_vcp_60_and_bare_vcp_60_in_capabilities() {
        let no_60 = "(prot(monitor)type(lcd)vcp(02 10 12 62 8D))";
        let caps = parse_capabilities(no_60).expect("valid MCCS string");
        assert!(!caps.declares_input_select);
        assert!(!caps.declares_input_alt);
        assert!(caps.supported_inputs.is_empty());

        let bare_60 = "(prot(monitor)vcp(10 60 62))";
        let caps = parse_capabilities(bare_60).expect("valid MCCS string");
        assert!(caps.declares_input_select);
        assert!(caps.supported_inputs.is_empty());
    }

    #[test]
    fn parses_ddcutil_human_readable_capabilities_and_rejects_garbage() {
        let ddcutil_out = "\
Model: LG ULTRAGEAR
MCCS version: 2.1
VCP Features:
   Feature: 10 (Brightness)
   Feature: 60 (Input Source)
      Values (unparsed): 0f 11 12
      Values:
         0f: DisplayPort-1
         11: HDMI-1
         12: HDMI-2
   Feature: F4 (Manufacturer specific feature)
";
        let caps = parse_capabilities(ddcutil_out).expect("valid ddcutil output");
        assert_eq!(caps.model.as_deref(), Some("LG ULTRAGEAR"));
        assert!(caps.declares_input_select);
        assert!(caps.declares_input_alt);
        assert_eq!(caps.supported_inputs, vec![15, 17, 18]);

        assert!(parse_capabilities("").is_none());
        assert!(parse_capabilities("DDC communication failed").is_none());
    }
}
