mod auth;
#[cfg(any(test, target_os = "android"))]
mod background;
mod crypto;
mod migrations;
mod reminders;
mod share;
#[cfg(desktop)]
mod snap;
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
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init());

    #[cfg(desktop)]
    {
        // single-instance must be the first plugin.
        builder = builder
            .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
                windows::show_manager(app)
            }))
            .plugin(tauri_plugin_global_shortcut::Builder::new().build())
            // Quick capture: a new note from the clipboard's text (read only, main window only).
            .plugin(tauri_plugin_clipboard_manager::init())
            .plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                Some(vec![AUTOSTART_ARG]),
            ));
    }

    #[cfg(target_os = "android")]
    {
        builder = builder.plugin(tauri_plugin_deep_link::init());
    }

    builder
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init())
        .manage(auth::Auth::default())
        .manage(crypto::Keys::default())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations(migrations::DB_URL, migrations::all())
                .build(),
        )
        .manage(reminders::Schedule::default())
        .manage(share::Shared::default())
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
            windows::search_web,
            #[cfg(desktop)]
            windows::note_focused,
            #[cfg(desktop)]
            windows::bring_notes_to_front,
            #[cfg(desktop)]
            windows::cascade_notes,
            auth::auth_sign_in,
            auth::auth_token,
            auth::auth_sign_out,
            auth::auth_signed_in,
            crypto::crypto_wrap,
            crypto::crypto_status,
            crypto::crypto_unlock,
            crypto::crypto_encrypt,
            crypto::crypto_decrypt,
            crypto::crypto_forget,
            share::take_incoming,
        ])
        .setup(|app| {
            reminders::start(app.handle().clone());

            auth::init_store();

            #[cfg(target_os = "android")]
            {
                use tauri::Manager;
                use tauri_plugin_deep_link::DeepLinkExt;

                let handle = app.handle().clone();

                app.deep_link().on_open_url(move |event| {
                    for url in event.urls() {
                        match share::incoming(&url) {
                            Some(request) => share::receive(&handle, request),
                            None => auth::deep_link(&handle.state::<auth::Auth>(), url),
                        }
                    }
                });
            }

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
