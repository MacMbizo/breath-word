// FR-107 — Windows scheduled toasts. The live test talks to the real notification service, so it
// only runs on request: `cargo test --test notifications -- --ignored`. It clears the reminders
// this PC holds for the app; opening the app schedules them again.

use breath_and_word_desktop::notifications::to_windows_ticks;

#[test]
fn converts_epoch_milliseconds_to_windows_ticks() {
    assert_eq!(to_windows_ticks(0), 116_444_736_000_000_000);
    // 2026-12-03T00:00:00Z
    assert_eq!(to_windows_ticks(1_796_256_000_000), 134_407_296_000_000_000);
}

#[cfg(windows)]
#[test]
#[ignore = "uses the real Windows notification service"]
fn windows_holds_exactly_the_planned_reminders() {
    use breath_and_word_desktop::notifications::{delivered_count, permission, replace_all, scheduled_count, PlannedToast};
    use std::time::{SystemTime, UNIX_EPOCH};

    let now_ms = || SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_millis() as i64;
    let now = now_ms();
    let toast = |days: i64| PlannedToast {
        title: "Today’s promise · Isaiah 41:10".into(),
        body: "Words with “quotes”, <angles> & an ampersand.".into(),
        at: now + days * 86_400_000,
    };
    assert_eq!(permission().unwrap(), "granted");
    replace_all(&[toast(1), toast(2), toast(3)]).unwrap();
    assert_eq!(scheduled_count().unwrap(), 3);
    replace_all(&[toast(1)]).unwrap();
    assert_eq!(scheduled_count().unwrap(), 1);
    replace_all(&[]).unwrap();
    assert_eq!(scheduled_count().unwrap(), 0);

    // And one is really shown (dismiss it when it appears).
    let before = delivered_count().unwrap();
    replace_all(&[PlannedToast { at: now_ms() + 8_000, ..toast(0) }]).unwrap();
    std::thread::sleep(std::time::Duration::from_secs(14));
    assert_eq!(delivered_count().unwrap(), before + 1);
}
