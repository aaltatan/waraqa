mod auth;
#[cfg(any(test, target_os = "android"))]
mod background;
mod crypto;
mod drive;
#[cfg(desktop)]
mod jumplist;
mod migrations;
mod reminders;
mod share;
#[cfg(desktop)]
mod snap;
#[cfg(desktop)]
mod spelling;
#[cfg(desktop)]
mod windows;

/// Passed by the autostart entry, so a login start stays in the tray instead of opening the manager.
#[cfg(desktop)]
const AUTOSTART_ARG: &str = "--autostart";

/// The app's configuration and page files. In one place, as they are built into the library here.
fn context() -> tauri::Context {
    tauri::generate_context!()
}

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
            .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
                // A jump list task (New note, Find a note) on the copy already running.
                match jumplist::action(&args) {
                    Some(action) => {
                        use tauri::Emitter;

                        let _ = app.emit("jump", action);
                    }
                    None => windows::show_manager(app),
                }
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
        .plugin(tauri_plugin_opener::init())
        .manage(auth::Auth::default())
        .manage(crypto::Keys::default())
        .manage(drive::Drive::default())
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
            windows::share_to,
            #[cfg(desktop)]
            spelling::spell_suggest,
            #[cfg(desktop)]
            windows::open_rename,
            #[cfg(desktop)]
            windows::open_fill,
            #[cfg(desktop)]
            windows::show_info,
            #[cfg(desktop)]
            windows::note_focused,
            #[cfg(desktop)]
            windows::bring_notes_to_front,
            #[cfg(desktop)]
            windows::focus_next_note,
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
            drive::drive_fetch,
            share::take_incoming,
            #[cfg(desktop)]
            jumplist::take_launch,
            #[cfg(desktop)]
            jumplist::set_jump_list,
            #[cfg(target_os = "android")]
            share::share_text,
            #[cfg(target_os = "android")]
            background::sync_begin,
            #[cfg(target_os = "android")]
            background::sync_end,
            #[cfg(target_os = "android")]
            share::read_shared_image,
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
            {
                use tauri::Manager;

                let args: Vec<String> = std::env::args().collect();

                // Started from a jump list task: the page runs it once it's ready (take_launch).
                app.manage(jumplist::Launch(std::sync::Mutex::new(jumplist::action(&args))));

                if !args.iter().any(|a| a == AUTOSTART_ARG) {
                    windows::show_manager(app.handle());
                }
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
        .run(context())
        .expect("error while running tauri application");
}
