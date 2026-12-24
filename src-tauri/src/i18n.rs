use std::sync::atomic::{AtomicBool, Ordering};

static IS_ENGLISH: AtomicBool = AtomicBool::new(false);

pub fn is_en() -> bool {
    IS_ENGLISH.load(Ordering::Acquire)
}

pub fn set_locale(locale: &str) {
    let en = locale.eq_ignore_ascii_case("en") || locale.to_ascii_lowercase().starts_with("en-");
    IS_ENGLISH.store(en, Ordering::Release);
}

/// Returns true when a raw OS locale identifier (e.g. "en-US", "ja-JP",
/// "zh-Hans-CN", "zh_CN.UTF-8") should use the English UI/tray copy.
/// Ambiguous POSIX fallbacks ("C", "POSIX", empty) return None.
fn parse_system_locale_is_en(raw: &str) -> Option<bool> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let primary = trimmed
        .split(['.', '@', '-', '_'])
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    if primary.is_empty() || primary == "c" || primary == "posix" {
        return None;
    }
    Some(primary != "zh")
}

#[cfg(target_os = "macos")]
fn detect_os_locale() -> Option<String> {
    use std::ffi::{c_char, c_void};

    type CFArrayRef = *const c_void;
    type CFStringRef = *const c_void;
    const K_CF_STRING_ENCODING_UTF8: u32 = 0x0800_0100;

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFLocaleCopyPreferredLanguages() -> CFArrayRef;
        fn CFArrayGetCount(the_array: CFArrayRef) -> isize;
        fn CFArrayGetValueAtIndex(the_array: CFArrayRef, idx: isize) -> *const c_void;
        fn CFStringGetCString(
            the_string: CFStringRef,
            buffer: *mut c_char,
            buffer_size: isize,
            encoding: u32,
        ) -> u8;
        fn CFRelease(cf: *const c_void);
    }

    unsafe {
        let langs = CFLocaleCopyPreferredLanguages();
        if langs.is_null() {
            return None;
        }
        let mut result = None;
        if CFArrayGetCount(langs) > 0 {
            let first = CFArrayGetValueAtIndex(langs, 0) as CFStringRef;
            if !first.is_null() {
                let mut buf = [0 as c_char; 128];
                if CFStringGetCString(first, buf.as_mut_ptr(), buf.len() as isize, K_CF_STRING_ENCODING_UTF8) != 0 {
                    if let Ok(s) = std::ffi::CStr::from_ptr(buf.as_ptr()).to_str() {
                        if !s.is_empty() {
                            result = Some(s.to_string());
                        }
                    }
                }
            }
        }
        CFRelease(langs);
        result
    }
}

#[cfg(target_os = "windows")]
fn detect_os_locale() -> Option<String> {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetUserDefaultLocaleName(lp_locale_name: *mut u16, cch_locale_name: i32) -> i32;
    }

    let mut buf = [0u16; 85];
    let len = unsafe { GetUserDefaultLocaleName(buf.as_mut_ptr(), buf.len() as i32) };
    if len > 1 {
        let slice = &buf[..(len as usize - 1)];
        let name = String::from_utf16_lossy(slice);
        if !name.trim().is_empty() {
            return Some(name);
        }
    }
    None
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn detect_os_locale() -> Option<String> {
    None
}

fn detect_env_locale() -> Option<String> {
    for key in ["LC_ALL", "LC_MESSAGES", "LANG"] {
        if let Ok(val) = std::env::var(key) {
            if !val.trim().is_empty() {
                return Some(val);
            }
        }
    }
    None
}

/// Initialize the backend locale from the OS preferred language before the tray
/// menu is built. The frontend may override this later once user preferences load.
pub fn init_system_locale() {
    let detected = detect_os_locale().or_else(detect_env_locale);
    if let Some(en) = detected.as_deref().and_then(parse_system_locale_is_en) {
        IS_ENGLISH.store(en, Ordering::Release);
    }
}

#[inline]
pub fn pick<'a>(zh: &'a str, en: &'a str) -> &'a str {
    if is_en() {
        en
    } else {
        zh
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn switches_between_chinese_and_english() {
        set_locale("zh-CN");
        assert!(!is_en());
        assert_eq!(pick("中文", "English"), "中文");
        set_locale("en");
        assert!(is_en());
        assert_eq!(pick("中文", "English"), "English");
        set_locale("zh-CN");
    }

    #[test]
    fn parses_system_locale_identifiers() {
        assert_eq!(parse_system_locale_is_en("zh-Hans-CN"), Some(false));
        assert_eq!(parse_system_locale_is_en("zh_CN.UTF-8"), Some(false));
        assert_eq!(parse_system_locale_is_en("zh-TW"), Some(false));
        assert_eq!(parse_system_locale_is_en("en-US"), Some(true));
        assert_eq!(parse_system_locale_is_en("en_GB.UTF-8"), Some(true));
        assert_eq!(parse_system_locale_is_en("ja-JP"), Some(true));
        assert_eq!(parse_system_locale_is_en("de_DE@euro"), Some(true));
        assert_eq!(parse_system_locale_is_en("C"), None);
        assert_eq!(parse_system_locale_is_en("POSIX"), None);
        assert_eq!(parse_system_locale_is_en(""), None);
    }
}
