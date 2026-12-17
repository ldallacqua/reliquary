# The desktop app

How Reliquary's window starts, installs and updates itself, and how a release is made. The rules
for every change are in [AGENTS.md](../AGENTS.md).

## Starting

Every start opens a small splash first (`splash.html`, `src/splash/`), 320 × 360, without a frame,
drawn like the installer's window, so installing flows into the app as one screen.

1. The splash asks the backend to `start` (`src-tauri/src/lib.rs`).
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
- **Installing is passive:** the installer shows only its progress window, with no questions.

To see the Update button without a release: in the browser preview, add `?update=0.9.0`; in
`pnpm app:dev`, set `RELIQUARY_UPDATE_STAND_IN=0.9.0`. Installing a stand-in fails on purpose, which
shows the error state.

## The installer

`pnpm app:build` and `pnpm release` make an NSIS installer from
`src-tauri/installer/installer.nsi`. That file is Tauri's own template from the Tauri CLI 2.12.6
(`crates/tauri-bundler/src/bundle/windows/nsis/installer.nsi`), with every change marked
`Reliquary:`:

- It never asks anything. It always runs as Tauri's passive mode does, installs for the current
  user (no administrator prompt) into `%LOCALAPPDATA%\Reliquary`, and adds Start menu and desktop
  shortcuts.
- Its only window is drawn as the splash: no frame, 320 × 360 at the center of the screen, rounded
  corners, Reliquary's mark, the line "INSTALLING RELIQUARY" (or "INSTALANDO O RELIQUARY", from
  Windows' language) and a thin gold bar, on the app's void background.
- When it finishes, it opens Reliquary. After an update it opens it with the arguments the updater
  gave it.

When the Tauri CLI is upgraded, take its new template, make the same marked changes again, and
check the result (below). The WebView2 runtime is installed by its bootstrapper if Windows lacks it
(`webviewInstallMode: downloadBootstrapper`).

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

1. `pnpm app:build`, then run `…/release/bundle/nsis/Reliquary_<version>_x64-setup.exe`. Check
   that its window is the branded one, that it opens the app, and that the app starts through the
   splash.
2. Uninstall from Windows' Settings and check that it leaves no Start menu entry or shortcut.
3. For updates, install a released version, publish a newer one, and start the installed app. The
   splash shows the download, and the newer version opens. Check the version in Settings.
4. To test a release build without touching your own data, set `RELIQUARY_DATA_DIR` to an empty
   folder before starting it.
