//! Microsoft sign-in (authorization code + PKCE, public client) for OneDrive sync.
//!
//! Rust owns the tokens: the refresh token lives in Windows Credential Manager (Android: the Keystore),
//! access tokens only in memory. Windows catches the browser's reply on a loopback address, Android
//! through the `waraqa://auth` deep link. The UI gets a short-lived access token through `auth_token` and never sees the refresh token.

#[cfg(desktop)]
use std::io::{Read, Write};
#[cfg(desktop)]
use std::net::{TcpListener, TcpStream};
use std::time::{Duration, Instant};

use keyring_core::Entry;
use serde::Deserialize;
use tauri::async_runtime::Mutex;
use tauri::{AppHandle, State};
use tauri_plugin_http::reqwest::{Client, Url};
use tauri_plugin_opener::OpenerExt;

/// The Application (client) ID of the Entra app registration (docs/onedrive-setup.md). Not a secret.
const CLIENT_ID: &str = "00000000-0000-0000-0000-000000000000";

/// `common`: personal Microsoft accounts and work/school accounts.
const AUTHORITY: &str = "https://login.microsoftonline.com/common/oauth2/v2.0";

const SCOPES: &str = "Files.ReadWrite.AppFolder offline_access openid profile";

const SERVICE: &str = "Waraqa OneDrive";

/// Credential Manager holds at most 2560 bytes per secret; refresh tokens can be longer, so they're split.
const CHUNK: usize = 2000;

const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(300);

/// Error text the UI checks for: the user has to sign in (again).
const SIGNED_OUT: &str = "signed_out";

#[derive(Default)]
pub struct Auth {
    /// Also serializes refreshes, so two callers never redeem the same refresh token at once.
    access: Mutex<Option<(String, Instant)>>,
    /// Android: where the next `waraqa://auth` deep link goes while a sign-in is waiting for it.
    #[cfg(mobile)]
    reply: std::sync::Mutex<Option<std::sync::mpsc::Sender<Url>>>,
}

/// Android: hands a `waraqa://auth?...` link to the sign-in that is waiting for it.
#[cfg(mobile)]
pub fn deep_link(auth: &Auth, url: Url) {
    if url.scheme() == "waraqa"
        && let Some(reply) = auth.reply.lock().ok().and_then(|mut r| r.take())
    {
        let _ = reply.send(url);
    }
}

#[derive(Deserialize)]
struct TokenReply {
    access_token: String,
    expires_in: u64,
    refresh_token: Option<String>,
    id_token: Option<String>,
}

#[derive(Deserialize)]
struct TokenError {
    error: String,
    error_description: Option<String>,
}

pub fn init_store() {
    #[cfg(windows)]
    match windows_native_keyring_store::Store::new() {
        Ok(store) => keyring_core::set_default_store(store),
        Err(e) => log::error!("Credential Manager unavailable: {e}"),
    }

    #[cfg(target_os = "android")]
    match android_native_keyring_store::Store::new() {
        Ok(store) => keyring_core::set_default_store(store),
        Err(e) => log::error!("Android Keystore unavailable: {e}"),
    }
}

fn chunk_entry(i: usize) -> Result<Entry, String> {
    Entry::new(SERVICE, &format!("refresh_token.{i}")).map_err(|e| e.to_string())
}

fn clear_refresh() -> Result<(), String> {
    for i in 0.. {
        match chunk_entry(i)?.delete_credential() {
            Ok(()) => {}
            Err(keyring_core::Error::NoEntry) => return Ok(()),
            Err(e) => return Err(e.to_string()),
        }
    }

    Ok(())
}

fn save_refresh(token: &str) -> Result<(), String> {
    clear_refresh()?;

    for (i, part) in token.as_bytes().chunks(CHUNK).enumerate() {
        chunk_entry(i)?
            .set_secret(part)
            .map_err(|e| e.to_string())?;
    }

    Ok(())
}

fn load_refresh() -> Result<Option<String>, String> {
    let mut bytes = Vec::new();

    for i in 0.. {
        match chunk_entry(i)?.get_secret() {
            Ok(part) => bytes.extend(part),
            Err(keyring_core::Error::NoEntry) => break,
            Err(e) => return Err(e.to_string()),
        }
    }

    if bytes.is_empty() {
        return Ok(None);
    }

    String::from_utf8(bytes)
        .map(Some)
        .map_err(|e| e.to_string())
}

fn configured() -> Result<(), String> {
    if CLIENT_ID.starts_with("00000000") {
        return Err("not_configured".into());
    }

    Ok(())
}

async fn redeem(form: &[(&str, &str)]) -> Result<TokenReply, String> {
    let res = Client::new()
        .post(format!("{AUTHORITY}/token"))
        .form(form)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let ok = res.status().is_success();

    let body = res.text().await.map_err(|e| e.to_string())?;

    if ok {
        return serde_json::from_str(&body).map_err(|e| e.to_string());
    }

    let err: TokenError = serde_json::from_str(&body).map_err(|_| body.clone())?;

    // An expired or revoked refresh token: the user has to sign in again.
    if err.error == "invalid_grant" {
        return Err(SIGNED_OUT.into());
    }

    Err(err.error_description.unwrap_or(err.error))
}

fn keep(slot: &mut Option<(String, Instant)>, reply: &TokenReply) -> Result<(), String> {
    if let Some(refresh) = &reply.refresh_token {
        save_refresh(refresh)?;
    }

    *slot = Some((
        reply.access_token.clone(),
        Instant::now() + Duration::from_secs(reply.expires_in),
    ));

    Ok(())
}

/// Waits for the browser to come back to the loopback address; returns the reply's query parameters.
#[cfg(desktop)]
fn wait_for_redirect(listener: TcpListener) -> Result<Vec<(String, String)>, String> {
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;

    let deadline = Instant::now() + SIGN_IN_TIMEOUT;

    while Instant::now() < deadline {
        let mut stream: TcpStream = match listener.accept() {
            Ok((stream, _)) => stream,
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(200));

                continue;
            }
            Err(e) => return Err(e.to_string()),
        };

        stream.set_nonblocking(false).map_err(|e| e.to_string())?;

        let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));

        let mut buf = [0u8; 8192];

        let n = stream.read(&mut buf).unwrap_or(0);

        let request = String::from_utf8_lossy(&buf[..n]);

        // "GET /?code=...&state=... HTTP/1.1"
        let target = request.split_whitespace().nth(1).unwrap_or("/");

        let url = Url::parse(&format!("http://localhost{target}")).map_err(|e| e.to_string())?;

        let params: Vec<(String, String)> = url.query_pairs().into_owned().collect();

        let done = params.iter().any(|(k, _)| k == "code" || k == "error");

        // Browsers also ask for /favicon.ico and the like: answer those and keep waiting.
        let (status, body) = if done {
            ("200 OK", DONE_PAGE)
        } else {
            ("404 Not Found", "")
        };

        let _ = write!(
            stream,
            "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        );

        if done {
            return Ok(params);
        }
    }

    Err("timeout".into())
}

#[cfg(desktop)]
const DONE_PAGE: &str = "<!doctype html><meta charset=utf-8><title>Waraqa</title>\
<body style=\"font-family:'Segoe UI',Tahoma,sans-serif;text-align:center;margin-top:4em\">\
<p>You can close this tab and go back to Waraqa.</p>\
<p dir=rtl>يمكنك إغلاق هذه الصفحة والعودة إلى ورقة.</p></body>";

/// Opens the browser for sign-in and waits for it. `challenge`/`verifier` (PKCE) and `state` are made by
/// the UI with WebCrypto. Returns the ID token, from which the UI reads the account name.
#[tauri::command]
pub async fn auth_sign_in(
    app: AppHandle,
    auth: State<'_, Auth>,
    challenge: String,
    verifier: String,
    state: String,
) -> Result<String, String> {
    configured()?;

    #[cfg(desktop)]
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;

    #[cfg(desktop)]
    let redirect = format!(
        "http://localhost:{}",
        listener.local_addr().map_err(|e| e.to_string())?.port()
    );

    #[cfg(mobile)]
    let redirect = String::from("waraqa://auth");

    #[cfg(mobile)]
    let replies = {
        let (send, receive) = std::sync::mpsc::channel();

        *auth.reply.lock().map_err(|e| e.to_string())? = Some(send);

        receive
    };

    let mut url = Url::parse(&format!("{AUTHORITY}/authorize")).map_err(|e| e.to_string())?;

    url.query_pairs_mut()
        .append_pair("client_id", CLIENT_ID)
        .append_pair("response_type", "code")
        .append_pair("redirect_uri", &redirect)
        .append_pair("response_mode", "query")
        .append_pair("scope", SCOPES)
        .append_pair("code_challenge", &challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", &state)
        .append_pair("prompt", "select_account");

    app.opener()
        .open_url(url.as_str(), None::<&str>)
        .map_err(|e| e.to_string())?;

    #[cfg(desktop)]
    let wait = move || wait_for_redirect(listener);

    #[cfg(mobile)]
    let wait = move || {
        replies
            .recv_timeout(SIGN_IN_TIMEOUT)
            .map(|url| url.query_pairs().into_owned().collect::<Vec<_>>())
            .map_err(|_| String::from("timeout"))
    };

    let params = tauri::async_runtime::spawn_blocking(wait)
        .await
        .map_err(|e| e.to_string())??;

    let get = |key: &str| {
        params
            .iter()
            .find(|(k, _)| k == key)
            .map(|(_, v)| v.as_str())
    };

    if let Some(error) = get("error") {
        return Err(get("error_description").unwrap_or(error).to_string());
    }

    if get("state") != Some(state.as_str()) {
        return Err("state mismatch".into());
    }

    let code = get("code").ok_or("no code")?;

    let reply = redeem(&[
        ("client_id", CLIENT_ID),
        ("grant_type", "authorization_code"),
        ("code", code),
        ("redirect_uri", &redirect),
        ("code_verifier", &verifier),
        ("scope", SCOPES),
    ])
    .await?;

    keep(&mut *auth.access.lock().await, &reply)?;

    reply.id_token.ok_or_else(|| "no id_token".into())
}

/// A valid access token for Graph, refreshed when needed (`force` after a 401).
#[tauri::command]
pub async fn auth_token(auth: State<'_, Auth>, force: bool) -> Result<String, String> {
    configured()?;

    let mut slot = auth.access.lock().await;

    if let Some((token, expires)) = slot.as_ref()
        && !force
        && *expires > Instant::now() + Duration::from_secs(60)
    {
        return Ok(token.clone());
    }

    let refresh = load_refresh()?.ok_or(SIGNED_OUT)?;

    let reply = match redeem(&[
        ("client_id", CLIENT_ID),
        ("grant_type", "refresh_token"),
        ("refresh_token", &refresh),
        ("scope", SCOPES),
    ])
    .await
    {
        Err(e) if e == SIGNED_OUT => {
            clear_refresh()?;

            return Err(e);
        }
        other => other?,
    };

    keep(&mut slot, &reply)?;

    Ok(reply.access_token)
}

#[tauri::command]
pub async fn auth_sign_out(auth: State<'_, Auth>) -> Result<(), String> {
    *auth.access.lock().await = None;

    clear_refresh()
}

#[tauri::command]
pub fn auth_signed_in() -> Result<bool, String> {
    Ok(load_refresh()?.is_some())
}
