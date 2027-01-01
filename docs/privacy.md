---
title: Privacy policy
---

# Privacy policy

*Last updated: 1 January 2027*

Waraqa is a free, open-source notes app for Windows and Android. It has no server of its own, no
accounts of its own, no ads, no analytics and no tracking. This page explains what happens to
your data.

## Your notes stay on your devices

Notes, groups, tags, reminders and settings are stored in a database on each of your devices.
Without signing in, nothing leaves the device.

## Google Drive sync (optional)

If you choose **Sign in with Google**, Waraqa asks Google for:

- **`drive.appdata`**: a hidden folder in your own Google Drive that only Waraqa can see. Waraqa
  can't see or open any other file in your Drive.
- **`openid` and `email`**: your email address, shown in Settings so you know which account is
  signed in.

Waraqa uses this only to copy your notes between your own devices. Your notes go directly from
your device to your Google Drive. They are never sent to the developer or to anyone else. If you
turn on end-to-end encryption in Settings, the Drive folder holds only encrypted data that Google
can't read either.

The sign-in token is kept in your device's secure storage (Windows Credential Manager, Android
Keystore), never in a file or a log.

Waraqa's use and transfer of information received from Google APIs adheres to the
[Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy),
including the Limited Use requirements.

## Removing your data

- **Sign out** in Settings to stop syncing on a device.
- To delete the copy in Google Drive: open [Google Drive](https://drive.google.com) → Settings →
  **Manage apps** → Waraqa → **Delete hidden app data**. To remove Waraqa's access, open
  [your Google Account's connections](https://myaccount.google.com/connections) and remove
  Waraqa.
- On Windows, uninstalling keeps your notes unless you tick **Delete the application data** in the
  uninstaller. If you kept them, delete the folder `%APPDATA%\com.waraqa.app` to remove them.
- On Android, uninstalling the app deletes the notes stored on that device.

## Contact

Questions: open an issue on [GitHub](https://github.com/aaltatan/waraqa/issues).
