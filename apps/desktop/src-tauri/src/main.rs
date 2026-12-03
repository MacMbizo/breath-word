// B3 §4.1 / §4.5 — the Tauri v2 desktop shell entry point.
//
// Wires the app-managed read-only `ContentDb` and exposes the `query_content_db` command
// family to the WebView. The Vite + React 19 frontend (`apps/desktop/src`, Dockview
// workspace) is the Phase-1 desktop UI milestone; this shell is the Gate-1 Spike 2 harness.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::Mutex;

use tauri::image::Image;
use tauri::{Manager, Theme, Window, WindowEvent};

use breath_and_word_desktop::commands::{ContentDbState, LocalDeviceState, UserDataState};
use breath_and_word_desktop::commands;
use breath_and_word_desktop::{ContentDb, DeviceDb};

const ICON_DAY: Image<'_> = tauri::include_image!("icons/icon-day.png");
const ICON_NIGHT: Image<'_> = tauri::include_image!("icons/icon-night.png");

/// The open window's title-bar and taskbar icon follows Windows' light or dark mode. The Start menu
/// and desktop icons are the program's own and stay as they are.
fn show_icon_for(window: &Window, theme: Theme) {
    let icon = if theme == Theme::Dark { ICON_NIGHT } else { ICON_DAY };
    // Only decoration: a window that refuses it keeps the program's icon.
    let _ = window.set_icon(icon);

    // Tauri sets only the small (title bar) icon; the taskbar asks for the big one. It shares the
    // small one's handle, which lives until the next `set_icon`, and then both change together.
    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        use windows::Win32::Foundation::{LPARAM, WPARAM};
        use windows::Win32::UI::WindowsAndMessaging::{
            SendMessageW, ICON_BIG, ICON_SMALL, WM_GETICON, WM_SETICON,
        };
        unsafe {
            let small = SendMessageW(hwnd, WM_GETICON, Some(WPARAM(ICON_SMALL as usize)), None);
            SendMessageW(hwnd, WM_SETICON, Some(WPARAM(ICON_BIG as usize)), Some(LPARAM(small.0)));
        }
    }
}

fn main() {
    let content_db = ContentDb::open_memory().expect("open in-memory content DB");

    tauri::Builder::default()
        .manage(ContentDbState(Mutex::new(content_db)))
        .setup(|app| {
            // The two writable device DBs live in the OS app-data dir (B4 §4.3/§4.4). They are
            // opened here; the schema DDL is applied by the WebView adapters on first boot.
            let dir = app.path().app_local_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let local_device = DeviceDb::open(&dir.join("local_device.sqlite"))?;
            let user_data = DeviceDb::open(&dir.join("user_data.sqlite"))?;
            app.manage(LocalDeviceState(Mutex::new(local_device)));
            app.manage(UserDataState(Mutex::new(user_data)));

            if let Some(webview) = app.get_webview_window("main") {
                let window = webview.as_ref().window();
                show_icon_for(&window, window.theme().unwrap_or(Theme::Light));
            }
            // Reminders carry the app's icon, which Windows reads from a file.
            #[cfg(windows)]
            {
                let icon = dir.join("notification-icon.png");
                std::fs::write(&icon, include_bytes!("../icons/icon-day.png"))?;
                breath_and_word_desktop::notifications::set_icon(&icon)?;
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::ThemeChanged(theme) = event {
                show_icon_for(window, *theme);
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::attach_content_pack,
            commands::detach_content_pack,
            commands::list_attached_packs,
            commands::check_content_pack_integrity,
            commands::query_content_db,
            commands::run_content_query,
            commands::resolve_pack_paths,
            commands::pack_file_size,
            commands::pack_remove_file,
            commands::pack_rename,
            commands::pack_gunzip,
            commands::pack_sha256,
            commands::pack_available_disk_space,
            commands::pack_read_file,
            commands::pack_create_file,
            commands::pack_append_bytes,
            commands::local_device_execute,
            commands::local_device_query,
            commands::local_device_execute_batch,
            commands::user_data_execute,
            commands::user_data_query,
            commands::user_data_execute_batch,
            commands::user_data_begin,
            commands::user_data_commit,
            commands::user_data_rollback,
            commands::notifications_permission,
            commands::notifications_replace_all,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Breath & Word desktop");
}
