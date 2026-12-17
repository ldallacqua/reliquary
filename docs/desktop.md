# The desktop app

How Reliquary's window starts, installs and updates itself, and how a release is made. The rules
for every change are in [AGENTS.md](../AGENTS.md).

## Starting

Every start opens a small splash first (`splash.html`, `src/splash/`), 320 × 360, without a frame.
The installer's update window is drawn as its double, in the same place, so an update flows into the
app as one screen.

1. The splash is made hidden and shows once its first frame is drawn (`splash_ready`, or after 1.5
   seconds anyway), never as an empty frame. It asks the backend to `start` (`src-tauri/src/lib.rs`).
2. In a release build, `start` looks for an update (`src-tauri/src/updates.rs`, `at_start`). If
   GitHub says within 5 seconds that there is one, it is downloaded (up to 2 minutes) and installed.
   The splash shows each step: checking, downloading with a percentage, installing. The installer
   ends the app and opens the new version. No answer, no network, or a failure opens the app as it
   is.
3. `start` makes the main window from its entry in `tauri.conf.json` (`create: false`, so it is not
   made at launch), unseen.
4. The main window calls `app_ready` once the player's data is loaded and its first screen has
   painted. It comes forward and the splash closes. If that takes more than 10 seconds, it is shown
   anyway.

A development build skips the update check. A second start brings the running window forward
(`tauri-plugin-single-instance`).

## Updates

Installed apps update from this repository's GitHub releases. The updater reads
`https://github.com/ldallacqua/reliquary/releases/latest/download/latest.json`, which `pnpm release`
uploads with each release. That is why the repository is public: a private repository's release
files cannot be downloaded without a token.

- **At a start:** as above, an update is installed before the app opens.
- **While the app is open:** it looks again 30 minutes after the start, then every hour. A newer
  version is downloaded quietly and kept. The title bar then shows a gold **Update** button. Its
  popover offers "Restart and update" or "Later". Nothing installs until the player says so;
  "Later" leaves it for the next start. Before installing, pending part marks are written to disk
  (`flushSave` in `src/lib/store.ts`).
- **Every update is signed.** The app holds the public key (`plugins.updater.pubkey` in
  `tauri.conf.json`) and refuses an installer that the matching private key did not sign.
- **Installing asks nothing:** the installer shows only a small progress window, drawn as the splash
  and in its place, then reopens the app ([below](#the-installer)).

To see the Update button without a release: in the browser preview, add `?update=0.9.0`; in
`pnpm app:dev`, set `RELIQUARY_UPDATE_STAND_IN=0.9.0`. Installing a stand-in fails on purpose, which
shows the error state.

## The installer

Reliquary has its own installer, `installer/` (the `reliquary-setup` crate): a small Rust program
with a WebView2 window, not NSIS. `pnpm app:build` and `pnpm release` run
`scripts/build-installer.mjs`, which builds the app (`tauri build --no-bundle`), then the installer
with the app inside it, compressed (`RELIQUARY_APP_EXE`, read by `installer/build.rs`). The result
is `release/Reliquary_<version>_x64-setup.exe`, one file. Its version comes from
`src-tauri/tauri.conf.json`, and its page is `installer/ui/index.html`, with the app's fonts inlined
at build time so it never touches the network.

**Run by hand**, it opens a 560 × 640 window in the app's look, in the language the app was set to
(else Windows'), with EN / PT at the top:

- **Nothing installed:** an introduction (the Foundry, the Mastery Helper, no ads), the folder it
  installs to with **Change**, a box for a desktop shortcut, and **Install**. The default folder is
  `%LOCALAPPDATA%\Programs\Reliquary`. A chosen folder gets `Reliquary` added unless it is already
  named that. A folder the player can't write to, such as Program Files, is refused on the folder
  row, and **Install** waits for another. Everything is for the current user: no administrator.
- **An older version installed:** the same screen with **Update**, in the installed folder (which
  can't be changed there: uninstall first to move it).
- **This version or a newer one installed:** **Open Reliquary** and **Reinstall**.
- While it installs, it shows its steps and a percentage. If Reliquary is open, it is asked to close
  (then ended after a few seconds) and opened again at the end. Otherwise the last screen offers
  **Open Reliquary**.

It writes `reliquary.exe` and `uninstall.exe` (a copy of itself) to the folder, a Start menu
shortcut (always) and a desktop one (if asked), and the entry in Windows' installed apps
(`HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Reliquary`). Over a version installed by
the old NSIS installer (0.2.x), it installs into that folder and removes NSIS's own registry key.
The player's data (`%APPDATA%\io.github.ldallacqua.reliquary`) is never touched by installing.

**Uninstalling**, from Windows' Settings or `uninstall.exe --uninstall`, opens the same window: the
folder, and "Delete my data too", unticked by default. It runs from a copy in `%TEMP%` (which
removes itself), closes Reliquary, and removes its files, its registry entry and the shortcuts that
point at it. A folder not named `Reliquary` keeps everything that isn't Reliquary's. `--quiet`
does it all without a window.

**From the updater**, the installer is run with `/P` (or `/S`), `/UPDATE`, `/R` and `/ARGS …`.
It installs into the installed folder without asking, in a 320 × 360 window that is the splash
drawn again: same place, same mark, "INSTALLING UPDATE · 62%" and the gold bar. It reopens the app
with the arguments given, and closes once the new splash is on screen, so nothing blinks. `/S`
shows no window. If installing fails, the old app is left whole and opens as it was. Each run logs
one line to `%TEMP%\Reliquary-Setup.log`.

WebView2 is part of Windows 11 and of every up-to-date Windows 10. Without it, a manual install says
so in a message box, and an update installs without a window.

Every screen can be seen in a browser: with `pnpm dev` running, open
http://localhost:1430/installer/ui/index.html (its header lists the URL parameters), or run
`node scripts/review-shots.mjs review/installer installer`.

The installer is not code-signed with a certificate, so Windows SmartScreen warns on the first run
of a downloaded installer: **More info → Run anyway**. Updates are not affected: they are checked
against the updater's own key.

## The signing key

The updater's private key signs every release. Without it, no update can ever be published to the
apps already installed. It lives outside the repository:

- `%USERPROFILE%\.tauri\reliquary.key` (private, password-less) and `reliquary.key.pub` (public; its
  contents are `plugins.updater.pubkey`).
- `pnpm release` reads it from `TAURI_SIGNING_PRIVATE_KEY` or `TAURI_SIGNING_PRIVATE_KEY_PATH` (in
  the environment or `.env.local`), else from that default path. `.env.example` lists the names.
- **Back it up** somewhere safe and private, such as a password manager. If it is lost, installed
  apps can't be updated: they would have to be reinstalled by hand from a build with a new key.
- Never commit it, print it, or paste it anywhere. A leaked key would let someone else publish an
  "update" that installed apps accept: make a new key, ship a release with the new public key, and
  revoke nothing else.

## Making a release

1. Raise the version in all three places: `package.json`, `src-tauri/Cargo.toml` and
   `src-tauri/tauri.conf.json` (then `cargo check` to update `Cargo.lock`). Use
   MAJOR.MINOR.PATCH; installed apps only take a version newer than theirs.
2. Commit, and push `main`.
3. Run `pnpm release` (add `--notes "…"` for notes other than the commit list). It refuses unless
   `main` is clean and matches GitHub, the three versions agree, and the version is newer than
   every release. It runs `pnpm check`, builds the signed installer, verifies the signature against
   the app's public key, writes `latest.json`, and publishes the tag `v<version>` with the
   installer, its `.sig` and `latest.json`. A copy of all three stays in `release/v<version>/`.
4. `pnpm release --dry-run` does all of it except publishing.

Never edit or replace a published release: installed apps may already have downloaded it. Fix
forward with a new version.

## Checking the desktop app

After a change to the window, the splash, the installer or updates:

1. `pnpm app:build`, then run `release/Reliquary_<version>_x64-setup.exe`. Install into a folder of
   your choice with **Change**, check that it opens the app, and that the app starts through the
   splash. Run it again: it says this version is installed.
2. Uninstall from Windows' Settings, with "Delete my data too" unticked, and check that no Start
   menu entry or shortcut is left, and that your data is.
3. For updates, install a released version, publish a newer one, and start the installed app. The
   splash shows the download, and the newer version opens. Check the version in Settings. Without
   publishing, run the installer with `/P /UPDATE /R /ARGS` while an installed app is open: the
   small window takes the splash's place and the app reopens.
4. To test a release build without touching your own data, set `RELIQUARY_DATA_DIR` to an empty
   folder before starting it.
