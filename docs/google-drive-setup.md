# Google Drive setup: register Waraqa with Google (one time)

Waraqa syncs through each user's own Google Drive. Before anyone can sign in, the app needs a
free **Google Cloud project** with two **OAuth clients**: one for Windows and one for Android.
You do this once, as the developer; users never see it. It costs nothing.

The clients give you a **client ID** for Windows (plus its "client secret"), and a client ID for
Android. Google says an app installed on people's devices can't keep a secret, so these aren't
passwords and it's fine to keep them in the code. Why Google: [ADR 0014](decisions/0014-google-drive.md).

Takes about 15 minutes.

## 1. Create the project

1. Go to <https://console.cloud.google.com> and sign in with your Google account.
2. At the top, open the project picker → **New project** → name `Waraqa` → **Create**. Make sure
   it's selected in the picker afterwards.
3. Search bar → **Google Drive API** → **Enable**.

## 2. The sign-in screen (consent screen)

1. Menu → **Google Auth Platform** (in older consoles: *APIs & Services → OAuth consent
   screen*) → **Get started**.
2. **App name:** `Waraqa`. **User support email:** your email. **Audience:** *External*.
   **Contact email:** your email. Agree and **Create**.
3. **Data access** → **Add or remove scopes**. Tick (or paste into "Manually add scopes"):
   - `https://www.googleapis.com/auth/drive.appdata` (Waraqa's own hidden folder only)
   - `openid` and `.../auth/userinfo.email` (to show which account is signed in)

   **Update**, then **Save**. All three are *non-sensitive*, so Google doesn't need to review
   the app.
4. **Audience** → **Publish app** → confirm, so the status says **In production**. While it's in
   *Testing*, sign-ins stop working after 7 days and you'd have to sign in again every week.

## 3. The Windows client

1. **Clients** → **Create client** → **Application type:** *Desktop app* → name
   `Waraqa Windows` → **Create**.
2. Copy the **Client ID** (ends in `.apps.googleusercontent.com`) and the **Client secret**
   (starts with `GOCSPX-`). You can see them again later by opening the client.

## 4. The Android client

1. You need the **SHA-1 fingerprint** of the key the APK is signed with: the upload key from
   [install-android.md](install-android.md). In PowerShell:

   ```powershell
   & "$env:JAVA_HOME\bin\keytool.exe" -list -v -keystore "$env:USERPROFILE\waraqa-upload.jks" -alias upload
   ```

   Type the keystore password and copy the line that starts with `SHA1:`.
2. **Clients** → **Create client** → **Application type:** *Android* → name `Waraqa Android`,
   **Package name** `com.waraqa.app`, paste the **SHA-1** → **Create**.
3. Open the new client → **Advanced settings** → tick **Enable custom URI scheme** → **Save**.
   (After signing in, the browser sends the phone back to the app through
   `com.waraqa.app:/oauth2redirect`. Google switches this off by default for new Android
   clients and prefers its own Android library; Waraqa uses the browser instead, see ADR 0014.)
4. Copy this client's **Client ID**.

## 5. Put them in the app

Open `apps/client/src-tauri/src/auth.rs` and fill in the three empty strings near the top:

```rust
#[cfg(desktop)]
const CLIENT_ID: &str = "<Windows client ID>";

#[cfg(desktop)]
const CLIENT_SECRET: &str = "<Windows client secret>";

#[cfg(mobile)]
const CLIENT_ID: &str = "<Android client ID>";
```

Then restart `pnpm tauri dev` (and rebuild the APK for the phone). In the app: **Settings →
Google Drive sync → Sign in with Google**.

If you push the code to GitHub, it may warn that the client secret looks like a secret. For an
installed app it isn't one (see above), so you can allow it, or keep the repository private.

## Signing in

- The browser shows Google's sign-in, then a page saying what Waraqa may do: *see, create and
  delete its own configuration data in your Google Drive*. That's the hidden app folder only;
  Waraqa can't see your other files.
- If Google shows **"Google hasn't verified this app"**, click **Advanced → Go to Waraqa**. It's
  your own app, so that's expected.

## Removing access

- On one device: **Settings → Google Drive sync → Sign out**.
- Everywhere: <https://myaccount.google.com/connections> → Waraqa → **Delete all connections**.
  Every device then has to sign in again.
- The synced data is in Waraqa's hidden folder in your Drive. To delete it: Google Drive on the
  web → ⚙ **Settings → Manage apps → Waraqa → Options → Delete hidden app data**. That only
  deletes the cloud copy; each device still has its own notes and uploads them again.
