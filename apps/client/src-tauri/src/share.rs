//! Links into the Android app from outside it: text shared from another app ("Share → Waraqa")
//! becomes a new note, and the home-screen widget (NotesWidget.kt) opens a note or adds one.
//!
//! MainActivity turns the share intent into a `com.waraqa.app://share?text=…` deep link; the widget
//! sends `com.waraqa.app://note?id=…` and `com.waraqa.app://new`. The deep-link plugin hands them to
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
    /// A new empty note in the group open in the app (the widget's +).
    New,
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
        "share" => param("text").map(|text| Incoming::Text { text }),
        "new" => Some(Incoming::New),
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

/// Every request since the last call (usually zero or one).
#[tauri::command]
pub fn take_incoming(shared: State<Shared>) -> Vec<Incoming> {
    shared
        .0
        .lock()
        .map(|mut queue| std::mem::take(&mut *queue))
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(link: &str) -> Option<Incoming> {
        incoming(&Url::parse(link).unwrap())
    }

    #[test]
    fn reads_share_and_widget_links_only() {
        assert_eq!(
            read("com.waraqa.app://share?text=milk%0Abread%20%D8%AE%D8%A8%D8%B2"),
            Some(Incoming::Text { text: "milk\nbread خبز".into() })
        );

        assert_eq!(read("com.waraqa.app://share?text=%20"), None);

        assert_eq!(read("com.waraqa.app://new"), Some(Incoming::New));

        assert_eq!(read("com.waraqa.app://note?id=abc"), Some(Incoming::Open { id: "abc".into() }));

        assert_eq!(read("com.waraqa.app://note"), None);

        assert_eq!(read("com.waraqa.app:/oauth2redirect?code=abc&state=x"), None);
    }

    #[test]
    fn serializes_for_the_page() {
        let json = serde_json::to_string(&Incoming::Open { id: "abc".into() }).unwrap();

        assert_eq!(json, r#"{"kind":"open","id":"abc"}"#);
    }
}
