# OneDrive setup: register Waraqa with Microsoft (one time)

Waraqa syncs through each user's own OneDrive. To be allowed to ask people to sign in, the app
needs a free **app registration** in Microsoft Entra (Microsoft's sign-in service). You do this
once, as the developer; users never see it. It gives you a **client ID**: a public name for the
app, not a password, so it's fine to keep it in the code.

Takes about 10 minutes.

## 1. Open the portal

1. Go to <https://entra.microsoft.com> and sign in with your Microsoft account.
2. If it says you need a directory (tenant), or that personal accounts can't register apps:
   create a free Azure account at <https://azure.microsoft.com/free> with the same Microsoft
   account. That gives you a directory. Registering an app costs nothing. Then come back to
   step 1.

## 2. Register the app

1. In the left menu: **Entra ID** (or **Identity**) → **App registrations** → **New registration**.
2. **Name:** `Waraqa`.
3. **Supported account types:** *Accounts in any organizational directory (Any Microsoft Entra
   ID tenant - Multitenant) and personal Microsoft accounts (e.g. Skype, Xbox)*. This lets both
   personal accounts (outlook.com, hotmail, live) and work/school accounts sign in.
4. **Redirect URI:** platform **Public client/native (mobile & desktop)**, value
   `http://localhost` (no port: Windows sign-in picks a free port each time, and Microsoft
   accepts any port for `localhost`).
5. Click **Register**.
6. For the Android app: open **Authentication** → under *Mobile and desktop applications* click
   **Add URI**, enter `waraqa://auth` and **Save**. (After signing in, the browser sends the
   phone back to the app through this address.)
7. On the overview page, copy the **Application (client) ID** (looks like
   `1a2b3c4d-....`).

## 3. Permissions

1. Open **API permissions** → **Add a permission** → **Microsoft Graph** → **Delegated
   permissions**.
2. Tick `Files.ReadWrite.AppFolder`, `offline_access`, `openid` and `profile`. Click **Add
   permissions**.

`Files.ReadWrite.AppFolder` means Waraqa can only see its own folder (`Apps/Waraqa` in the
user's OneDrive), never the user's other files. `offline_access` lets it stay signed in.

Don't create a client secret: a desktop or phone app can't keep one secret, so Waraqa uses
PKCE instead (a one-time random code for each sign-in).

## 4. Put the client ID in the app

Open `apps/client/src-tauri/src/auth.rs` and replace the placeholder in this line with your
client ID:

```rust
const CLIENT_ID: &str = "00000000-0000-0000-0000-000000000000";
```

Then restart `pnpm tauri dev`. In the app: **Settings → OneDrive sync → Sign in**.

## Work and school accounts

Some organizations only allow apps an administrator has approved. If signing in with a work
account shows **"Need admin approval"**, an admin of that organization has to approve Waraqa.
Personal accounts never need this.

## Removing access

- On one device: **Settings → OneDrive sync → Sign out**.
- Everywhere: in your Microsoft account, go to **Privacy → Apps and services** (personal) or
  **My Apps** (work), and remove Waraqa. Every device then has to sign in again.
- The synced data is the `Apps/Waraqa` folder in your OneDrive. Deleting it deletes the cloud
  copy only; each device still has its own notes and uploads them again.
