//! The pieces of Windows the installer uses: language, folders, processes, shortcuts, messages.
use std::ffi::c_void;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, WPARAM};
use windows::Win32::Globalization::GetUserDefaultUILanguage;
use windows::Win32::Graphics::Dwm::{DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND, DwmSetWindowAttribute};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, HMONITOR, MONITORINFO};
use windows::Win32::System::Com::{
    CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree, IPersistFile,
};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Threading::{
    GetCurrentProcessId, OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE,
    PROCESS_TERMINATE, QueryFullProcessImageNameW, TerminateProcess, WaitForSingleObject,
};
use windows::Win32::UI::Shell::{
    FOLDERID_Desktop, FOLDERID_Programs, IShellLinkW, KF_FLAG_DEFAULT, SHCNE_ASSOCCHANGED, SHCNF_IDLIST,
    SHChangeNotify, SHGetKnownFolderPath, ShellLink,
};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GWL_EXSTYLE, GWL_STYLE, GetWindowLongW, GetWindowThreadProcessId, IsWindowVisible, MB_ICONERROR, MB_OK,
    MessageBoxW, PostMessageW, WM_CLOSE, WS_DISABLED, WS_EX_TOOLWINDOW,
};
use windows::core::{BOOL, GUID, HSTRING, Interface, PWSTR};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const DETACHED_PROCESS: u32 = 0x0000_0008;
const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;

/// "pt-BR" when Windows shows Portuguese, else "en": the app's two languages.
pub fn windows_language() -> &'static str {
    let lang = unsafe { GetUserDefaultUILanguage() };
    if lang & 0x3ff == 0x16 { "pt-BR" } else { "en" }
}

fn env_dir(var: &str, fallback: &[&str]) -> PathBuf {
    if let Some(v) = std::env::var_os(var) {
        return PathBuf::from(v);
    }
    let mut p = PathBuf::from(std::env::var_os("USERPROFILE").unwrap_or_default());
    p.extend(fallback);
    p
}

pub fn local_appdata() -> PathBuf {
    env_dir("LOCALAPPDATA", &["AppData", "Local"])
}

pub fn roaming_appdata() -> PathBuf {
    env_dir("APPDATA", &["AppData", "Roaming"])
}

pub fn temp() -> PathBuf {
    std::env::temp_dir()
}

fn known_folder(id: &GUID) -> Option<PathBuf> {
    unsafe {
        let p = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
        let path = p.to_string().ok().map(PathBuf::from);
        CoTaskMemFree(Some(p.0 as *const c_void));
        path
    }
}

/// The desktop, where Windows really keeps it (OneDrive may have moved it).
pub fn desktop() -> PathBuf {
    known_folder(&FOLDERID_Desktop).unwrap_or_else(|| env_dir("USERPROFILE", &[]).join("Desktop"))
}

/// The Start menu's Programs folder for this user.
pub fn start_menu() -> PathBuf {
    known_folder(&FOLDERID_Programs)
        .unwrap_or_else(|| roaming_appdata().join(r"Microsoft\Windows\Start Menu\Programs"))
}

/// A native message: only when the installer's own window can't open (no WebView2, for one).
pub fn message(title: &str, text: &str) {
    unsafe {
        MessageBoxW(None, &HSTRING::from(text), &HSTRING::from(title), MB_OK | MB_ICONERROR);
    }
}

/// Windows 11's rounded corners on a window without a frame (Windows 10 ignores it).
pub fn round_corners(hwnd: isize) {
    let pref = DWMWCP_ROUND;
    unsafe {
        let _ = DwmSetWindowAttribute(
            HWND(hwnd as *mut c_void),
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &pref as *const _ as *const c_void,
            size_of_val(&pref) as u32,
        );
    }
}

/// A monitor's work area (the screen less the taskbar): x, y, width, height.
pub fn work_area(hmonitor: isize) -> Option<(i32, i32, i32, i32)> {
    let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
    let ok = unsafe { GetMonitorInfoW(HMONITOR(hmonitor as *mut c_void), &mut info) }.as_bool();
    let r = info.rcWork;
    ok.then_some((r.left, r.top, r.right - r.left, r.bottom - r.top))
}

/// Starts a program that lives on after this one ends.
pub fn spawn_detached(exe: &Path, args: &[String]) -> std::io::Result<()> {
    Command::new(exe)
        .args(args)
        .current_dir(exe.parent().unwrap_or(Path::new(".")))
        .creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP)
        .spawn()
        .map(|_| ())
}

fn process_path(pid: u32) -> Option<PathBuf> {
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = vec![0u16; 1024];
        let mut n = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut n).is_ok();
        let _ = CloseHandle(h);
        ok.then(|| PathBuf::from(String::from_utf16_lossy(&buf[..n as usize])))
    }
}

/// Whether `path` is `dir` or inside it, ignoring case and slash direction.
pub fn inside(path: &Path, dir: &Path) -> bool {
    let norm = |x: &Path| x.to_string_lossy().to_lowercase().replace('/', "\\").trim_end_matches('\\').to_string();
    let (a, b) = (norm(path), norm(dir));
    a == b || a.starts_with(&format!("{b}\\"))
}

/// Processes running a program from inside `dir`, other than this one.
pub fn processes_in(dir: &Path) -> Vec<u32> {
    let me = unsafe { GetCurrentProcessId() };
    let mut pids = Vec::new();
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return pids;
        };
        let mut e = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        if Process32FirstW(snap, &mut e).is_ok() {
            loop {
                let pid = e.th32ProcessID;
                if pid != me && pid != 0 && process_path(pid).is_some_and(|p| inside(&p, dir)) {
                    pids.push(pid);
                }
                if Process32NextW(snap, &mut e).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snap);
    }
    pids
}

/// A window the player sees and could close. Apps also keep hidden helper windows (tao's event
/// window, the single-instance window): disabled tool windows, which must never get WM_CLOSE, or
/// the app can no longer process its own exit.
fn closable(hwnd: HWND) -> bool {
    unsafe {
        let style = GetWindowLongW(hwnd, GWL_STYLE) as u32;
        let ex = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        IsWindowVisible(hwnd).as_bool() && style & WS_DISABLED.0 == 0 && ex & WS_EX_TOOLWINDOW.0 == 0
    }
}

unsafe extern "system" fn close_if_owned(hwnd: HWND, pids: LPARAM) -> BOOL {
    let pids = unsafe { &*(pids.0 as *const Vec<u32>) };
    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    if pids.contains(&pid) && closable(hwnd) {
        let _ = unsafe { PostMessageW(Some(hwnd), WM_CLOSE, WPARAM(0), LPARAM(0)) };
    }
    true.into()
}

/// Asks these processes to close their windows, as the window's own close button would: the app
/// writes what it holds and ends.
pub fn ask_to_close(pids: &[u32]) {
    let list: Vec<u32> = pids.to_vec();
    unsafe {
        let _ = EnumWindows(Some(close_if_owned), LPARAM(&list as *const Vec<u32> as isize));
    }
}

/// Waits up to `ms` for a process to end. True if it has.
pub fn wait_for_exit(pid: u32, ms: u32) -> bool {
    unsafe {
        match OpenProcess(PROCESS_SYNCHRONIZE, false, pid) {
            Ok(h) => {
                let ended = WaitForSingleObject(h, ms).0 == 0;
                let _ = CloseHandle(h);
                ended
            }
            Err(_) => true, // already gone
        }
    }
}

/// Ends a process and waits for it (up to 3 s). Only after asking.
pub fn kill(pid: u32) {
    unsafe {
        if let Ok(h) = OpenProcess(PROCESS_TERMINATE | PROCESS_SYNCHRONIZE, false, pid) {
            let _ = TerminateProcess(h, 1);
            WaitForSingleObject(h, 3000);
            let _ = CloseHandle(h);
        }
    }
}

/// Closes whatever runs from `dir`: politely first, then for good after `patience_ms`.
/// Returns how many were running.
pub fn close_programs_in(dir: &Path, patience_ms: u32) -> usize {
    let pids = processes_in(dir);
    if pids.is_empty() {
        return 0;
    }
    ask_to_close(&pids);
    let deadline = std::time::Instant::now() + std::time::Duration::from_millis(patience_ms as u64);
    for &pid in &pids {
        let left = deadline.saturating_duration_since(std::time::Instant::now()).as_millis() as u32;
        if !wait_for_exit(pid, left) {
            kill(pid);
        }
    }
    pids.len()
}

unsafe extern "system" fn note_shown(hwnd: HWND, found: LPARAM) -> BOOL {
    let found = unsafe { &mut *(found.0 as *mut (Vec<u32>, bool)) };
    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    if found.0.contains(&pid) && closable(hwnd) {
        found.1 = true;
        return false.into();
    }
    true.into()
}

/// Waits up to `ms` for a program in `dir` to show a window. True if one did.
pub fn wait_for_window_in(dir: &Path, ms: u64) -> bool {
    let deadline = std::time::Instant::now() + std::time::Duration::from_millis(ms);
    while std::time::Instant::now() < deadline {
        let mut found = (processes_in(dir), false);
        if !found.0.is_empty() {
            unsafe {
                let _ = EnumWindows(Some(note_shown), LPARAM(&mut found as *mut (Vec<u32>, bool) as isize));
            }
            if found.1 {
                return true;
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(40));
    }
    false
}

/// A Start menu or desktop shortcut.
pub fn create_shortcut(lnk: &Path, target: &Path, description: &str) -> windows::core::Result<()> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        link.SetPath(&HSTRING::from(target.as_os_str()))?;
        if let Some(p) = target.parent() {
            link.SetWorkingDirectory(&HSTRING::from(p.as_os_str()))?;
        }
        link.SetIconLocation(&HSTRING::from(target.as_os_str()), 0)?;
        link.SetDescription(&HSTRING::from(description))?;
        if let Some(p) = lnk.parent() {
            let _ = std::fs::create_dir_all(p);
        }
        link.cast::<IPersistFile>()?.Save(&HSTRING::from(lnk.as_os_str()), true)?;
    }
    Ok(())
}

/// Explorer redraws icons and the installed apps list.
pub fn notify_explorer() {
    unsafe { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None) };
}

/// Today as YYYYMMDD, for "Installed on" in Windows' list of apps.
pub fn today() -> String {
    let st = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() };
    format!("{:04}{:02}{:02}", st.wYear, st.wMonth, st.wDay)
}

/// Deletes files and folders once this process has ended: a running .exe can't delete itself.
pub fn delete_after_exit(targets: &[PathBuf]) {
    let mut cmd = String::from("ping 127.0.0.1 -n 4 >nul");
    for t in targets {
        let s = t.display();
        cmd.push_str(&format!(" & rmdir /s /q \"{s}\" 2>nul & del /f /q \"{s}\" 2>nul"));
    }
    // raw_arg: the quotes reach cmd as written (args() would escape them as \").
    let _ = Command::new("cmd")
        .arg("/c")
        .raw_arg(&cmd)
        .creation_flags(CREATE_NO_WINDOW | DETACHED_PROCESS)
        .spawn();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inside_ignores_case_slashes_and_prefix_lookalikes() {
        let dir = Path::new(r"C:\Users\Orvane\AppData\Local\Programs\Reliquary");
        assert!(inside(Path::new(r"c:/users/orvane/appdata/local/programs/reliquary/reliquary.exe"), dir));
        assert!(inside(dir, dir));
        assert!(!inside(Path::new(r"C:\Users\Orvane\AppData\Local\Programs\Reliquary2\reliquary.exe"), dir));
    }
}
