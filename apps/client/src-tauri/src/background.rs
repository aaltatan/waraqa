//! Android's background sync (SyncCheckWorker.kt): while the app is closed, the app's own sync engine
//! runs in a page nobody sees. That page is this app's index.html in a plain WebView, without Tauri:
//! background.js sends the page's `invoke` calls to Kotlin, which passes them on to `Session::invoke`
//! here. So merging stays in one place, sync/merge.ts (docs/decisions/0027).

use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Map, Value, json};
use sqlx::sqlite::{SqliteArguments, SqlitePool, SqliteValueRef};
use sqlx::{Column, Row, Sqlite, TypeInfo, ValueRef};

use crate::crypto::{self, Keys};
use crate::drive::{self, Drive};

#[derive(Clone, Copy, PartialEq)]
enum Holder {
    App,
    Background,
}

/// Who may sync now. The app and the background page run in one process, each with an engine of its
/// own; two rounds at once could both upload under the same batch number.
struct Turn {
    holder: Option<Holder>,
    /// The background synced since the app's last round: what the app holds in memory is outdated.
    app_stale: bool,
}

#[cfg(target_os = "android")]
static TURN: std::sync::Mutex<Turn> = std::sync::Mutex::new(Turn::new());

impl Turn {
    const fn new() -> Self {
        Turn { holder: None, app_stale: false }
    }

    fn begin_background(&mut self) -> bool {
        if self.holder.is_some() {
            return false;
        }

        self.holder = Some(Holder::Background);

        self.app_stale = true;

        true
    }

    /// "go", "stale" (go, but read everything again first) or "busy" (try again soon).
    fn begin_app(&mut self) -> &'static str {
        if self.holder == Some(Holder::Background) {
            return "busy";
        }

        self.holder = Some(Holder::App);

        if std::mem::take(&mut self.app_stale) { "stale" } else { "go" }
    }

    fn end(&mut self, who: Holder) {
        if self.holder == Some(who) {
            self.holder = None;
        }
    }
}

/// The app is about to sync (features/sync/sync.ts).
#[cfg(target_os = "android")]
#[tauri::command]
pub fn sync_begin() -> &'static str {
    TURN.lock().unwrap().begin_app()
}

#[cfg(target_os = "android")]
#[tauri::command]
pub fn sync_end() {
    TURN.lock().unwrap().end(Holder::App);
}

/// What the page's commands work on. The database is opened with the SQLite the app itself uses:
/// Android's own copy in the same process wouldn't see the app's locks, and could damage the file.
struct Session {
    db: SqlitePool,
    drive: Drive,
    keys: Keys,
    token: Option<String>,
}

#[derive(Deserialize)]
struct Query {
    query: String,
    values: Vec<Value>,
}

#[derive(Deserialize)]
struct Fetch {
    method: String,
    url: String,
    headers: Vec<(String, String)>,
    body: Option<String>,
}

#[derive(Deserialize)]
struct Token {
    force: bool,
}

#[derive(Deserialize)]
struct Keyring {
    keyring: Option<String>,
}

#[derive(Deserialize)]
struct Items {
    items: Vec<crypto::Item>,
}

fn parse<T: DeserializeOwned>(args: &str) -> Result<T, String> {
    serde_json::from_str(args).map_err(|e| e.to_string())
}

/// Binds values as tauri-plugin-sql does, so a row comes out the same whoever wrote it.
fn bound<'q>(query: &'q str, values: &[Value]) -> sqlx::query::Query<'q, Sqlite, SqliteArguments<'q>> {
    values.iter().fold(sqlx::query(query), |q, value| match value {
        Value::Null => q.bind(None::<String>),
        Value::String(s) => q.bind(s.clone()),
        Value::Number(n) => q.bind(n.as_f64().unwrap_or_default()),
        other => q.bind(other.to_string()),
    })
}

fn to_json(value: SqliteValueRef) -> Result<Value, sqlx::Error> {
    use sqlx::{Decode, Type};

    fn decode<'r, T: Decode<'r, Sqlite> + Type<Sqlite>>(value: SqliteValueRef<'r>) -> Result<T, sqlx::Error> {
        T::decode(value).map_err(sqlx::Error::Decode)
    }

    if value.is_null() {
        return Ok(Value::Null);
    }

    let kind = value.type_info().name().to_string();

    Ok(match kind.as_str() {
        "INTEGER" => decode::<i64>(value)?.into(),
        "REAL" => decode::<f64>(value)?.into(),
        "TEXT" => decode::<String>(value)?.into(),
        // The app has no other columns; guessing could upload a wrong value.
        _ => return Err(sqlx::Error::Decode(format!("unexpected column type {kind}").into())),
    })
}

impl Session {
    /// Fails unless the database is at this app version's schema: after an update, the app has to be
    /// opened once to migrate it.
    async fn open(path: &str) -> Result<Self, String> {
        let db = SqlitePool::connect(&format!("sqlite:{path}")).await.map_err(|e| e.to_string())?;

        let version: Option<i64> = sqlx::query_scalar("SELECT MAX(version) FROM _sqlx_migrations")
            .fetch_one(&db)
            .await
            .map_err(|e| e.to_string())?;

        let expected = crate::migrations::all().iter().map(|m| m.version).max();

        if version != expected {
            db.close().await;

            return Err(format!("database version {version:?}, expected {expected:?}"));
        }

        Ok(Session { db, drive: Drive::default(), keys: Keys::default(), token: None })
    }

    async fn execute(&self, q: Query) -> Result<Value, sqlx::Error> {
        let done = bound(&q.query, &q.values).execute(&self.db).await?;

        Ok(json!([done.rows_affected(), done.last_insert_rowid()]))
    }

    async fn select(&self, q: Query) -> Result<Value, sqlx::Error> {
        let mut out = Vec::new();

        for row in bound(&q.query, &q.values).fetch_all(&self.db).await? {
            let mut object = Map::new();

            for (i, column) in row.columns().iter().enumerate() {
                object.insert(column.name().to_string(), to_json(row.try_get_raw(i)?)?);
            }

            out.push(Value::Object(object));
        }

        Ok(Value::Array(out))
    }

    /// The commands syncing needs, with the names and replies the app's page gets from Tauri.
    async fn invoke(&mut self, cmd: &str, args: &str) -> Result<Value, String> {
        let sql = |e: sqlx::Error| e.to_string();

        Ok(match cmd {
            "plugin:sql|load" => json!(crate::migrations::DB_URL),
            "plugin:sql|execute" => self.execute(parse(args)?).await.map_err(sql)?,
            "plugin:sql|select" => self.select(parse(args)?).await.map_err(sql)?,
            "drive_fetch" => {
                let f: Fetch = parse(args)?;

                json!(drive::fetch(&self.drive, f.method, f.url, f.headers, f.body).await?)
            }
            "auth_signed_in" => json!(crate::auth::auth_signed_in()?),
            "auth_token" => {
                // A session is much shorter than the hour a token lasts.
                if self.token.is_none() || parse::<Token>(args)?.force {
                    self.token = Some(crate::auth::fresh_token().await?);
                }

                json!(self.token)
            }
            "crypto_status" => json!(crypto::status(&self.keys, parse::<Keyring>(args)?.keyring)?),
            "crypto_encrypt" => json!(crypto::encrypt(&self.keys, &parse::<Items>(args)?.items)?),
            "crypto_decrypt" => json!(crypto::decrypt(&self.keys, &parse::<Items>(args)?.items)?),
            // The whole session is the background's turn (`begin`).
            "sync_begin" => json!("go"),
            "sync_end" => Value::Null,
            _ => return Err(format!("no command {cmd} in the background")),
        })
    }
}

#[cfg(target_os = "android")]
mod android {
    use std::sync::{Mutex, OnceLock};

    use jni::JNIEnv;
    use jni::objects::{JClass, JObject, JString};
    use jni::sys::{jbyteArray, jstring};
    use serde_json::json;
    use tauri::async_runtime::block_on;
    use tauri::utils::assets::AssetKey;

    use super::{Holder, Session, TURN};

    /// Locked during each command, so `end` waits for a running upload before the app gets its turn.
    static SESSION: Mutex<Option<Session>> = Mutex::new(None);

    /// The app's own page files, built into this library.
    static CONTEXT: OnceLock<tauri::Context> = OnceLock::new();

    /// Runs before the page's scripts: stands in for what Tauri sets up in the app's own page.
    const SHIM: &str = include_str!("background.js");

    fn start(env: &mut JNIEnv, context: &JObject, path: &JString) -> Result<(), String> {
        let path: String = env.get_string(path).map_err(|e| e.to_string())?.into();

        // The worker may run with no activity, so the keystore gets its context from here rather
        // than from the one Tauri sets up when the app opens.
        let context = android_native_keyring_store::AndroidContext::new(env, context).map_err(|e| e.to_string())?;

        let store = android_native_keyring_store::Store::new_with_context(context, Default::default())
            .map_err(|e| e.to_string())?;

        keyring_core::set_default_store(store);

        let session = block_on(Session::open(&path))?;

        *SESSION.lock().map_err(|e| e.to_string())? = Some(session);

        Ok(())
    }

    /// `BackgroundSync.begin`: null when the page may start, else why not.
    #[unsafe(no_mangle)]
    pub extern "system" fn Java_com_waraqa_app_BackgroundSync_begin<'local>(
        mut env: JNIEnv<'local>,
        _class: JClass<'local>,
        context: JObject<'local>,
        path: JString<'local>,
    ) -> jstring {
        let result = if TURN.lock().unwrap().begin_background() {
            start(&mut env, &context, &path).inspect_err(|_| TURN.lock().unwrap().end(Holder::Background))
        } else {
            Err("the app is syncing".into())
        };

        match result {
            Ok(()) => std::ptr::null_mut(),
            Err(e) => env.new_string(e).map(|s| s.into_raw()).unwrap_or(std::ptr::null_mut()),
        }
    }

    /// `BackgroundSync.invoke`: `{"ok": …}` or `{"error": "…"}`.
    #[unsafe(no_mangle)]
    pub extern "system" fn Java_com_waraqa_app_BackgroundSync_invoke<'local>(
        mut env: JNIEnv<'local>,
        _class: JClass<'local>,
        cmd: JString<'local>,
        args: JString<'local>,
    ) -> jstring {
        let mut run = || -> Result<serde_json::Value, String> {
            let cmd: String = env.get_string(&cmd).map_err(|e| e.to_string())?.into();

            let args: String = env.get_string(&args).map_err(|e| e.to_string())?.into();

            let mut session = SESSION.lock().map_err(|e| e.to_string())?;

            block_on(session.as_mut().ok_or("the background sync has ended")?.invoke(&cmd, &args))
        };

        let reply = match run() {
            Ok(value) => json!({ "ok": value }),
            Err(e) => json!({ "error": e }),
        };

        env.new_string(reply.to_string()).map(|s| s.into_raw()).unwrap_or(std::ptr::null_mut())
    }

    /// `BackgroundSync.end`: after this the app may sync again.
    #[unsafe(no_mangle)]
    pub extern "system" fn Java_com_waraqa_app_BackgroundSync_end(_env: JNIEnv, _class: JClass) {
        if let Some(session) = SESSION.lock().ok().and_then(|mut s| s.take()) {
            block_on(session.db.close());
        }

        TURN.lock().unwrap().end(Holder::Background);
    }

    /// `BackgroundSync.appClosed`: the app's page is gone, maybe in the middle of a round.
    #[unsafe(no_mangle)]
    pub extern "system" fn Java_com_waraqa_app_BackgroundSync_appClosed(_env: JNIEnv, _class: JClass) {
        TURN.lock().unwrap().end(Holder::App);
    }

    /// `BackgroundSync.asset`: one of the app's page files, or null.
    #[unsafe(no_mangle)]
    pub extern "system" fn Java_com_waraqa_app_BackgroundSync_asset<'local>(
        mut env: JNIEnv<'local>,
        _class: JClass<'local>,
        path: JString<'local>,
    ) -> jbyteArray {
        let Ok(path) = env.get_string(&path).map(String::from) else {
            return std::ptr::null_mut();
        };

        let Some(file) = CONTEXT.get_or_init(crate::context).assets().get(&AssetKey::from(path.as_str())) else {
            return std::ptr::null_mut();
        };

        let bytes = if path == "/index.html" {
            String::from_utf8_lossy(&file).replacen("<head>", &format!("<head><script>{SHIM}</script>"), 1).into_bytes()
        } else {
            file.into_owned()
        };

        env.byte_array_from_slice(&bytes).map(|a| a.into_raw()).unwrap_or(std::ptr::null_mut())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_and_background_take_turns() {
        let mut turn = Turn::new();

        assert_eq!(turn.begin_app(), "go");

        assert!(!turn.begin_background());

        turn.end(Holder::App);

        assert!(turn.begin_background());

        assert_eq!(turn.begin_app(), "busy");

        // Only the holder can end its turn.
        turn.end(Holder::App);

        assert_eq!(turn.begin_app(), "busy");

        turn.end(Holder::Background);

        // Told once that the background synced in between.
        assert_eq!(turn.begin_app(), "stale");

        assert_eq!(turn.begin_app(), "go");
    }

    /// A database file at `version`, with a table like the app's.
    fn database(name: &str, version: i64) -> String {
        let path = std::env::temp_dir().join(format!("waraqa-{name}-{}.db", std::process::id()));

        let _ = std::fs::remove_file(&path);

        let path = path.to_string_lossy().into_owned();

        tauri::async_runtime::block_on(async {
            let db = SqlitePool::connect(&format!("sqlite:{path}?mode=rwc")).await.unwrap();

            for sql in [
                "CREATE TABLE _sqlx_migrations (version INTEGER)",
                "CREATE TABLE notes (id TEXT, pinned INTEGER, sort_order REAL, updated_at INTEGER)",
                &format!("INSERT INTO _sqlx_migrations VALUES ({version})"),
            ] {
                sqlx::query(sql).execute(&db).await.unwrap();
            }

            db.close().await;
        });

        path
    }

    #[test]
    fn stores_and_reads_values_like_the_sql_plugin() {
        let path = database("values", crate::migrations::all().iter().map(|m| m.version).max().unwrap());

        tauri::async_runtime::block_on(async {
            let mut session = Session::open(&path).await.unwrap();

            // A time in ms goes in as a float and has to come back as the same whole number.
            let args = json!({ "query": "INSERT INTO notes VALUES ($1, $2, $3, $4)", "values": ["أ", 1, null, 1798675200123i64] });

            session.invoke("plugin:sql|execute", &args.to_string()).await.unwrap();

            let args = json!({ "query": "SELECT * FROM notes", "values": [] });

            let rows = session.invoke("plugin:sql|select", &args.to_string()).await.unwrap();

            assert_eq!(rows, json!([{ "id": "أ", "pinned": 1, "sort_order": null, "updated_at": 1798675200123i64 }]));

            assert!(session.invoke("quit", "{}").await.is_err());

            session.db.close().await;
        });

        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn leaves_a_database_of_another_app_version_alone() {
        let path = database("old", 1);

        assert!(tauri::async_runtime::block_on(Session::open(&path)).is_err());

        let _ = std::fs::remove_file(path);
    }
}
