#[cfg(desktop)]
mod auth;
mod migrations;
mod reminders;
#[cfg(desktop)]
mod windows;

/// Passed by the autostart entry, so a login start stays in the tray instead of opening the manager.
#[cfg(desktop)]
const AUTOSTART_ARG: &str = "--autostart";

#[tauri::command]
fn quit(app: tauri::AppHandle) {
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        // single-instance must be the first plugin.
        builder = builder
            .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
                windows::show_manager(app)
            }))
            .plugin(tauri_plugin_opener::init())
            .plugin(tauri_plugin_global_shortcut::Builder::new().build())
            .plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                Some(vec![AUTOSTART_ARG]),
            ))
            .manage(auth::Auth::default());
    }

    builder
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_http::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations(migrations::DB_URL, migrations::all())
                .build(),
        )
        .manage(reminders::Schedule::default())
        .invoke_handler(tauri::generate_handler![
            quit,
            reminders::set_reminders,
            #[cfg(desktop)]
            windows::open_note,
            #[cfg(desktop)]
            windows::close_notes,
            #[cfg(desktop)]
            windows::hide_notes,
            #[cfg(desktop)]
            windows::any_note_shown,
            #[cfg(desktop)]
            windows::bring_notes_to_front,
            #[cfg(desktop)]
            windows::cascade_notes,
            #[cfg(desktop)]
            auth::auth_sign_in,
            #[cfg(desktop)]
            auth::auth_token,
            #[cfg(desktop)]
            auth::auth_sign_out,
            #[cfg(desktop)]
            auth::auth_signed_in,
        ])
        .setup(|app| {
            reminders::start(app.handle().clone());

            #[cfg(desktop)]
            auth::init_store();

            #[cfg(desktop)]
            if !std::env::args().any(|a| a == AUTOSTART_ARG) {
                windows::show_manager(app.handle());
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the manager hides it to the tray: its page runs the desktop controller.
            if let tauri::WindowEvent::CloseRequested { api, .. } = event
                && window.label() == "main"
            {
                api.prevent_close();

                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
