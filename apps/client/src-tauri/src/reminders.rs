//! Desktop reminder scheduler. The manager page sends every pending reminder; a background thread
//! fires the due ones (notification + `reminder:due` event, which pops the note to the front).

use std::collections::HashSet;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

#[derive(serde::Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Due {
    reminder_id: String,
    note_id: String,
    /// UTC epoch ms: snoozed_until, else fire_at.
    due_at: i64,
    title: String,
    body: String,
    /// A Windows toast sound (Default, Reminder, Alarm, Call); any other name is silent.
    sound: String,
    /// A .wav file to play instead (Settings → Reminder sound → Sound file); the toast is then silent.
    #[serde(default)]
    sound_file: Option<String>,
}

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Fired {
    reminder_id: String,
    note_id: String,
}

#[derive(Default)]
pub struct Schedule {
    items: Mutex<Vec<Due>>,
    /// (reminder, due time) pairs already fired this run, so re-sending the list doesn't fire twice.
    /// Snoozing changes the due time, so a snoozed reminder fires again.
    fired: Mutex<HashSet<(String, i64)>>,
}

/// Replaces the whole schedule.
#[tauri::command]
pub fn set_reminders(schedule: tauri::State<Schedule>, items: Vec<Due>) {
    *schedule.items.lock().unwrap() = items;
}

pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(Duration::from_secs(1));

            let now = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_or(0, |d| d.as_millis() as i64);

            let schedule = app.state::<Schedule>();

            let due: Vec<Due> = {
                let items = schedule.items.lock().unwrap();

                let mut fired = schedule.fired.lock().unwrap();

                items
                    .iter()
                    .filter(|d| d.due_at <= now && fired.insert((d.reminder_id.clone(), d.due_at)))
                    .cloned()
                    .collect()
            };

            for d in due {
                if let Err(e) = app
                    .notification()
                    .builder()
                    .title(&d.title)
                    .body(&d.body)
                    .sound(&d.sound)
                    .show()
                {
                    log::error!("reminder notification failed: {e}");
                }

                if let Some(file) = &d.sound_file {
                    play_file(file);
                }

                let _ = app.emit(
                    "reminder:due",
                    Fired {
                        reminder_id: d.reminder_id,
                        note_id: d.note_id,
                    },
                );
            }
        }
    });
}

/// Plays a .wav file without waiting for it to end. shortcut: Windows' PlaySound reads WAV only;
/// MP3 and other formats would need an audio crate.
#[cfg(windows)]
fn play_file(path: &str) {
    use windows::Win32::Media::Audio::{PlaySoundW, SND_ASYNC, SND_FILENAME, SND_NODEFAULT};
    use windows::core::HSTRING;

    let played = unsafe {
        PlaySoundW(&HSTRING::from(path), None, SND_FILENAME | SND_ASYNC | SND_NODEFAULT)
    };

    if !played.as_bool() {
        log::error!("reminder sound file could not be played");
    }
}

#[cfg(not(windows))]
fn play_file(_path: &str) {}
