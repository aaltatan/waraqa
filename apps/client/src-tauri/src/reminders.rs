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
