use crate::model::platform;
mod output;
use anyhow::{bail, ensure, Context, Result};
use serde_json::Value;
use std::{path::PathBuf, process::Stdio, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::{Child, ChildStdin, ChildStdout, Command},
    sync::Mutex,
};
pub struct Platform {
    pub resources: PathBuf,
    windows: Mutex<Option<WindowsHelper>>,
    #[cfg(all(test, target_os = "macos"))]
    return_samples: std::sync::Mutex<std::collections::VecDeque<Option<crate::pointer::Point>>>,
    #[cfg(test)]
    wake_calls: std::sync::atomic::AtomicUsize,
}
struct WindowsHelper {
    child: Child,
    input: ChildStdin,
    output: BufReader<ChildStdout>,
    sequence: u64,
}
impl Platform {
    pub fn new(resources: PathBuf) -> Self {
        Self {
            resources,
            windows: Mutex::new(None),
            // Tests never read or move the user's real cursor. Entry tests
            // supply deterministic samples and helper fixtures record writes.
            #[cfg(all(test, target_os = "macos"))]
            return_samples: std::sync::Mutex::new(std::collections::VecDeque::new()),
            #[cfg(test)]
            wake_calls: std::sync::atomic::AtomicUsize::new(0),
        }
    }
    pub async fn run(&self, file: PathBuf, args: &[String]) -> Result<String> {
        let tool = file
            .file_name()
            .unwrap_or(file.as_os_str())
            .to_string_lossy();
        let invocation = format!("{tool} {}", args.join(" ")).trim().to_owned();
        let mut cmd = Command::new(file);
        cmd.args(args).kill_on_drop(true);
        #[cfg(windows)]
        cmd.creation_flags(0x08000000);
        let output = tokio::time::timeout(Duration::from_secs(7), cmd.output())
            .await
            .with_context(|| format!("原生调用超时：{invocation}"))?
            .map_err(|error| anyhow::anyhow!("无法启动原生工具：{invocation}；{error}"))?;
        ensure!(
            output.status.success(),
            "原生调用失败：{invocation}；退出状态={}；stderr={}；stdout={}",
            output.status,
            // m1ddc reports some I2C errors on stdout rather than stderr.
            native_output_detail(&output.stderr),
            native_output_detail(&output.stdout),
        );
        ensure!(output.stdout.len() <= 1024 * 1024, "原生返回数据过大");
        Ok(String::from_utf8(output.stdout)?.trim().into())
    }
    async fn win(&self, action: &str, payload: Value) -> Result<Value> {
        let mut guard = self.windows.lock().await;
        if guard.is_none() {
            let mut command = Command::new("powershell.exe");
            command
                .args([
                    "-NoProfile",
                    "-NonInteractive",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                ])
                .arg(self.resources.join("native/monitor.ps1"))
                .args(["-Action", "serve"])
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .kill_on_drop(true);
            #[cfg(windows)]
            command.creation_flags(0x08000000);
            let mut child = command.spawn()?;
            let input = child.stdin.take().context("无原生输入通道")?;
            let output = BufReader::new(child.stdout.take().context("无原生输出通道")?);
            *guard = Some(WindowsHelper {
                child,
                input,
                output,
                sequence: 0,
            });
        }
        let helper = guard.as_mut().unwrap();
        helper.sequence += 1;
        let id = helper.sequence;
        let mut request = payload;
        request["id"] = serde_json::json!(id);
        request["action"] = action.into();
        let result = async {
            helper
                .input
                .write_all(format!("{request}\n").as_bytes())
                .await?;
            let mut line = String::new();
            helper.output.read_line(&mut line).await?;
            ensure!(line.len() <= 1024 * 1024, "原生返回数据过大");
            let reply: Value = serde_json::from_str(&line)?;
            ensure!(reply["id"] == id, "原生响应序号不匹配");
            if let Some(error) = reply["error"].as_str() {
                bail!(
                    "原生调用失败：Windows 操作={action}；{}",
                    native_output_detail(error.as_bytes())
                )
            }
            Ok(reply["result"].clone())
        };
        let deadline = if action == "get" {
            Duration::from_millis(2500)
        } else {
            Duration::from_secs(8)
        };
        match tokio::time::timeout(deadline, result).await {
            Ok(Ok(v)) => Ok(v),
            r => {
                if let Some(mut h) = guard.take() {
                    let _ = h.child.kill().await;
                }
                match r {
                    Ok(Err(e)) => Err(e),
                    _ => bail!("原生桥超时，已清理"),
                }
            }
        }
    }
    pub async fn lock_session(&self) -> Result<()> {
        #[cfg(windows)]
        {
            #[link(name = "user32")]
            unsafe extern "system" {
                fn LockWorkStation() -> i32;
            }
            ensure!(
                unsafe { LockWorkStation() } != 0,
                "Windows 未接受锁屏请求：{}",
                std::io::Error::last_os_error()
            );
            return Ok(());
        }
        #[cfg(not(windows))]
        bail!("仅支持锁定 Windows 接收端")
    }
    #[cfg(test)]
    pub(crate) fn wake_display_calls(&self) -> usize {
        self.wake_calls.load(std::sync::atomic::Ordering::SeqCst)
    }
    /// Best-effort local display wake before a DDC input switch so the target
    /// GPU restores its video clock and the monitor's Auto-Switch will not
    /// bounce back to the previous input.
    pub async fn wake_display(&self) -> Result<()> {
        #[cfg(test)]
        {
            self.wake_calls
                .fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            return Ok(());
        }
        #[cfg(not(test))]
        {
            tokio::task::spawn_blocking(wake_display_native)
                .await
                .context("唤醒显示输出任务异常")?
        }
    }
    pub(crate) fn mac_ddc_helper(&self) -> PathBuf {
        self.resources.join(if cfg!(target_arch = "x86_64") {
            "native/bin/intel-ddc"
        } else {
            "native/bin/m1ddc"
        })
    }
    pub async fn available(&self) -> bool {
        match platform() {
            "darwin" => self.mac_ddc_helper().is_file(),
            "win32" => self.resources.join("native/monitor.ps1").is_file(),
            "linux" => crate::linux::ddcutil().is_some(),
            _ => false,
        }
    }
    fn input_helper(&self) -> PathBuf {
        self.resources.join(if platform() == "linux" {
            "native/bin/linux-input"
        } else {
            "native/bin/mac-hotkey"
        })
    }
    pub async fn accessibility(&self) -> bool {
        if platform() == "linux" {
            return crate::linux::ensure_x11().is_ok()
                && self
                    .run(
                        self.resources.join("native/bin/linux-input"),
                        &["check".into()],
                    )
                    .await
                    .is_ok_and(|s| s == "true");
        }
        platform() == "win32"
            || self
                .run(self.input_helper(), &["check".into()])
                .await
                .is_ok_and(|s| s == "true")
    }
    pub async fn list(&self) -> Result<Value> {
        self.list_using(None).await
    }
    pub async fn list_for(&self, config: &crate::model::Config) -> Result<Value> {
        self.list_using(Some((&config.display_id, config.input_protocol())))
            .await
    }
    pub async fn capabilities(&self, id: &str) -> Option<crate::ddc::Capabilities> {
        if platform() == "linux" {
            return self.linux_capabilities(id).await;
        }
        if platform() == "win32" {
            let reply = self
                .win("capabilities", serde_json::json!({ "monitorId": id }))
                .await
                .ok()?;
            return reply.as_str().and_then(crate::ddc::parse_capabilities);
        }
        if platform() == "darwin" {
            let output = tokio::time::timeout(
                Duration::from_secs(8),
                self.run(
                    self.mac_ddc_helper(),
                    &["display".into(), id.into(), "capabilities".into()],
                ),
            )
            .await
            .ok()?
            .ok()?;
            return crate::ddc::parse_capabilities(&output);
        }
        None
    }
    async fn list_using(
        &self,
        selected: Option<(&str, crate::ddc::InputProtocol)>,
    ) -> Result<Value> {
        if platform() == "linux" {
            return self.linux_list().await;
        }
        if platform() == "win32" {
            let v = self.win("list", serde_json::json!({})).await?;
            return Ok(if v.is_array() {
                v
            } else if v.is_null() {
                serde_json::json!([])
            } else {
                serde_json::json!([v])
            });
        }
        ensure!(platform() == "darwin", "当前系统不支持 DDC");
        let text = self
            .run(self.mac_ddc_helper(), &["display".into(), "list".into()])
            .await?;
        let mut monitors = parse_mac_displays(&text);
        for monitor in &mut monitors {
            let id = monitor["id"].as_str().unwrap().to_owned();
            let protocol = selected
                .filter(|(selected, _)| selected.eq_ignore_ascii_case(&id))
                .map(|(_, protocol)| protocol)
                .unwrap_or_default();
            // An unreadable VCP must not hide an otherwise selectable display.
            if let Ok(Ok(value)) = tokio::time::timeout(
                Duration::from_millis(2500),
                self.run(
                    self.mac_ddc_helper(),
                    &[
                        "display".into(),
                        id,
                        "get".into(),
                        protocol.command().into(),
                    ],
                ),
            )
            .await
            {
                if let Some(value) = parse_input(&value) {
                    monitor["currentInput"] = value.into();
                    monitor["readable"] = true.into();
                }
            }
        }
        Ok(monitors.into())
    }
    // Enumeration proves OS/device presence, not that a visible video signal
    // has completed link training or that the monitor is showing that input.
    pub async fn display_connected(&self, id: &str) -> Result<bool> {
        let monitors = if platform() == "linux" {
            Value::Array(
                crate::linux::displays()?
                    .into_iter()
                    .map(|d| serde_json::json!({"id":d.id}))
                    .collect(),
            )
        } else if platform() == "win32" {
            self.win("list", serde_json::json!({})).await?
        } else {
            let output = self
                .run(self.mac_ddc_helper(), &["display".into(), "list".into()])
                .await?;
            Value::Array(parse_mac_displays(&output))
        };
        let matches = |monitor: &Value| {
            monitor["id"]
                .as_str()
                .is_some_and(|value| value.eq_ignore_ascii_case(id))
        };
        Ok(match &monitors {
            Value::Array(monitors) => monitors.iter().any(matches),
            Value::Object(_) => matches(&monitors),
            _ => false,
        })
    }
    pub async fn input(&self, id: &str, value: u16) -> Result<()> {
        self.input_with_protocol(id, value, crate::ddc::InputProtocol::Standard)
            .await
    }
    pub async fn input_with_protocol(
        &self,
        id: &str,
        value: u16,
        protocol: crate::ddc::InputProtocol,
    ) -> Result<()> {
        ensure!(
            protocol.supported(platform()),
            "当前系统暂不支持 input-alt，请选择标准输入控制；Mac 的兼容数值不能直接用于此系统"
        );
        if platform() == "linux" {
            return self.linux_input(id, value).await;
        }
        ensure!(
            !id.is_empty() && !id.contains(['\n', '\r', '\0']),
            "显示器标识无效"
        );
        if platform() == "win32" {
            self.win("set", serde_json::json!({"monitorId":id,"value":value}))
                .await?;
        } else {
            self.run(
                self.mac_ddc_helper(),
                &[
                    "display".into(),
                    id.into(),
                    "set".into(),
                    protocol.command().into(),
                    value.to_string(),
                ],
            )
            .await?;
        }
        Ok(())
    }
    pub async fn current_input(&self, id: &str) -> Result<Option<u16>> {
        self.current_input_with_protocol(id, crate::ddc::InputProtocol::Standard)
            .await
    }
    pub async fn current_input_with_protocol(
        &self,
        id: &str,
        protocol: crate::ddc::InputProtocol,
    ) -> Result<Option<u16>> {
        ensure!(
            protocol.supported(platform()),
            "当前系统暂不支持读取 input-alt"
        );
        if platform() == "linux" {
            return self.linux_current_input(id).await;
        }
        ensure!(
            !id.is_empty() && !id.contains(['\n', '\r', '\0']),
            "显示器标识无效"
        );
        if platform() == "win32" {
            let value = self.win("get", serde_json::json!({"monitorId":id})).await?;
            return Ok(value.as_u64().and_then(|v| u16::try_from(v).ok()));
        }
        ensure!(platform() == "darwin", "当前系统不支持 DDC");
        let output = tokio::time::timeout(
            Duration::from_millis(2500),
            self.run(
                self.mac_ddc_helper(),
                &[
                    "display".into(),
                    id.into(),
                    "get".into(),
                    protocol.command().into(),
                ],
            ),
        )
        .await
        .context("读取显示器输入源超时")??;
        Ok(parse_input(&output))
    }
    pub async fn input_diagnostics(&self) -> Result<Value> {
        ensure!(platform() == "darwin", "当前系统不支持此项键鼠诊断");
        let output = self.run(self.input_helper(), &["diagnose".into()]).await?;
        Ok(serde_json::from_str(&output)?)
    }
    pub async fn inject(&self, host: bool) -> Result<String> {
        #[cfg(all(target_os = "windows", not(test)))]
        {
            crate::pointer::inject_transfer_hotkey(host)?;
            return Ok("sent".into());
        }
        #[cfg(not(all(target_os = "windows", not(test))))]
        {
            let target = if host { "host" } else { "peer" };
            if platform() == "win32" {
                Ok(self.win(target, serde_json::json!({})).await?.to_string())
            } else {
                self.run(self.input_helper(), &[target.into()]).await
            }
        }
    }
    pub async fn point(&self, x: f64, y: f64) -> Result<()> {
        self.point_with_nudge(x, y, (0, 0)).await
    }
    pub async fn point_with_nudge(&self, x: f64, y: f64, nudge: (i32, i32)) -> Result<()> {
        ensure!(x.is_finite() && y.is_finite(), "坐标无效");
        #[cfg(all(target_os = "windows", not(test)))]
        {
            crate::pointer::set_cursor(crate::pointer::Point { x, y }, nudge)?;
            return Ok(());
        }
        #[cfg(all(target_os = "macos", not(test)))]
        {
            let _ = nudge;
            crate::pointer::mac::point(crate::pointer::Point { x, y })?;
            return Ok(());
        }
        #[cfg(not(any(
            all(target_os = "windows", not(test)),
            all(target_os = "macos", not(test))
        )))]
        {
            let _ = nudge;
            if platform() == "win32" {
                self.win(
                    "pointer",
                    serde_json::json!({"x":x.round() as i32,"y":y.round() as i32}),
                )
                .await?;
            } else {
                self.run(
                    self.input_helper(),
                    &["pointer".into(), x.to_string(), y.to_string()],
                )
                .await?;
            }
            Ok(())
        }
    }
    #[cfg(target_os = "macos")]
    pub(crate) fn return_cursor(
        &self,
        native_entry: bool,
    ) -> Result<Option<crate::pointer::Point>> {
        #[cfg(not(test))]
        {
            if native_entry {
                crate::pointer::mac::visible_cursor()
            } else {
                // The serialized poll has already established local ownership.
                // Do not depend on legacy cursor visibility for recovery (or
                // when another local application deliberately hides a cursor).
                crate::pointer::cursor().map(Some)
            }
        }
        #[cfg(test)]
        {
            let _ = native_entry;
            let mut samples = self.return_samples.lock().unwrap();
            Ok(if samples.len() > 1 {
                samples.pop_front().flatten()
            } else {
                samples.front().copied().flatten()
            })
        }
    }
    #[cfg(all(test, target_os = "macos"))]
    pub(crate) fn test_return_samples(&self, samples: Vec<Option<crate::pointer::Point>>) {
        *self.return_samples.lock().unwrap() = samples.into();
    }
    #[cfg(target_os = "macos")]
    pub(crate) async fn return_point(&self, point: crate::pointer::Point) -> Result<()> {
        #[cfg(not(test))]
        {
            crate::pointer::mac::point(point)
        }
        #[cfg(test)]
        {
            self.point(point.x, point.y).await
        }
    }
    pub async fn screens(&self) -> Result<Value> {
        if platform() == "win32" {
            self.win("screens", serde_json::json!({})).await
        } else {
            Ok(serde_json::from_str(
                &self.run(self.input_helper(), &["screens".into()]).await?,
            )?)
        }
    }
    pub async fn close(&self) {
        if let Some(mut h) = self.windows.lock().await.take() {
            let _ = h.child.kill().await;
        }
    }
}

fn native_output_detail(bytes: &[u8]) -> String {
    let text = String::from_utf8_lossy(bytes);
    let detail: String = text.trim().chars().take(700).collect();
    if detail.is_empty() {
        "未提供输出".into()
    } else {
        detail
    }
}

fn parse_mac_displays(output: &str) -> Vec<Value> {
    let regex = regex::Regex::new(r"(?m)^\[(\d+)\][ \t]*(.*?)\s*\(([A-Fa-f0-9-]{36})\)[ \t]*$")
        .expect("static display regex");
    regex
        .captures_iter(output)
        .map(|m| serde_json::json!({"id":&m[3],"identity":m[3].to_ascii_lowercase(),"name":m[2].trim(),"readable":false}))
        .collect()
}

fn parse_input(output: &str) -> Option<u16> {
    let value = output.trim();
    if value.is_empty() || !value.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    value.parse().ok()
}

#[cfg(all(not(test), target_os = "macos"))]
fn wake_display_native() -> Result<()> {
    use std::ffi::{c_char, c_void};

    type CFStringRef = *const c_void;
    type IOPMAssertionID = u32;
    const K_CF_STRING_ENCODING_UTF8: u32 = 0x0800_0100;
    const K_IOPM_USER_ACTIVE_LOCAL: u32 = 0;

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFStringCreateWithCString(
            alloc: *const c_void,
            c_str: *const c_char,
            encoding: u32,
        ) -> CFStringRef;
        fn CFRelease(cf: *const c_void);
    }

    #[link(name = "IOKit", kind = "framework")]
    extern "C" {
        fn IOPMAssertionDeclareUserActivity(
            assertion_name: CFStringRef,
            user_type: u32,
            assertion_id: *mut IOPMAssertionID,
        ) -> i32;
        fn IOPMAssertionRelease(assertion_id: IOPMAssertionID) -> i32;
    }

    let name = b"Deskflow DDC display pre-wake\0";
    unsafe {
        let cf_name =
            CFStringCreateWithCString(std::ptr::null(), name.as_ptr().cast(), K_CF_STRING_ENCODING_UTF8);
        ensure!(!cf_name.is_null(), "创建唤醒描述字符串失败");
        let mut assertion_id: IOPMAssertionID = 0;
        let ret = IOPMAssertionDeclareUserActivity(
            cf_name,
            K_IOPM_USER_ACTIVE_LOCAL,
            &mut assertion_id,
        );
        CFRelease(cf_name);
        ensure!(ret == 0, "macOS 唤醒显示输出失败（0x{ret:08x}）");
        if assertion_id != 0 {
            let _ = IOPMAssertionRelease(assertion_id);
        }
    }
    Ok(())
}

#[cfg(all(not(test), windows))]
fn wake_display_native() -> Result<()> {
    const ES_SYSTEM_REQUIRED: u32 = 0x0000_0001;
    const ES_DISPLAY_REQUIRED: u32 = 0x0000_0002;
    const INPUT_MOUSE: u32 = 0;
    const MOUSEEVENTF_MOVE: u32 = 0x0001;

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct MouseInput {
        dx: i32,
        dy: i32,
        mouse_data: u32,
        dw_flags: u32,
        time: u32,
        dw_extra_info: usize,
    }

    #[repr(C)]
    struct Input {
        r#type: u32,
        #[cfg(target_pointer_width = "64")]
        _pad: u32,
        mi: MouseInput,
        // Ensure union size matches Win32 INPUT (40 bytes on x64, 28 bytes on x86).
        _tail: [usize; 1],
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn SetThreadExecutionState(es_flags: u32) -> u32;
    }

    #[link(name = "user32")]
    extern "system" {
        fn SendInput(c_inputs: u32, p_inputs: *const std::ffi::c_void, cb_size: i32) -> u32;
    }

    unsafe {
        let prev = SetThreadExecutionState(ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED);
        ensure!(prev != 0, "Windows 唤醒显示输出失败");
        let input = Input {
            r#type: INPUT_MOUSE,
            #[cfg(target_pointer_width = "64")]
            _pad: 0,
            mi: MouseInput {
                dx: 0,
                dy: 0,
                mouse_data: 0,
                dw_flags: MOUSEEVENTF_MOVE,
                time: 0,
                dw_extra_info: 0,
            },
            _tail: [0],
        };
        let _ = SendInput(
            1,
            (&input as *const Input).cast(),
            std::mem::size_of::<Input>() as i32,
        );
    }
    Ok(())
}

#[cfg(all(not(test), not(any(target_os = "macos", windows))))]
fn wake_display_native() -> Result<()> {
    let _ = std::process::Command::new("xset")
        .args(["dpms", "force", "on"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn selected_protocol_controls_reads_writes_and_scans_without_inferring_from_values() {
        use std::os::unix::fs::PermissionsExt;
        let directory = tempfile::tempdir().unwrap();
        let bin = directory.path().join("native/bin");
        std::fs::create_dir_all(&bin).unwrap();
        let helper = Platform::new(directory.path().into()).mac_ddc_helper();
        let id = "12345678-1234-1234-1234-123456789ABC";
        std::fs::write(
            &helper,
            format!(
                r#"#!/bin/sh
echo "$*" >> "$0.calls"
if [ "$1 $2" = 'display list' ]; then echo '[1] LG ({id})'; exit 0; fi
if [ "$3 $4" = 'get input-alt' ]; then echo 208; exit 0; fi
if [ "$3 $4" = 'get input' ]; then echo 15; exit 0; fi
[ "$3" = set ]
"#
            ),
        )
        .unwrap();
        std::fs::set_permissions(&helper, std::fs::Permissions::from_mode(0o700)).unwrap();
        let platform = Platform::new(directory.path().into());
        platform.input(id, 208).await.unwrap();
        platform
            .input_with_protocol(id, 144, crate::ddc::InputProtocol::InputAlt)
            .await
            .unwrap();
        assert_eq!(platform.current_input(id).await.unwrap(), Some(15));
        let config = crate::model::Config {
            display_id: id.into(),
            ddc_protocol: crate::ddc::ProtocolChoice::InputAlt,
            ..Default::default()
        };
        let scanned = platform.list_for(&config).await.unwrap();
        assert_eq!(scanned[0]["currentInput"], 208);
        assert_eq!(scanned[0]["identity"], id.to_ascii_lowercase());
        let calls = std::fs::read_to_string(helper.with_extension("calls")).unwrap();
        assert!(calls.contains(&format!("display {id} set input 208")));
        assert!(calls.contains(&format!("display {id} set input-alt 144")));
        assert!(calls.ends_with(&format!("display {id} get input-alt\n")));
    }
    #[cfg(unix)]
    #[tokio::test]
    async fn native_failure_keeps_ddc_error_written_to_stdout() {
        use std::os::unix::fs::PermissionsExt;
        let directory = tempfile::tempdir().unwrap();
        let helper = directory.path().join("fake-ddc");
        std::fs::write(
            &helper,
            "#!/bin/sh\necho 'I2C communication failed'\nexit 2\n",
        )
        .unwrap();
        std::fs::set_permissions(&helper, std::fs::Permissions::from_mode(0o700)).unwrap();
        let platform = Platform::new(directory.path().into());
        let error = platform.run(helper, &[]).await.unwrap_err();
        assert!(error.to_string().contains("I2C communication failed"));
    }
    #[cfg(unix)]
    #[tokio::test]
    async fn silent_native_failure_keeps_tool_operation_and_exit_status() {
        use std::os::unix::fs::PermissionsExt;
        let directory = tempfile::tempdir().unwrap();
        let helper = directory.path().join("fake-ddc");
        std::fs::write(&helper, "#!/bin/sh\nprintf '  '\nprintf '  ' >&2\nexit 7\n").unwrap();
        std::fs::set_permissions(&helper, std::fs::Permissions::from_mode(0o700)).unwrap();
        let platform = Platform::new(directory.path().into());
        let args = ["display", "external", "set", "input", "17"].map(String::from);
        let error = platform.run(helper, &args).await.unwrap_err().to_string();
        assert!(error.contains("fake-ddc display external set input 17"));
        assert!(error.contains("退出状态=exit status: 7"));
        assert!(error.contains("stderr=未提供输出；stdout=未提供输出"));
    }
    #[cfg(unix)]
    #[tokio::test]
    async fn native_failure_keeps_both_output_streams() {
        use std::os::unix::fs::PermissionsExt;
        let directory = tempfile::tempdir().unwrap();
        let helper = directory.path().join("fake-ddc");
        std::fs::write(
            &helper,
            "#!/bin/sh\necho 'DDC bus unavailable'\necho 'helper failed' >&2\nexit 1\n",
        )
        .unwrap();
        std::fs::set_permissions(&helper, std::fs::Permissions::from_mode(0o700)).unwrap();
        let platform = Platform::new(directory.path().into());
        let error = platform.run(helper, &[]).await.unwrap_err().to_string();
        assert!(error.contains("stderr=helper failed；stdout=DDC bus unavailable"));
    }
    #[test]
    fn native_error_details_are_nonempty_lossy_and_bounded() {
        assert_eq!(native_output_detail(b" \n\t"), "未提供输出");
        assert!(native_output_detail(&[0xff]).contains('\u{fffd}'));
        assert_eq!(
            native_output_detail("错".repeat(701).as_bytes())
                .chars()
                .count(),
            700
        );
    }
    #[test]
    fn display_scan_keeps_names_and_ignores_diagnostic_lines() {
        let output = "DDC probe message\n[1] Lenovo T2224r (12345678-1234-1234-1234-123456789ABC)\n[2] Broken (not-a-uuid)\n";
        let monitors = parse_mac_displays(output);
        assert_eq!(monitors.len(), 1);
        assert_eq!(monitors[0]["name"], "Lenovo T2224r");
        assert_eq!(monitors[0]["readable"], false);
        assert!(monitors[0].get("currentInput").is_none());
    }
    #[test]
    fn input_read_rejects_errors_overflow_and_trailing_output() {
        assert_eq!(parse_input(" 17\n"), Some(17));
        for text in ["", "65536", "-1", "17\nerror", "0x11", "unavailable"] {
            assert_eq!(parse_input(text), None);
        }
    }
}
