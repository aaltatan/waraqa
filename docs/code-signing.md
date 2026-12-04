---
title: Code signing policy
nav_order: 11
---

# Code signing policy

Windows shows "Unknown publisher" and "Windows protected your PC" for installers that aren't
signed with a code-signing certificate. Waraqa is applying to the free
[SignPath Foundation](https://signpath.org/) program for open-source projects to fix that. Once
approved, every release says:

> Free code signing provided by [SignPath.io](https://signpath.io), certificate by
> [SignPath Foundation](https://signpath.org).

Until then, the installer is unsigned. Installing through winget (`winget install aaltatan.Waraqa`)
avoids the warning, because files downloaded by winget skip SmartScreen's check.

## How a release is signed

1. The installer is built by GitHub Actions from this repository
   ([`.github/workflows/windows-installer.yml`](https://github.com/aaltatan/waraqa/blob/main/.github/workflows/windows-installer.yml)),
   never on a personal computer, so the signed file comes from the published source.
2. The build is sent to SignPath, and a release is only signed after an approver confirms it.
3. The signed installer is attached to the release on GitHub.

## Team roles

| Role | Who |
|---|---|
| Committers and reviewers | [aaltatan](https://github.com/aaltatan) |
| Approvers | [aaltatan](https://github.com/aaltatan) |

All of them use two-factor sign-in on GitHub and SignPath.

## Privacy

Waraqa doesn't send any information to other computers, except to the user's own Google Drive
when the user turns on sync by signing in with Google. There is no Waraqa server, no analytics
and no tracking. See the [sync protocol](sync-protocol.md) for exactly what goes to Google Drive.
