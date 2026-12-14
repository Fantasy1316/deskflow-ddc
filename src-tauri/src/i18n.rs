use std::sync::atomic::{AtomicBool, Ordering};

static IS_ENGLISH: AtomicBool = AtomicBool::new(false);

pub fn is_en() -> bool {
    IS_ENGLISH.load(Ordering::Acquire)
}

pub fn set_locale(locale: &str) {
    let en = locale.eq_ignore_ascii_case("en") || locale.to_ascii_lowercase().starts_with("en-");
    IS_ENGLISH.store(en, Ordering::Release);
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
}
