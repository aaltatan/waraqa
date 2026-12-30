//! Links into the Android app from outside it: text or a picture shared from another app
//! ("Share → Waraqa") becomes a new note, the home-screen widget (NotesWidget.kt) opens a note or adds one, and the
//! app icon's touch-and-hold commands add a note, find one or list the reminders.
//!
//! MainActivity turns the share intent into a `com.waraqa.app://share?text=…` deep link, with
//! `image=<content address>` for a picture; the widget sends `com.waraqa.app://note?id=…` and `com.waraqa.app://new`, and the icon's commands
//! `com.waraqa.app://new`, `://find` and `://reminders`. The deep-link plugin hands them to
//! `lib.rs`. Each waits here until the page takes it, so a link that starts the app isn't lost
//! before the page is ready to listen.

use std::sync::Mutex;

use serde::Serialize;
use tauri::State;
use tauri_plugin_http::reqwest::Url;

/// What a link asks the page to do.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Incoming {
    /// A new note with this text (a share).
    Text { text: String },
    /// A new note with the picture at this `content://` address, and the text that came with it.
    Image { uri: String, text: String },
    /// A new empty note in the group open in the app (the widget's +, the icon's New note).
    New,
    /// Open the note search (the icon's Find a note).
    Find,
    /// Open the reminders list (the icon's Reminders).
    Reminders,
    /// Open this note in the editor (a widget card).
    Open { id: String },
}

#[derive(Default)]
pub struct Shared(Mutex<Vec<Incoming>>);

/// What a link asks for; None for any other link (the sign-in redirect).
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
pub fn incoming(url: &Url) -> Option<Incoming> {
    if url.scheme() != "com.waraqa.app" {
        return None;
    }

    let param = |name: &str| {
        url.query_pairs()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.into_owned())
            .filter(|value| !value.trim().is_empty())
    };

    match url.host_str()? {
        "share" => match param("image") {
            // Web pages can open these links too: never a path or file:// address, which could name
            // the app's own files.
            Some(uri) => uri
                .starts_with("content://")
                .then(|| Incoming::Image { uri, text: param("text").unwrap_or_default() }),
            None => param("text").map(|text| Incoming::Text { text }),
        },
        "new" => Some(Incoming::New),
        "find" => Some(Incoming::Find),
        "reminders" => Some(Incoming::Reminders),
        "note" => param("id").map(|id| Incoming::Open { id }),
        _ => None,
    }
}

/// Keeps the request for the page and tells it (`share:incoming`) in case it is already running.
#[cfg(target_os = "android")]
pub fn receive(app: &tauri::AppHandle, request: Incoming) {
    use tauri::{Emitter, Manager};

    if let Ok(mut queue) = app.state::<Shared>().0.lock() {
        queue.push(request);
    }

    let _ = app.emit("share:incoming", ());
}

/// The link that started the app (a widget tap or a share while the app wasn't running). The
/// deep-link plugin reads it before anyone listens, so it never arrives as an event (only later
/// links do); the page's first take asks the plugin for it instead.
#[cfg(target_os = "android")]
fn launch_link(app: &tauri::AppHandle, shared: &Shared) {
    use std::sync::atomic::{AtomicBool, Ordering};
    use tauri_plugin_deep_link::DeepLinkExt;

    static READ: AtomicBool = AtomicBool::new(false);

    if READ.swap(true, Ordering::SeqCst) {
        return;
    }

    let Ok(Some(urls)) = app.deep_link().get_current() else {
        return;
    };

    if let Ok(mut queue) = shared.0.lock() {
        for request in urls.iter().filter_map(incoming) {
            // A link that came in as an event before the page's first take is already queued.
            if !queue.contains(&request) {
                queue.push(request);
            }
        }
    }
}

/// Every request since the last call (usually zero or one).
#[tauri::command]
pub fn take_incoming(
    #[cfg_attr(not(target_os = "android"), allow(unused_variables))] app: tauri::AppHandle,
    shared: State<Shared>,
) -> Vec<Incoming> {
    #[cfg(target_os = "android")]
    launch_link(&app, &shared);

    shared
        .0
        .lock()
        .map(|mut queue| std::mem::take(&mut *queue))
        .unwrap_or_default()
}

/// More than any photo; keeps a wrong file from filling the phone's memory.
#[cfg(target_os = "android")]
const MAX_PICTURE: u64 = 50 * 1024 * 1024;

/// The bytes of a picture shared from another app (`Incoming::Image`).
#[cfg(target_os = "android")]
#[tauri::command]
pub async fn read_shared_image(app: tauri::AppHandle, uri: String) -> Result<tauri::ipc::Response, String> {
    use std::io::Read;
    use tauri_plugin_fs::{FilePath, FsExt, OpenOptions};

    let url = Url::parse(&uri).map_err(|e| e.to_string())?;

    if url.scheme() != "content" {
        return Err("not a content address".into());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut options = OpenOptions::new();

        options.read(true);

        let file = app.fs().open(FilePath::Url(url), options).map_err(|e| e.to_string())?;

        let mut bytes = Vec::new();

        file.take(MAX_PICTURE + 1).read_to_end(&mut bytes).map_err(|e| e.to_string())?;

        if bytes.len() as u64 > MAX_PICTURE {
            return Err("picture too large".into());
        }

        Ok(tauri::ipc::Response::new(bytes))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(link: &str) -> Option<Incoming> {
        incoming(&Url::parse(link).unwrap())
    }

    #[test]
    fn reads_known_links_only() {
        assert_eq!(
            read("com.waraqa.app://share?text=milk%0Abread%20%D8%AE%D8%A8%D8%B2"),
            Some(Incoming::Text { text: "milk\nbread خبز".into() })
        );

        assert_eq!(read("com.waraqa.app://share?text=%20"), None);

        assert_eq!(read("com.waraqa.app://new"), Some(Incoming::New));

        assert_eq!(read("com.waraqa.app://find"), Some(Incoming::Find));

        assert_eq!(read("com.waraqa.app://reminders"), Some(Incoming::Reminders));

        assert_eq!(read("com.waraqa.app://note?id=abc"), Some(Incoming::Open { id: "abc".into() }));

        assert_eq!(read("com.waraqa.app://note"), None);

        assert_eq!(read("com.waraqa.app:/oauth2redirect?code=abc&state=x"), None);
    }

    #[test]
    fn reads_shared_pictures_by_content_address_only() {
        assert_eq!(
            read("com.waraqa.app://share?image=content%3A%2F%2Fmedia%2F1&text=milk"),
            Some(Incoming::Image { uri: "content://media/1".into(), text: "milk".into() })
        );

        assert_eq!(
            read("com.waraqa.app://share?image=content%3A%2F%2Fmedia%2F1"),
            Some(Incoming::Image { uri: "content://media/1".into(), text: String::new() })
        );

        assert_eq!(read("com.waraqa.app://share?image=file%3A%2F%2F%2Fdata%2Fnotes.db"), None);

        assert_eq!(read("com.waraqa.app://share?image=%2Fdata%2Fnotes.db"), None);
    }

    #[test]
    fn serializes_for_the_page() {
        let json = serde_json::to_string(&Incoming::Open { id: "abc".into() }).unwrap();

        assert_eq!(json, r#"{"kind":"open","id":"abc"}"#);
    }
}

/// Opens Android's share sheet with a note's text (note menu → Share…), so it can go to any app.
#[cfg(target_os = "android")]
#[tauri::command]
pub fn share_text(webview: tauri::Webview, title: String, text: String) -> Result<(), String> {
    webview
        .with_webview(move |platform| {
            platform.jni_handle().exec(move |env, activity, _| {
                if let Err(e) = send_intent(env, activity, &title, &text) {
                    log::error!("share failed: {e}");
                }
            });
        })
        .map_err(|e| e.to_string())
}

/// `startActivity(Intent.createChooser(Intent(ACTION_SEND) with the text, null))`.
#[cfg(target_os = "android")]
fn send_intent(
    env: &mut jni::JNIEnv,
    activity: &jni::objects::JObject,
    title: &str,
    text: &str,
) -> jni::errors::Result<()> {
    use jni::objects::{JObject, JValue};

    let action = env.new_string("android.intent.action.SEND")?;

    let intent = env.new_object("android/content/Intent", "(Ljava/lang/String;)V", &[JValue::Object(&action)])?;

    let mime = env.new_string("text/plain")?;

    env.call_method(
        &intent,
        "setType",
        "(Ljava/lang/String;)Landroid/content/Intent;",
        &[JValue::Object(&mime)],
    )?;

    for (key, value) in [("android.intent.extra.SUBJECT", title), ("android.intent.extra.TEXT", text)] {
        let key = env.new_string(key)?;

        let value = env.new_string(value)?;

        env.call_method(
            &intent,
            "putExtra",
            "(Ljava/lang/String;Ljava/lang/String;)Landroid/content/Intent;",
            &[JValue::Object(&key), JValue::Object(&value)],
        )?;
    }

    let chooser = env
        .call_static_method(
            "android/content/Intent",
            "createChooser",
            "(Landroid/content/Intent;Ljava/lang/CharSequence;)Landroid/content/Intent;",
            &[JValue::Object(&intent), JValue::Object(&JObject::null())],
        )?
        .l()?;

    env.call_method(
        activity,
        "startActivity",
        "(Landroid/content/Intent;)V",
        &[JValue::Object(&chooser)],
    )?;

    Ok(())
}
