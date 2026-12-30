//! Frameless note windows (label `note-<id>`) and the desktop-wide actions on them.

use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

#[derive(serde::Deserialize)]
pub struct Geometry {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    always_on_top: bool,
    rolled_up: bool,
    minimized: bool,
}

/// Title bar height in logical px; must match TITLE_H in src/app/note/NoteWindow.tsx.
const TITLE_H: f64 = 32.0;

/// Transparent margin (logical px) around the note for its drop shadow; must match SHADOW in
/// NoteWindow.tsx. Saved geometry is the note itself, so the window is this much bigger all round.
pub const SHADOW: f64 = 8.0;

/// The smallest note (logical px), without its shadow margin.
pub const MIN_W: f64 = 160.0;

pub const MIN_H: f64 = 120.0;

/// A minimized note's dot (logical px); must match DOT in NoteWindow.tsx.
const DOT: f64 = 36.0;

const PREFIX: &str = "note-";

/// Serializes open_note: concurrent calls would both miss the existing-window check and open duplicates.
// Async lock: many notes open at once on startup, and waiting callers must not block runtime threads.
static OPEN_LOCK: tauri::async_runtime::Mutex<()> = tauri::async_runtime::Mutex::const_new(());

pub fn show_manager(app: &AppHandle) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.unminimize();

        let _ = main.show();

        let _ = main.set_focus();
    }
}

fn note_windows(app: &AppHandle) -> Vec<WebviewWindow> {
    let mut list: Vec<_> = app
        .webview_windows()
        .into_iter()
        .filter(|(label, _)| label.starts_with(PREFIX))
        .collect();

    list.sort_by(|a, b| a.0.cmp(&b.0));

    list.into_iter().map(|(_, w)| w).collect()
}

/// Opens (or shows and focuses) the note window, restoring saved physical geometry.
/// `focus: false` (many notes at once, or one that just synced) shows a new window without activating
/// it, so notes don't pass focus around while they load or take the keyboard from another app.
// async on purpose: building a webview window from a sync command deadlocks on Windows (wry#583).
#[tauri::command]
pub async fn open_note(
    app: AppHandle,
    id: String,
    geometry: Option<Geometry>,
    focus: Option<bool>,
) -> Result<(), String> {
    let label = format!("{PREFIX}{id}");

    let _guard = OPEN_LOCK.lock().await;

    if let Some(window) = app.get_webview_window(&label) {
        window.show().map_err(|e| e.to_string())?;

        window.set_focus().map_err(|e| e.to_string())?;

        return Ok(());
    }

    let window = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html".into()))
        .title("Note")
        // Tauri's own file drop handling would keep dropped pictures from the page.
        .disable_drag_drop_handler()
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .skip_taskbar(true)
        .resizable(true)
        .maximizable(false)
        .min_inner_size(MIN_W + 2.0 * SHADOW, MIN_H + 2.0 * SHADOW)
        .inner_size(260.0 + 2.0 * SHADOW, 240.0 + 2.0 * SHADOW)
        .always_on_top(geometry.as_ref().is_some_and(|g| g.always_on_top))
        .visible(false)
        .build()
        .map_err(|e| e.to_string())?;

    // Subclassing has to happen on the thread that owns the window (the event loop).
    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        let hwnd = hwnd.0 as isize;

        let app = app.clone();

        let _ = window.run_on_main_thread(move || {
            let on_fit = move |width: bool, height: bool| {
                let _ = app.emit_to(&label, "note:fit", (width, height));
            };

            crate::snap::attach(hwnd, Box::new(on_fit));
        });
    }

    if let Some(g) = &geometry {
        let scale = window.scale_factor().map_err(|e| e.to_string())?;

        let margin = (SHADOW * scale).round() as u32;

        let (x, y) = clamp_to_monitors(&app, g.x, g.y, g.width);

        window
            .set_size(PhysicalSize::new(g.width + 2 * margin, g.height + 2 * margin))
            .map_err(|e| e.to_string())?;

        window
            .set_position(PhysicalPosition::new(x - margin as i32, y - margin as i32))
            .map_err(|e| e.to_string())?;

        // Rolled and minimized states are applied here, not by the page, so they can't race the restore above.
        if g.minimized || g.rolled_up {
            window
                .set_min_size(None::<PhysicalSize<u32>>)
                .map_err(|e| e.to_string())?;

            window.set_resizable(false).map_err(|e| e.to_string())?;

            window
                .set_size(if g.minimized {
                    let dot = (DOT * scale).round() as u32 + 2 * margin;

                    PhysicalSize::new(dot, dot)
                } else {
                    PhysicalSize::new(
                        g.width + 2 * margin,
                        (TITLE_H * scale).round() as u32 + 2 * margin,
                    )
                })
                .map_err(|e| e.to_string())?;
        }
    }

    if focus == Some(false) {
        // Not focusable while it is shown, so showing doesn't activate it; focusable again right after.
        window.set_focusable(false).map_err(|e| e.to_string())?;

        window.show().map_err(|e| e.to_string())?;

        // Windows may put a background app's new window behind the active one: on top and back raises
        // it without activating it.
        if !geometry.is_some_and(|g| g.always_on_top) {
            window.set_always_on_top(true).map_err(|e| e.to_string())?;

            window.set_always_on_top(false).map_err(|e| e.to_string())?;
        }

        return window.set_focusable(true).map_err(|e| e.to_string());
    }

    window.show().map_err(|e| e.to_string())?;

    window.set_focus().map_err(|e| e.to_string())?;

    Ok(())
}

/// Destroys note windows without touching their saved state (used for trash and group switching).
#[tauri::command]
pub fn close_notes(app: AppHandle, ids: Vec<String>) {
    for id in ids {
        if let Some(window) = app.get_webview_window(&format!("{PREFIX}{id}")) {
            let _ = window.destroy();
        }
    }
}

/// "Hide all": hides the windows but keeps them (and their `visible` flag), so they come back as they were.
/// `except` keeps one note up ("Hide other notes").
#[tauri::command]
pub fn hide_notes(app: AppHandle, except: Option<String>) {
    let keep = except.map(|id| format!("{PREFIX}{id}"));

    for window in note_windows(&app) {
        if keep.as_deref() != Some(window.label()) {
            let _ = window.hide();
        }
    }
}

/// Opens a web search for the text in the default browser. The address is built here, so a page
/// can't make the app open anything else.
#[tauri::command]
pub fn search_web(app: AppHandle, text: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;

    let url = tauri::Url::parse_with_params("https://www.google.com/search", &[("q", text)])
        .map_err(|e| e.to_string())?;

    app.opener()
        .open_url(url.as_str(), None::<&str>)
        .map_err(|e| e.to_string())
}

/// Note menu → Send by email / Send to WhatsApp: opens the mail app or WhatsApp with the note's
/// text. Like `search_web`, the address is built here so a page can't open anything else.
#[tauri::command]
pub fn share_to(app: AppHandle, target: String, title: String, text: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;

    let url = share_url(&target, &title, &text).ok_or("unknown share target")?;

    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

/// Windows refuses longer addresses (INTERNET_MAX_URL_LENGTH is 2083), so long notes are cut.
const MAX_SHARE_URL: usize = 2000;

fn share_url(target: &str, title: &str, text: &str) -> Option<String> {
    let start = match target {
        "email" => format!("mailto:?subject={}&body=", encode(title)),
        "whatsapp" => "https://wa.me/?text=".to_string(),
        _ => return None,
    };

    let body = if target == "whatsapp" && !title.is_empty() {
        format!("{title}\n\n{text}")
    } else {
        text.to_string()
    };

    let mut url = start;

    for c in body.chars() {
        let piece = encode(c.encode_utf8(&mut [0; 4]));

        if url.len() + piece.len() > MAX_SHARE_URL {
            break;
        }

        url.push_str(&piece);
    }

    Some(url)
}

/// Percent-encodes all but unreserved characters (spaces become %20, not `+`: mail apps show `+`).
fn encode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}

/// Rename (F2): a small window of its own in the middle of the screen, so a small note doesn't
/// squeeze it. It sends the title back with a `note:rename` event (src/app/note/RenameWindow.tsx).
/// Async: on Windows, a window built in a synchronous command never loads its page.
#[tauri::command]
pub async fn open_rename(app: AppHandle, id: String, window_title: String) -> Result<(), String> {
    let label = format!("rename-{id}");

    if let Some(window) = app.get_webview_window(&label) {
        return window.set_focus().map_err(|e| e.to_string());
    }

    // The page reads the note's current title itself: an App URL is a file path, so a #fragment
    // or ?query added here would be escaped into the file name.
    WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html".into()))
    .title(window_title)
    .inner_size(360.0, 130.0)
    .center()
    .resizable(false)
    .maximizable(false)
    .minimizable(false)
    .skip_taskbar(true)
    .always_on_top(true)
    .focused(true)
    .build()
    .map(|_| ())
    .map_err(|e| e.to_string())
}

/// Fill in and copy (ADR 0024) in a window of its own, since a note can be too small for the form.
/// The text goes straight to the page (src/app/note/FillWindow.tsx) and is stored nowhere.
#[tauri::command]
pub async fn open_fill(
    app: AppHandle,
    id: String,
    window_title: String,
    text: String,
) -> Result<(), String> {
    let label = format!("fill-{id}");

    if let Some(window) = app.get_webview_window(&label) {
        app.emit_to(&label, "fill:text", text)
            .map_err(|e| e.to_string())?;

        return window.set_focus().map_err(|e| e.to_string());
    }

    let json = serde_json::to_string(&text).map_err(|e| e.to_string())?;

    WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html".into()))
        .initialization_script(format!("window.__FILL_TEXT__ = {json};"))
        .title(window_title)
        .inner_size(420.0, 480.0)
        .min_inner_size(320.0, 300.0)
        .center()
        .maximizable(false)
        .minimizable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .focused(true)
        .build()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// Note info: a message box with no owner window, so Windows centers it on the screen, not on the note.
#[tauri::command]
pub fn show_info(app: AppHandle, title: String, text: String) {
    use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

    app.dialog()
        .message(text)
        .title(title)
        .kind(MessageDialogKind::Info)
        .show(|_| {});
}

/// True when a note window has focus. Visible alone isn't enough: notes covered by another app
/// count as visible, so the toggle hotkey would hide them instead of bringing them up.
#[tauri::command]
pub fn note_focused(app: AppHandle) -> bool {
    note_windows(&app)
        .iter()
        .any(|w| w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false))
}

#[tauri::command]
pub fn bring_notes_to_front(app: AppHandle) {
    for window in note_windows(&app) {
        let _ = window.show();

        let _ = window.set_focus();
    }
}

/// The "next note" hotkey: focuses the visible note after the focused one (creation order, wrapping
/// around), or the first one when no note has focus.
#[tauri::command]
pub fn focus_next_note(app: AppHandle) {
    let visible: Vec<_> = note_windows(&app)
        .into_iter()
        .filter(|w| w.is_visible().unwrap_or(false))
        .collect();

    let focused = visible.iter().position(|w| w.is_focused().unwrap_or(false));

    if let Some(window) = next_index(visible.len(), focused).map(|i| &visible[i]) {
        let _ = window.set_focus();
    }
}

fn next_index(count: usize, focused: Option<usize>) -> Option<usize> {
    if count == 0 {
        return None;
    }

    Some(focused.map_or(0, |i| (i + 1) % count))
}

/// Stacks every note window diagonally from the primary monitor's top-left corner.
#[tauri::command]
pub fn cascade_notes(app: AppHandle) {
    let (ox, oy, scale) = app
        .primary_monitor()
        .ok()
        .flatten()
        .map_or((0, 0, 1.0), |m| {
            (m.position().x, m.position().y, m.scale_factor())
        });

    for (i, window) in note_windows(&app).iter().enumerate() {
        let step = ((40 + 32 * i as i32) as f64 * scale) as i32;

        let _ = window.set_position(PhysicalPosition::new(ox + step, oy + step));

        let _ = window.show();

        let _ = window.set_focus();
    }
}

fn clamp_to_monitors(app: &AppHandle, x: i32, y: i32, width: u32) -> (i32, i32) {
    let rect = |m: &tauri::Monitor| {
        (
            m.position().x,
            m.position().y,
            m.size().width,
            m.size().height,
        )
    };

    let monitors: Vec<_> = app
        .available_monitors()
        .unwrap_or_default()
        .iter()
        .map(rect)
        .collect();

    let primary = app.primary_monitor().ok().flatten().map(|m| rect(&m));

    clamp(x, y, width, &monitors, primary)
}

type Rect = (i32, i32, u32, u32);

/// Keeps a saved position if the window's title bar is on some monitor, else moves it onto the primary one.
fn clamp(x: i32, y: i32, width: u32, monitors: &[Rect], primary: Option<Rect>) -> (i32, i32) {
    // Probe a point inside the title bar, so the note stays grabbable.
    let (px, py) = (x + (width as i32).min(80), y + 10);

    let visible = monitors.iter().any(|&(mx, my, mw, mh)| {
        px >= mx && px < mx + mw as i32 && py >= my && py < my + mh as i32
    });

    if visible {
        return (x, y);
    }

    match primary {
        Some((mx, my, _, _)) => (mx + 60, my + 60),
        None => (60, 60),
    }
}

#[cfg(test)]
mod tests {
    use super::{MAX_SHARE_URL, clamp, next_index, share_url};

    #[test]
    fn share_links_encode_text_and_stay_short() {
        assert_eq!(
            share_url("email", "Hi there", "a+b\nسلام").as_deref(),
            Some("mailto:?subject=Hi%20there&body=a%2Bb%0A%D8%B3%D9%84%D8%A7%D9%85")
        );

        assert_eq!(
            share_url("whatsapp", "T", "x").as_deref(),
            Some("https://wa.me/?text=T%0A%0Ax")
        );

        assert_eq!(share_url("ftp", "", ""), None);

        let long = share_url("email", "", &"س".repeat(5000)).unwrap_or_default();

        assert!(long.len() <= MAX_SHARE_URL && long.ends_with("%D8%B3"));
    }

    #[test]
    fn next_note_wraps_and_starts_at_the_first() {
        assert_eq!(next_index(0, None), None);

        assert_eq!(next_index(3, None), Some(0));

        assert_eq!(next_index(3, Some(1)), Some(2));

        assert_eq!(next_index(3, Some(2)), Some(0));
    }

    const PRIMARY: (i32, i32, u32, u32) = (0, 0, 1920, 1080);

    const LEFT: (i32, i32, u32, u32) = (-1280, 0, 1280, 1024);

    #[test]
    fn keeps_position_on_any_monitor() {
        assert_eq!(
            clamp(100, 100, 260, &[PRIMARY, LEFT], Some(PRIMARY)),
            (100, 100)
        );

        assert_eq!(
            clamp(-900, 50, 260, &[PRIMARY, LEFT], Some(PRIMARY)),
            (-900, 50)
        );
    }

    #[test]
    fn moves_onto_primary_when_monitor_is_gone() {
        assert_eq!(clamp(-900, 50, 260, &[PRIMARY], Some(PRIMARY)), (60, 60));

        assert_eq!(
            clamp(50000, 50000, 260, &[PRIMARY], Some(PRIMARY)),
            (60, 60)
        );
    }

    #[test]
    fn title_bar_mostly_off_the_edge_counts_as_gone() {
        assert_eq!(clamp(1900, 100, 260, &[PRIMARY], Some(PRIMARY)), (60, 60));
    }
}
