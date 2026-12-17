//! Installing, updating and uninstalling: files, shortcuts and Windows' list of apps, for the
//! current user only (no administrator).
//!
//! The installed folder (by default %LOCALAPPDATA%\Programs\Reliquary, or where the player chose):
//!   reliquary.exe     the app
//!   uninstall.exe     a copy of this installer, which Windows' "Uninstall" runs
//! The player's data is the app's own, apart from the folder: %APPDATA%\<identifier> (part marks,
//! saved profile, catalog and art) and %LOCALAPPDATA%\<identifier> (the window's web data).
//!
//! Earlier versions were installed by Tauri's NSIS installer, to %LOCALAPPDATA%\Reliquary, under
//! the same entry in Windows' list of apps: an update finds them there and takes them over.
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde_json::{Value, json};
use winreg::RegKey;
use winreg::enums::{HKEY_CURRENT_USER, KEY_READ};

use crate::system;

pub const NAME: &str = "Reliquary";
pub const IDENTIFIER: &str = "io.github.ldallacqua.reliquary";
const PUBLISHER: &str = "ldallacqua";
const REPO: &str = "https://github.com/ldallacqua/reliquary";
const UNINSTALL_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Reliquary";
/// Where Tauri's NSIS installer (0.2.0 and 0.2.1) kept the folder; removed once taken over.
const NSIS_KEY: &str = r"Software\ldallacqua\Reliquary";
const EXE: &str = "reliquary.exe";
const UNINSTALLER: &str = "uninstall.exe";

pub fn default_root() -> PathBuf {
    system::local_appdata().join("Programs").join(NAME)
}

pub fn app_exe(root: &Path) -> PathBuf {
    root.join(EXE)
}

/// The app's data: (roaming: marks, profile, catalog, art), (local: the window's web data).
pub fn data_dirs() -> [PathBuf; 2] {
    [system::roaming_appdata().join(IDENTIFIER), system::local_appdata().join(IDENTIFIER)]
}

pub fn start_menu_shortcut() -> PathBuf {
    system::start_menu().join(format!("{NAME}.lnk"))
}

pub fn desktop_shortcut() -> PathBuf {
    system::desktop().join(format!("{NAME}.lnk"))
}

pub struct Installed {
    pub root: PathBuf,
    pub version: String,
}

/// What Windows' list of apps says is installed, if its folder still has the app.
pub fn installed() -> Option<Installed> {
    let key = RegKey::predef(HKEY_CURRENT_USER).open_subkey_with_flags(UNINSTALL_KEY, KEY_READ).ok()?;
    let location: String = key.get_value("InstallLocation").ok()?;
    let root = PathBuf::from(unquote(&location));
    app_exe(&root).exists().then(|| Installed { root, version: key.get_value("DisplayVersion").unwrap_or_default() })
}

/// NSIS wrote InstallLocation with quotes around it.
fn unquote(s: &str) -> &str {
    s.trim().trim_matches('"')
}

/// The language the app already uses (user.json), so the installer speaks it too.
pub fn saved_language() -> Option<String> {
    let text = fs::read_to_string(data_dirs()[0].join("user.json")).ok()?;
    let v: Value = serde_json::from_str(&text).ok()?;
    match v.get("language").and_then(Value::as_str) {
        Some(l @ ("en" | "pt-BR")) => Some(l.to_string()),
        _ => None,
    }
}

/// The language picked in the installer becomes the app's, the first time only: a player who
/// already has data keeps the language they set in the app.
pub fn set_first_language(lang: &str) {
    let dir = &data_dirs()[0];
    let file = dir.join("user.json");
    if (lang == "en" || lang == "pt-BR") && !file.exists() && fs::create_dir_all(dir).is_ok() {
        let _ = fs::write(file, json!({ "language": lang }).to_string());
    }
}

/// The folder the player picked, with "Reliquary" at the end: picking D:\Games installs to
/// D:\Games\Reliquary, never among the files already there.
pub fn normalize(chosen: &Path) -> PathBuf {
    let name = chosen.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
    if name == "reliquary" { chosen.to_path_buf() } else { chosen.join(NAME) }
}

/// Can this user write there without an administrator? (Program Files, for one, no.)
pub fn writable(root: &Path) -> bool {
    let mut p = root.to_path_buf();
    while !p.exists() {
        if !p.pop() {
            return false;
        }
    }
    let probe = p.join(format!(".reliquary-probe-{}", std::process::id()));
    let ok = fs::create_dir(&probe).is_ok();
    let _ = fs::remove_dir(&probe);
    ok
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// Counts what the decoder has read of the packed app, for the progress bar.
struct Counter<'a> {
    data: &'a [u8],
    pos: usize,
    on_read: &'a dyn Fn(f64),
    last: f64,
}

impl Read for Counter<'_> {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let n = buf.len().min(self.data.len() - self.pos);
        buf[..n].copy_from_slice(&self.data[self.pos..self.pos + n]);
        self.pos += n;
        let f = self.pos as f64 / self.data.len().max(1) as f64;
        if f - self.last >= 0.01 || f >= 1.0 {
            self.last = f;
            (self.on_read)(f);
        }
        Ok(n)
    }
}

/// Writes the app next to the old one, then swaps: a failure halfway leaves the old one whole.
fn write_app(root: &Path, payload: &[u8], on_read: &dyn Fn(f64)) -> Result<(), String> {
    let target = app_exe(root);
    let fresh = root.join(format!("{EXE}.new"));
    {
        let counter = Counter { data: payload, pos: 0, on_read, last: 0.0 };
        let mut decoder = zstd::stream::read::Decoder::new(counter).map_err(|e| format!("unpack: {e}"))?;
        let mut file = fs::File::create(&fresh).map_err(|e| format!("write {}: {e}", fresh.display()))?;
        std::io::copy(&mut decoder, &mut file).map_err(|e| format!("unpack: {e}"))?;
        file.flush().map_err(|e| e.to_string())?;
    }
    if fs::rename(&fresh, &target).is_ok() {
        return Ok(());
    }
    // Still in use (closing takes a moment): move the old one aside, it's deleted next time.
    let old = root.join(format!("{EXE}.old-{}", now()));
    fs::rename(&target, &old).map_err(|e| format!("{EXE} is in use: {e}"))?;
    fs::rename(&fresh, &target).map_err(|e| format!("{EXE}: {e}"))
}

/// Files an earlier install moved aside, and NSIS's leftovers, once nothing uses them.
fn tidy(root: &Path) {
    let Ok(entries) = fs::read_dir(root) else { return };
    for e in entries.flatten() {
        let name = e.file_name().to_string_lossy().to_lowercase();
        if name.starts_with(&format!("{EXE}.old-")) || name.starts_with(&format!("{UNINSTALLER}.old-")) {
            let _ = fs::remove_file(e.path());
        }
    }
}

/// This installer becomes the folder's uninstaller.
fn write_uninstaller(root: &Path) -> Result<(), String> {
    let me = std::env::current_exe().map_err(|e| e.to_string())?;
    let target = root.join(UNINSTALLER);
    if system::inside(&me, &target) {
        return Ok(());
    }
    if fs::copy(&me, &target).is_ok() {
        return Ok(());
    }
    let old = root.join(format!("{UNINSTALLER}.old-{}", now()));
    fs::rename(&target, &old).map_err(|e| format!("{UNINSTALLER} is in use: {e}"))?;
    fs::copy(&me, &target).map(|_| ()).map_err(|e| format!("{UNINSTALLER}: {e}"))
}

fn register(root: &Path, version: &str, size: u64) -> Result<(), String> {
    let (key, _) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(UNINSTALL_KEY).map_err(|e| e.to_string())?;
    let uninstaller = root.join(UNINSTALLER);
    let set = |n: &str, v: String| key.set_value(n, &v).map_err(|e| e.to_string());
    set("DisplayName", NAME.into())?;
    set("DisplayVersion", version.into())?;
    set("Publisher", PUBLISHER.into())?;
    set("DisplayIcon", format!("{},0", app_exe(root).display()))?;
    set("InstallLocation", root.display().to_string())?;
    set("UninstallString", format!("\"{}\" --uninstall", uninstaller.display()))?;
    set("QuietUninstallString", format!("\"{}\" --uninstall --quiet", uninstaller.display()))?;
    set("InstallDate", system::today())?;
    set("URLInfoAbout", REPO.into())?;
    let num = |n: &str, v: u32| key.set_value(n, &v).map_err(|e| e.to_string());
    num("NoModify", 1)?;
    num("NoRepair", 1)?;
    num("EstimatedSize", (size / 1024) as u32)?;
    let _ = RegKey::predef(HKEY_CURRENT_USER).delete_subkey_all(NSIS_KEY);
    Ok(())
}

pub struct Request {
    pub root: PathBuf,
    pub version: String,
    pub payload: &'static [u8],
    pub size: u64,
    /// Some(choice) on a first install; None keeps whatever desktop shortcut there is.
    pub desktop_shortcut: Option<bool>,
}

/// Installs or updates. `report` gets {t:"step", id, state, fraction?} for the page.
pub fn install(req: &Request, report: &dyn Fn(Value)) -> Result<Value, String> {
    if req.payload.len() < 1024 {
        return Err("this installer was built without the app inside (run pnpm app:build)".into());
    }
    let before = installed();
    let moving_from = before.as_ref().map(|b| b.root.clone()).filter(|old| !system::inside(old, &req.root));

    // 1. Close what runs from the folder (an update's app is already closing by itself).
    let running = system::processes_in(&req.root);
    if !running.is_empty() {
        report(json!({"t": "step", "id": "close", "state": "running"}));
        system::close_programs_in(&req.root, 5000);
        report(json!({"t": "step", "id": "close", "state": "ok"}));
    }

    // 2. The app, and this installer as its uninstaller.
    report(json!({"t": "step", "id": "files", "state": "running", "fraction": 0.0}));
    fs::create_dir_all(&req.root).map_err(|e| format!("create {}: {e}", req.root.display()))?;
    write_app(&req.root, req.payload, &|f| {
        report(json!({"t": "step", "id": "files", "state": "running", "fraction": f}))
    })?;
    write_uninstaller(&req.root)?;
    tidy(&req.root);
    report(json!({"t": "step", "id": "files", "state": "ok"}));

    // 3. Shortcuts and Windows' list of apps.
    report(json!({"t": "step", "id": "shortcuts", "state": "running"}));
    let exe = app_exe(&req.root);
    system::create_shortcut(&start_menu_shortcut(), &exe, NAME).map_err(|e| format!("Start menu: {e}"))?;
    let desktop = desktop_shortcut();
    match req.desktop_shortcut {
        Some(true) => system::create_shortcut(&desktop, &exe, NAME).map_err(|e| format!("desktop: {e}"))?,
        Some(false) => {}
        // An update refreshes the one the player kept (it may point at an old folder).
        None if desktop.exists() => system::create_shortcut(&desktop, &exe, NAME).map_err(|e| format!("desktop: {e}"))?,
        None => {}
    }
    register(&req.root, &req.version, req.size)?;
    system::notify_explorer();
    report(json!({"t": "step", "id": "shortcuts", "state": "ok"}));

    // A reinstall somewhere else: the old folder goes, with nothing running from it.
    if let Some(old) = moving_from {
        system::close_programs_in(&old, 3000);
        remove_folder(&old);
    }
    Ok(json!({ "root": req.root, "updatedFrom": before.map(|b| b.version), "wasRunning": !running.is_empty() }))
}

/// Opens the installed app (the "Open Reliquary" button, and after an update).
pub fn open(root: &Path, args: &[String]) -> Result<(), String> {
    system::spawn_detached(&app_exe(root), args).map_err(|e| e.to_string())
}

/// Deletes an install folder: whole if it is named Reliquary, as this installer makes them;
/// otherwise only Reliquary's own files in it, in case Windows' list pointed somewhere shared.
fn remove_folder(root: &Path) -> bool {
    let ours = root.file_name().is_some_and(|n| n.to_string_lossy().eq_ignore_ascii_case(NAME));
    if ours {
        return delete(root);
    }
    let mut all = true;
    if let Ok(entries) = fs::read_dir(root) {
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().to_lowercase();
            if name == EXE || name == UNINSTALLER || name.starts_with(&format!("{EXE}.")) || name.starts_with(&format!("{UNINSTALLER}.")) {
                all &= delete(&e.path());
            }
        }
    }
    let _ = fs::remove_dir(root); // only if nothing else is in it
    all
}

fn delete(p: &Path) -> bool {
    for _ in 0..20 {
        let r = if p.is_dir() { fs::remove_dir_all(p) } else { fs::remove_file(p) };
        if r.is_ok() || !p.exists() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    !p.exists()
}

/// Uninstalls. Runs from a copy in %TEMP%, since the uninstaller is in the folder it deletes.
pub fn uninstall(root: &Path, delete_data: bool, report: &dyn Fn(Value)) -> Result<Value, String> {
    report(json!({"t": "step", "id": "close", "state": "running"}));
    system::close_programs_in(root, 5000);
    report(json!({"t": "step", "id": "close", "state": "ok"}));

    report(json!({"t": "step", "id": "files", "state": "running"}));
    let exe = app_exe(root);
    for lnk in [start_menu_shortcut(), desktop_shortcut()] {
        if lnk.exists() && shortcut_points_to(&lnk, &exe) {
            let _ = fs::remove_file(&lnk);
        }
    }
    let mut leftover = Vec::new();
    if root.exists() && !remove_folder(root) {
        leftover.push(root.display().to_string());
    }
    let data = data_dirs();
    if delete_data {
        for d in &data {
            if d.exists() && !delete(d) {
                leftover.push(d.display().to_string());
            }
        }
    }
    report(json!({"t": "step", "id": "files", "state": if leftover.is_empty() {"ok"} else {"warn"}}));

    report(json!({"t": "step", "id": "registry", "state": "running"}));
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let _ = hkcu.delete_subkey_all(UNINSTALL_KEY);
    let _ = hkcu.delete_subkey_all(NSIS_KEY);
    system::notify_explorer();
    report(json!({"t": "step", "id": "registry", "state": "ok"}));

    let kept = (!delete_data && data[0].exists()).then(|| data[0].display().to_string());
    Ok(json!({ "leftover": leftover, "dataKept": kept }))
}

/// A shortcut named Reliquary is ours to delete only if it opens this folder's app. Shortcuts
/// are binary, but the target path is in them as UTF-16.
fn shortcut_points_to(lnk: &Path, exe: &Path) -> bool {
    let Ok(bytes) = fs::read(lnk) else { return false };
    let wide: Vec<u16> = bytes.as_chunks::<2>().0.iter().map(|c| u16::from_le_bytes(*c)).collect();
    let text = String::from_utf16_lossy(&wide).to_lowercase();
    let narrow = String::from_utf8_lossy(&bytes).to_lowercase();
    let target = exe.display().to_string().to_lowercase();
    text.contains(&target) || narrow.contains(&target)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_picked_folder_gets_its_own_reliquary_folder() {
        assert_eq!(normalize(Path::new(r"D:\Games")), PathBuf::from(r"D:\Games\Reliquary"));
        assert_eq!(normalize(Path::new(r"D:\Games\reliquary")), PathBuf::from(r"D:\Games\reliquary"));
        assert_eq!(normalize(Path::new(r"D:\")), PathBuf::from(r"D:\Reliquary"));
    }

    #[test]
    fn nsis_install_locations_lose_their_quotes() {
        assert_eq!(unquote("\"C:\\Users\\Orvane\\AppData\\Local\\Reliquary\""), r"C:\Users\Orvane\AppData\Local\Reliquary");
        assert_eq!(unquote(r"C:\Apps\Reliquary"), r"C:\Apps\Reliquary");
    }

    #[test]
    fn a_new_install_goes_to_the_users_programs_folder() {
        assert!(default_root().ends_with(r"Programs\Reliquary"));
    }
}
