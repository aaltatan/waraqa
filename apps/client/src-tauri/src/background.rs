//! Android's background check (SyncCheckWorker.kt): while the app is closed, look in Google Drive for
//! log batches other devices wrote since this device last saw them, and say which notes they touch,
//! so the worker can notify. It only reads: nothing is written to Drive or merged into the
//! database. The app applies the batches as usual when it next syncs (docs/decisions/0019).

use std::collections::{BTreeMap, HashMap};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri_plugin_http::reqwest::{self, Client};

/// Gives up once the network is quiet for `idle`. No limit on the whole download: on slow
/// internet a big batch would never finish, and be downloaded again at every check.
fn client(idle: Duration) -> reqwest::Result<Client> {
    Client::builder().connect_timeout(idle).read_timeout(idle).build()
}

/// At most this many batches per device per check (the newest ones), so a long-quiet phone doesn't
/// download a backlog the app will read anyway.
const MAX_BATCHES: usize = 20;

/// A device this one hasn't read yet (new, or still syncing for the first time): only its newest few.
const MAX_UNSEEN: usize = 3;

/// A log batch to read: `log/<device>/<seq>.json`.
#[derive(Debug, PartialEq)]
struct Wanted {
    device: String,
    seq: u64,
    file_id: String,
}

/// The batches other devices wrote after `seen[device]`, oldest first. `files` are (id, path) pairs.
fn wanted(files: &[(String, String)], own: &str, seen: &HashMap<String, u64>) -> Vec<Wanted> {
    let mut by_device: BTreeMap<&str, Vec<(u64, &str)>> = BTreeMap::new();

    for (id, path) in files {
        let Some(rest) = path.strip_prefix("log/") else {
            continue;
        };

        let Some((device, name)) = rest.split_once('/') else {
            continue;
        };

        let Some(seq) = name.strip_suffix(".json").and_then(|s| s.parse::<u64>().ok()) else {
            continue;
        };

        if device != own && seq > seen.get(device).copied().unwrap_or(0) {
            by_device.entry(device).or_default().push((seq, id));
        }
    }

    let mut out = Vec::new();

    for (device, mut seqs) in by_device {
        seqs.sort_unstable();

        seqs.dedup_by_key(|(seq, _)| *seq);

        let cap = if seen.contains_key(device) { MAX_BATCHES } else { MAX_UNSEEN };

        let skip = seqs.len().saturating_sub(cap);

        out.extend(seqs.into_iter().skip(skip).map(|(seq, id)| Wanted {
            device: device.to_string(),
            seq,
            file_id: id.to_string(),
        }));
    }

    out
}

#[derive(Deserialize)]
struct Envelope {
    id: String,
    #[serde(rename = "type")]
    kind: String,
    hlc: String,
    deleted: bool,
    encrypted: bool,
    payload: String,
}

#[derive(Deserialize)]
struct Batch {
    changes: Vec<Envelope>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NotePayload {
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    trashed_at: Option<f64>,
}

/// A note another device changed. `title` is None when encryption is on and this device has no key.
#[derive(Debug, PartialEq, Serialize)]
struct Changed {
    id: String,
    title: Option<String>,
    device: String,
}

/// Whether `device` made the change stamped `hlc` (its last part is the end of the device id, lib/hlc.ts).
/// A device also uploads notes it didn't change: all of them, when encryption is turned on.
fn made_by(hlc: &str, device: &str) -> bool {
    hlc.rsplit('-').next().is_some_and(|node| device.replace('-', "").ends_with(node))
}

/// The live notes `device` changed in a batch (deleted and trashed ones are skipped). `open` decrypts a payload.
fn notes_in(body: &str, device: &str, open: &dyn Fn(&str, &str) -> Option<String>) -> Vec<Changed> {
    let Ok(batch) = serde_json::from_str::<Batch>(body) else {
        return Vec::new();
    };

    batch
        .changes
        .into_iter()
        .filter(|e| e.kind == "note" && !e.deleted && made_by(&e.hlc, device))
        .filter_map(|e| {
            let plain = if e.encrypted {
                // The same associated data the engine seals with (sealedFor in sync/engine.ts).
                open(&e.payload, &format!("{}|{}|{}", e.id, e.kind, e.deleted))
            } else {
                Some(e.payload)
            };

            let payload = plain.and_then(|p| serde_json::from_str::<NotePayload>(&p).ok());

            if payload.as_ref().is_some_and(|p| p.trashed_at.is_some()) {
                return None;
            }

            Some(Changed {
                id: e.id,
                title: payload.and_then(|p| p.title),
                device: device.to_string(),
            })
        })
        .collect()
}

#[cfg(target_os = "android")]
mod android {
    use std::collections::HashMap;
    use std::time::Duration;

    use jni::JNIEnv;
    use jni::objects::{JClass, JObject, JString};
    use jni::sys::jstring;
    use serde::{Deserialize, Serialize};
    use tauri_plugin_http::reqwest::Client;

    use super::{Changed, client, notes_in, wanted};

    /// What the worker gets back: the notes, the newest batch seen per device, and device names.
    #[derive(Serialize, Default)]
    struct Report {
        notes: Vec<Changed>,
        seen: HashMap<String, u64>,
        names: HashMap<String, String>,
    }

    const API: &str = "https://www.googleapis.com/drive/v3/files";

    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct FileList {
        files: Vec<File>,
        next_page_token: Option<String>,
    }

    #[derive(Deserialize)]
    struct File {
        id: String,
        name: String,
    }

    #[derive(Deserialize)]
    struct Status {
        name: String,
    }

    async fn get(client: &Client, token: &str, url: &str) -> Result<String, String> {
        let res = client.get(url).bearer_auth(token).send().await.map_err(|e| e.to_string())?;

        if !res.status().is_success() {
            return Err(format!("Google Drive replied {}", res.status()));
        }

        res.text().await.map_err(|e| e.to_string())
    }

    async fn check(own: &str, seen: HashMap<String, u64>) -> Result<Report, String> {
        let token = crate::auth::fresh_token().await?;

        let client = client(Duration::from_secs(60)).map_err(|e| e.to_string())?;

        let mut files = Vec::new();

        let mut page: Option<String> = None;

        loop {
            let mut url = format!(
                "{API}?spaces=appDataFolder&pageSize=1000&q=trashed%20%3D%20false&fields=nextPageToken,files(id,name)"
            );

            if let Some(p) = &page {
                url.push_str(&format!("&pageToken={p}"));
            }

            let list: FileList = serde_json::from_str(&get(&client, &token, &url).await?).map_err(|e| e.to_string())?;

            files.extend(list.files.into_iter().map(|f| (f.id, f.name)));

            match list.next_page_token {
                Some(p) => page = Some(p),
                None => break,
            }
        }

        let todo = wanted(&files, own, &seen);

        let mut report = Report { seen, ..Report::default() };

        if todo.is_empty() {
            return Ok(report);
        }

        // Only when needed: without a key the notes still count, just without titles.
        let key = crate::crypto::stored_key().ok().flatten();

        let open = |text: &str, ad: &str| key.as_ref().and_then(|k| crate::crypto::open_payload(k, text, ad).ok());

        for w in &todo {
            let body = get(&client, &token, &format!("{API}/{}?alt=media", w.file_id)).await?;

            report.notes.extend(notes_in(&body, &w.device, &open));

            report.seen.insert(w.device.clone(), w.seq);
        }

        for (id, path) in &files {
            let Some(device) = path.strip_prefix("devices/").and_then(|p| p.strip_suffix(".json")) else {
                continue;
            };

            if todo.iter().any(|w| w.device == device)
                && let Ok(status) = serde_json::from_str::<Status>(
                    &get(&client, &token, &format!("{API}/{id}?alt=media")).await?,
                )
            {
                report.names.insert(device.to_string(), status.name);
            }
        }

        Ok(report)
    }

    fn run(env: &mut JNIEnv, context: &JObject, own: &JString, seen: &JString) -> Result<String, String> {
        let own: String = env.get_string(own).map_err(|e| e.to_string())?.into();

        let seen: String = env.get_string(seen).map_err(|e| e.to_string())?.into();

        let seen: HashMap<String, u64> = serde_json::from_str(&seen).map_err(|e| e.to_string())?;

        // The worker may run with no activity, so the keystore gets its context from here rather
        // than from the one Tauri sets up when the app opens.
        let context = android_native_keyring_store::AndroidContext::new(env, context).map_err(|e| e.to_string())?;

        let store = android_native_keyring_store::Store::new_with_context(context, Default::default())
            .map_err(|e| e.to_string())?;

        keyring_core::set_default_store(store);

        let report = tauri::async_runtime::block_on(check(&own, seen))?;

        serde_json::to_string(&report).map_err(|e| e.to_string())
    }

    /// `RemoteCheck.check(context, deviceId, seenJson)` in SyncCheckWorker.kt: a Report as JSON, or
    /// `{"error": "..."}`.
    #[unsafe(no_mangle)]
    pub extern "system" fn Java_com_waraqa_app_RemoteCheck_check<'local>(
        mut env: JNIEnv<'local>,
        _class: JClass<'local>,
        context: JObject<'local>,
        own: JString<'local>,
        seen: JString<'local>,
    ) -> jstring {
        let json = run(&mut env, &context, &own, &seen)
            .unwrap_or_else(|e| serde_json::json!({ "error": e }).to_string());

        env.new_string(json).map(|s| s.into_raw()).unwrap_or(std::ptr::null_mut())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn files(paths: &[&str]) -> Vec<(String, String)> {
        paths.iter().map(|p| (format!("id:{p}"), p.to_string())).collect()
    }

    #[test]
    fn wants_only_other_devices_batches_after_seen() {
        let list = files(&[
            "log/me/0000000009.json",
            "log/laptop/0000000004.json",
            "log/laptop/0000000005.json",
            "log/laptop/0000000006.json",
            "devices/laptop.json",
            "snapshots/laptop.json",
        ]);

        let seen = HashMap::from([("laptop".to_string(), 4)]);

        let got: Vec<u64> = wanted(&list, "me", &seen).iter().map(|w| w.seq).collect();

        assert_eq!(got, vec![5, 6]);
    }

    #[test]
    fn caps_a_device_not_read_yet_to_its_newest_batches() {
        let paths: Vec<String> = (1..=10).map(|s| format!("log/new/{s:010}.json")).collect();

        let list = files(&paths.iter().map(String::as_str).collect::<Vec<_>>());

        let got: Vec<u64> = wanted(&list, "me", &HashMap::new()).iter().map(|w| w.seq).collect();

        assert_eq!(got, vec![8, 9, 10]);
    }

    #[test]
    fn lists_live_notes_with_titles_and_decrypts() {
        let plain = r#"{"title":"Shopping","trashedAt":null}"#;

        let body = serde_json::json!({ "changes": [
            { "id": "n1", "type": "note", "hlc": "0000000000001-0000-laptop", "deleted": false, "encrypted": false, "payload": plain },
            { "id": "n2", "type": "note", "hlc": "0000000000001-0000-laptop", "deleted": false, "encrypted": false, "payload": r#"{"title":"Old","trashedAt":5}"# },
            { "id": "n3", "type": "note", "hlc": "0000000000001-0000-laptop", "deleted": true, "encrypted": false, "payload": "{}" },
            { "id": "g1", "type": "group", "hlc": "0000000000001-0000-laptop", "deleted": false, "encrypted": false, "payload": "{}" },
            { "id": "n4", "type": "note", "hlc": "0000000000001-0000-laptop", "deleted": false, "encrypted": true, "payload": "sealed" },
        ]})
        .to_string();

        let open = |text: &str, ad: &str| (text == "sealed" && ad == "n4|note|false").then(|| r#"{"title":"Secret"}"#.to_string());

        let got = notes_in(&body, "laptop", &open);

        let ids: Vec<(&str, Option<&str>)> = got.iter().map(|c| (c.id.as_str(), c.title.as_deref())).collect();

        assert_eq!(ids, vec![("n1", Some("Shopping")), ("n4", Some("Secret"))]);
    }

    #[test]
    fn keeps_a_note_without_title_when_it_cannot_decrypt() {
        let body = r#"{"changes":[{"id":"n1","type":"note","hlc":"0000000000001-0000-laptop","deleted":false,"encrypted":true,"payload":"x"}]}"#;

        let got = notes_in(body, "laptop", &|_, _| None);

        assert_eq!(got, vec![Changed { id: "n1".into(), title: None, device: "laptop".into() }]);
    }

    #[test]
    fn leaves_out_notes_a_device_only_uploaded_again() {
        let laptop = "019a0000-0000-7000-8000-00000000000b";

        let note = |id: &str, node: &str| {
            serde_json::json!({ "id": id, "type": "note", "hlc": format!("0000000000001-0000-{node}"), "deleted": false, "encrypted": false, "payload": "{}" })
        };

        let body = serde_json::json!({ "changes": [note("from-phone", "0000000a"), note("from-laptop", "0000000b")] });

        let got = notes_in(&body.to_string(), laptop, &|_, _| None);

        let ids: Vec<&str> = got.iter().map(|c| c.id.as_str()).collect();

        assert_eq!(ids, vec!["from-laptop"]);
    }

    /// Answers one request with ten bytes, one every `every`, and reads them with a client that waits `idle`.
    fn download(every: Duration, idle: Duration) -> reqwest::Result<String> {
        use std::io::{Read, Write};

        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();

        let url = format!("http://{}/", server.local_addr().unwrap());

        std::thread::spawn(move || {
            let (mut stream, _) = server.accept().unwrap();

            let _ = stream.read(&mut [0u8; 2048]);

            let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 10\r\n\r\n");

            for _ in 0..10 {
                std::thread::sleep(every);

                let _ = stream.write_all(b"x");
            }
        });

        tauri::async_runtime::block_on(async { client(idle)?.get(url).send().await?.text().await })
    }

    #[test]
    fn keeps_a_slow_download_going_but_gives_up_on_a_stalled_one() {
        let ms = Duration::from_millis;

        // Takes twice as long as the limit in all, but never goes quiet that long.
        assert_eq!(download(ms(200), ms(1000)).unwrap(), "xxxxxxxxxx");

        assert!(download(ms(3000), ms(300)).is_err());
    }
}
