//! FR-107 / FR-304 / FR-505 — local reminders as Windows scheduled toasts.
//!
//! Windows keeps and shows a scheduled toast itself, so a reminder arrives while the app is closed.
//! (`tauri-plugin-notification` can only schedule on mobile.) Other desktop systems report
//! `unsupported` until they have an implementation.

use serde::Deserialize;

/// One reminder to show at `at` (epoch milliseconds), planned by `packages/core`.
#[derive(Debug, Clone, Deserialize)]
pub struct PlannedToast {
    pub title: String,
    pub body: String,
    pub at: i64,
}

/// 100 ns ticks between 1601-01-01 (Windows) and 1970-01-01 (Unix).
const WINDOWS_EPOCH_OFFSET_TICKS: i64 = 116_444_736_000_000_000;

/// Epoch milliseconds as the ticks `Windows.Foundation.DateTime` counts.
pub fn to_windows_ticks(epoch_ms: i64) -> i64 {
    epoch_ms * 10_000 + WINDOWS_EPOCH_OFFSET_TICKS
}

#[cfg(windows)]
mod platform {
    use windows::core::{h, HSTRING, PCWSTR};
    use windows::Data::Xml::Dom::XmlDocument;
    use windows::Foundation::DateTime;
    use windows::Win32::System::Registry::{RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ};
    use windows::UI::Notifications::{
        NotificationSetting, ScheduledToastNotification, ToastNotification,
        ToastNotificationManager, ToastNotifier, ToastTemplateType,
    };

    use super::{to_windows_ticks, PlannedToast};

    /// The bundle identifier: the future installer registers its shortcut under the same id.
    const APP_ID: &str = "app.breathandword.desktop";

    /// Windows shows toasts only for an app id it knows. Until there is an installer, the per-user
    /// registry entry is what makes ours known (and names the app on the toast).
    fn register_app_id() -> windows::core::Result<()> {
        set_app_value(h!("DisplayName"), "Breath & Word")
    }

    /// The picture Windows shows beside our reminders.
    pub fn set_icon(path: &std::path::Path) -> windows::core::Result<()> {
        set_app_value(h!("IconUri"), &path.to_string_lossy())
    }

    fn set_app_value(name: &HSTRING, value: &str) -> windows::core::Result<()> {
        let key = HSTRING::from(format!("Software\\Classes\\AppUserModelId\\{APP_ID}"));
        let value: Vec<u16> = value.encode_utf16().chain([0]).collect();
        unsafe {
            RegSetKeyValueW(
                HKEY_CURRENT_USER,
                PCWSTR(key.as_ptr()),
                name,
                REG_SZ.0,
                Some(value.as_ptr().cast()),
                (value.len() * 2) as u32,
            )
            .ok()
        }
    }

    fn notifier() -> windows::core::Result<ToastNotifier> {
        register_app_id()?;
        ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_ID))
    }

    pub fn permission() -> windows::core::Result<&'static str> {
        // Windows has no setting to read for an app that has never shown a toast; it allows them.
        Ok(match notifier()?.Setting() {
            Ok(NotificationSetting::Enabled) | Err(_) => "granted",
            Ok(_) => "denied",
        })
    }

    /// Text goes in as XML nodes, so Scripture with `&` or quotes needs no escaping.
    fn toast_xml(toast: &PlannedToast) -> windows::core::Result<XmlDocument> {
        let xml = ToastNotificationManager::GetTemplateContent(ToastTemplateType::ToastText02)?;
        let lines = xml.GetElementsByTagName(h!("text"))?;
        for (index, text) in [&toast.title, &toast.body].into_iter().enumerate() {
            let node = xml.CreateTextNode(&HSTRING::from(text))?;
            lines.Item(index as u32)?.AppendChild(&node)?;
        }
        Ok(xml)
    }

    /// Windows drops the first scheduled toast of an app it has never shown anything for (found on
    /// Windows 11, 2026-12-03). One silent toast, removed at once, makes the app known; until then
    /// `Setting` has nothing to read and fails.
    fn introduce(notifier: &ToastNotifier) -> windows::core::Result<()> {
        if notifier.Setting().is_ok() {
            return Ok(());
        }
        let xml = toast_xml(&PlannedToast {
            title: "Breath & Word".into(),
            body: "Reminders are on.".into(),
            at: 0,
        })?;
        let toast = ToastNotification::CreateToastNotification(&xml)?;
        toast.SetSuppressPopup(true)?;
        notifier.Show(&toast)?;
        // Windows files the toast a moment after `Show` returns.
        std::thread::sleep(std::time::Duration::from_secs(1));
        ToastNotificationManager::History()?.ClearWithId(&HSTRING::from(APP_ID))
    }

    pub fn replace_all(planned: &[PlannedToast]) -> windows::core::Result<()> {
        let notifier = notifier()?;
        for old in notifier.GetScheduledToastNotifications()? {
            notifier.RemoveFromSchedule(&old)?;
        }
        if !planned.is_empty() {
            introduce(&notifier)?;
        }
        for toast in planned {
            let at = DateTime { UniversalTime: to_windows_ticks(toast.at) };
            let scheduled =
                ScheduledToastNotification::CreateScheduledToastNotification(&toast_xml(toast)?, at)?;
            notifier.AddToSchedule(&scheduled)?;
        }
        Ok(())
    }

    /// How many of our reminders Windows has shown and still lists.
    pub fn delivered_count() -> windows::core::Result<u32> {
        ToastNotificationManager::History()?
            .GetHistoryWithId(&HSTRING::from(APP_ID))?
            .Size()
    }

    /// How many reminders Windows is holding for us.
    pub fn scheduled_count() -> windows::core::Result<u32> {
        notifier()?.GetScheduledToastNotifications()?.Size()
    }
}

#[cfg(windows)]
pub use platform::{delivered_count, permission, replace_all, scheduled_count, set_icon};
