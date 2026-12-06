//! Android share target: text shared from another app ("Share → Waraqa") becomes a new note.
//!
//! MainActivity turns the share intent into a `com.waraqa.app://share?text=…` deep link, which the
//! deep-link plugin hands to `lib.rs`. The text waits here until the page takes it, so a share that
//! starts the app isn't lost before the page is ready to listen.

use std::sync::Mutex;

use tauri::State;
use tauri_plugin_http::reqwest::Url;

#[derive(Default)]
pub struct Shared(Mutex<Vec<String>>);

/// The shared text of a share link; None for any other link (the sign-in redirect).
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
pub fn shared_text(url: &Url) -> Option<String> {
    if url.scheme() != "com.waraqa.app" || url.host_str() != Some("share") {
        return None;
    }

    url.query_pairs()
        .find(|(key, _)| key == "text")
        .map(|(_, text)| text.into_owned())
        .filter(|text| !text.trim().is_empty())
}

/// Keeps the text for the page and tells it (`share:text`) in case it is already running.
#[cfg(target_os = "android")]
pub fn receive(app: &tauri::AppHandle, text: String) {
    use tauri::{Emitter, Manager};

    if let Ok(mut queue) = app.state::<Shared>().0.lock() {
        queue.push(text);
    }

    let _ = app.emit("share:text", ());
}

/// Every text shared since the last call (usually zero or one).
#[tauri::command]
pub fn take_shared_text(shared: State<Shared>) -> Vec<String> {
    shared
        .0
        .lock()
        .map(|mut queue| std::mem::take(&mut *queue))
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_text_of_a_share_link_only() {
        let share = Url::parse("com.waraqa.app://share?text=milk%0Abread%20%D8%AE%D8%A8%D8%B2").unwrap();

        assert_eq!(shared_text(&share).as_deref(), Some("milk\nbread خبز"));

        let sign_in = Url::parse("com.waraqa.app:/oauth2redirect?code=abc&state=x").unwrap();

        assert_eq!(shared_text(&sign_in), None);

        let empty = Url::parse("com.waraqa.app://share?text=%20").unwrap();

        assert_eq!(shared_text(&empty), None);
    }
}
