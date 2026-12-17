//! Reliquary's installer (docs/desktop.md, "The installer"). One program, three ways in:
//!
//!   Reliquary_<v>_x64-setup.exe              the installer's window: install, update, reinstall
//!                                [--lang en|pt-BR]
//!   ... /P /UPDATE /R /ARGS <args>           what the app's updater runs: updates where it is
//!                                            installed in a compact window, then reopens the app
//!                                            (/S: no window at all)
//!   uninstall.exe --uninstall [--quiet] [--delete-data] [--root DIR]
//!                                            what Windows' "Uninstall" runs
//!
//! Everything happens for the current user, without an administrator.
#![cfg_attr(not(test), windows_subsystem = "windows")]

mod install;
mod system;
mod window;

use std::cmp::Ordering;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering as Atomic};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{Value, json};

static PAYLOAD: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/app.zst"));
const VERSION: &str = env!("RELIQUARY_VERSION");
const APP_SIZE: &str = env!("RELIQUARY_APP_SIZE");

fn app_size() -> u64 {
    APP_SIZE.parse().unwrap_or(0)
}

fn request(root: PathBuf, desktop_shortcut: Option<bool>) -> install::Request {
    install::Request { root, version: VERSION.into(), payload: PAYLOAD, size: app_size(), desktop_shortcut }
}

/// The command line, as the three callers write it.
#[derive(Debug, Default, PartialEq)]
struct Args {
    uninstall: bool,
    quiet: bool,
    delete_data: bool,
    root: Option<PathBuf>,
    lang: Option<String>,
    /// /P (passive: the compact window) or /S (silent): an update from the app.
    passive: bool,
    silent: bool,
    /// /R: open the app afterwards, with what follows /ARGS.
    restart: bool,
    app_args: Vec<String>,
}

fn parse(args: &[String]) -> Args {
    let mut a = Args::default();
    let mut it = args.iter();
    while let Some(arg) = it.next() {
        match arg.as_str() {
            "--uninstall" => a.uninstall = true,
            "--quiet" => a.quiet = true,
            "--delete-data" => a.delete_data = true,
            "--root" => a.root = it.next().map(PathBuf::from),
            "--lang" => a.lang = it.next().cloned(),
            "/P" | "/p" => a.passive = true,
            "/S" | "/s" => a.silent = true,
            "/R" | "/r" => a.restart = true,
            "/ARGS" => {
                a.app_args = it.by_ref().cloned().collect();
                break;
            }
            _ => {} // /UPDATE and anything else NSIS took
        }
    }
    a
}

/// "0.10.0" > "0.9.2"
fn compare(a: &str, b: &str) -> Ordering {
    let n = |s: &str| s.split('.').map(|p| p.trim().parse::<u64>().unwrap_or(0)).collect::<Vec<_>>();
    n(a).cmp(&n(b))
}

/// The window's language: asked for, else the app's, else Windows'.
fn language(asked: Option<&str>) -> String {
    match asked {
        Some(l @ ("en" | "pt-BR")) => l.to_string(),
        _ => install::saved_language().unwrap_or_else(|| system::windows_language().to_string()),
    }
}

fn log(text: &str) {
    let _ = std::fs::write(system::temp().join("Reliquary-Setup.log"), text);
}

fn web_data(name: &str) -> PathBuf {
    system::temp().join(format!("reliquary-{name}-{}", std::process::id()))
}

/// The WebView2 folder, deleted once the window has closed (its processes take a moment).
fn clean_web_data(p: &Path) {
    for _ in 0..20 {
        if std::fs::remove_dir_all(p).is_ok() || !p.exists() {
            return;
        }
        std::thread::sleep(Duration::from_millis(150));
    }
}

fn no_window(lang: &str, error: &str) -> ! {
    let text = if lang == "pt-BR" {
        format!("Não deu para abrir o instalador do Reliquary: {error}\n\nEle precisa do Microsoft Edge WebView2, que já vem no Windows 11.")
    } else {
        format!("Reliquary's installer couldn't open: {error}\n\nIt needs Microsoft Edge WebView2, which comes with Windows 11.")
    };
    system::message("Reliquary", &text);
    std::process::exit(1);
}

fn main() {
    let raw: Vec<String> = std::env::args().skip(1).collect();
    let args = parse(&raw);
    let code = if args.uninstall {
        uninstall(&args)
    } else if args.passive || args.silent {
        update(&args)
    } else {
        setup(&args)
    };
    std::process::exit(code);
}

/// An update from the app: where it is installed, without questions, then the app again.
fn update(args: &Args) -> i32 {
    let installed = install::installed();
    let root = installed.as_ref().map(|i| i.root.clone()).unwrap_or_else(install::default_root);
    let finish = |ok: bool, detail: &str| finish_update(args, &root, ok, detail, false);
    if args.silent {
        return match install::install(&request(root.clone(), None), &|_| {}) {
            Ok(_) => finish(true, &root.display().to_string()),
            Err(e) => finish(false, &e),
        };
    }

    let lang = language(args.lang.as_deref());
    let outcome: Arc<Mutex<Option<Result<(), String>>>> = Arc::new(Mutex::new(None));
    let started = Arc::new(AtomicBool::new(false));
    let reopened = Arc::new(AtomicBool::new(false));
    let web = web_data("update");
    let init = json!({ "mode": "auto", "lang": lang, "version": VERSION });
    let (o, s, r, re) = (outcome.clone(), started.clone(), root.clone(), reopened.clone());
    let (restart, app_args) = (args.restart, args.app_args.clone());
    let run = window::run(window::Options { compact: true, init, web_data: web.clone() }, move |v, h| {
        if v.get("t").and_then(Value::as_str) != Some("ready") || s.swap(true, Atomic::SeqCst) {
            return; // nothing to choose and nothing to close mid-update
        }
        let (h, o, r, re, app_args) = (h.clone(), o.clone(), r.clone(), re.clone(), app_args.clone());
        std::thread::spawn(move || {
            let report = |m: Value| h.send(m);
            let result = install::install(&request(r.clone(), None), &report);
            let ok = result.is_ok();
            h.send(json!({"t": "done", "ok": ok}));
            *o.lock().unwrap() = Some(result.map(|_| ()));
            if ok {
                // The bar reaches its end, then the app opens and its splash takes this window's
                // place: this one closes only once the splash is on screen, so nothing blinks.
                std::thread::sleep(Duration::from_millis(250));
                if restart && install::open(&r, &app_args).is_ok() {
                    re.store(true, Atomic::SeqCst);
                    system::wait_for_window_in(&r, 6000);
                }
            } else {
                // A failure stays readable a moment; then the old app opens as it was.
                std::thread::sleep(Duration::from_millis(2600));
            }
            h.close();
        });
    });
    clean_web_data(&web);
    if run.is_err() && !started.load(Atomic::SeqCst) {
        // No window (no WebView2?): update without one.
        return match install::install(&request(root.clone(), None), &|_| {}) {
            Ok(_) => finish(true, &root.display().to_string()),
            Err(e) => finish(false, &e),
        };
    }
    let opened = reopened.load(Atomic::SeqCst);
    match outcome.lock().unwrap().take() {
        Some(Ok(())) => finish_update(args, &root, true, &root.display().to_string(), opened),
        Some(Err(e)) => finish_update(args, &root, false, &e, opened),
        None => finish_update(args, &root, false, "the window closed before installing", opened),
    }
}

fn finish_update(args: &Args, root: &Path, ok: bool, detail: &str, opened: bool) -> i32 {
    log(&format!("Reliquary {VERSION}: {} {detail}", if ok { "installed in" } else { "not installed:" }));
    // A failed update leaves the old app whole: it opens as it was.
    if args.restart && !opened && install::app_exe(root).exists() {
        let _ = install::open(root, &args.app_args);
    }
    if ok { 0 } else { 1 }
}

/// The installer's window.
fn setup(args: &Args) -> i32 {
    let lang = language(args.lang.as_deref());
    let installed = install::installed();
    let state = match &installed {
        None => "new",
        Some(i) => match compare(&i.version, VERSION) {
            Ordering::Less => "update",
            Ordering::Equal => "same",
            Ordering::Greater => "newer",
        },
    };
    let start_root = args
        .root
        .clone()
        .or_else(|| installed.as_ref().map(|i| i.root.clone()))
        .unwrap_or_else(install::default_root);
    let init = json!({
        "mode": "setup",
        "state": state,
        "lang": lang,
        "version": VERSION,
        "installedVersion": installed.as_ref().map(|i| i.version.clone()),
        "folder": start_root,
        "canChangeFolder": installed.is_none(),
        "size": app_size(),
        "hasData": install::data_dirs()[0].exists(),
    });

    let root = Arc::new(Mutex::new(start_root));
    let busy = Arc::new(AtomicBool::new(false));
    let web = web_data("setup");
    let run = window::run(window::Options { compact: false, init, web_data: web.clone() }, move |v, h| {
        match v.get("t").and_then(Value::as_str).unwrap_or("") {
            "folder_picked" => {
                let chosen = PathBuf::from(v.get("folder").and_then(Value::as_str).unwrap_or(""));
                let p = install::normalize(&chosen);
                let ok = install::writable(&p);
                if ok {
                    *root.lock().unwrap() = p.clone();
                }
                h.send(json!({"t": "folder", "folder": p, "ok": ok}));
            }
            "install" => {
                if busy.swap(true, Atomic::SeqCst) {
                    return;
                }
                let r = root.lock().unwrap().clone();
                let (h, busy) = (h.clone(), busy.clone());
                let lang = v.get("lang").and_then(Value::as_str).map(str::to_string);
                // The checkbox only shows on a first install; an update keeps what is there.
                let desktop = v.get("desktop").and_then(Value::as_bool);
                std::thread::spawn(move || {
                    let report = |m: Value| h.send(m);
                    match install::install(&request(r.clone(), desktop), &report) {
                        Ok(result) => {
                            if let Some(l) = lang {
                                install::set_first_language(&l);
                            }
                            // It was open before the update: it opens again, as it was.
                            let reopened = result["wasRunning"].as_bool() == Some(true)
                                && install::open(&r, &[]).is_ok();
                            h.send(json!({"t": "done", "ok": true, "result": result, "reopened": reopened}));
                        }
                        Err(e) => h.send(json!({"t": "done", "ok": false, "error": e})),
                    }
                    busy.store(false, Atomic::SeqCst);
                });
            }
            "open" => {
                let r = root.lock().unwrap().clone();
                let _ = install::open(&r, &[]);
                h.close();
            }
            "close" | "quit" => {
                if busy.load(Atomic::SeqCst) {
                    h.send(json!({"t": "busy"}));
                } else {
                    h.close();
                }
            }
            _ => {}
        }
    });
    clean_web_data(&web);
    if let Err(e) = run {
        no_window(&lang, &e);
    }
    0
}

/// Uninstalling: from a copy in %TEMP%, since the uninstaller sits in the folder it deletes.
fn uninstall(args: &Args) -> i32 {
    let me = std::env::current_exe().unwrap_or_default();
    let root = args
        .root
        .clone()
        .or_else(|| install::installed().map(|i| i.root))
        .or_else(|| me.parent().map(Path::to_path_buf))
        .unwrap_or_default();
    if system::inside(&me, &root) {
        let copy = system::temp().join(format!("Reliquary-uninstall-{}.exe", std::process::id()));
        if std::fs::copy(&me, &copy).is_err() {
            return 1;
        }
        let mut next = vec!["--uninstall".to_string(), "--root".into(), root.display().to_string()];
        for (flag, on) in [("--quiet", args.quiet), ("--delete-data", args.delete_data)] {
            if on {
                next.push(flag.into());
            }
        }
        if let Some(l) = &args.lang {
            next.extend(["--lang".into(), l.clone()]);
        }
        return if system::spawn_detached(&copy, &next).is_ok() { 0 } else { 1 };
    }
    // From here on this is the copy in %TEMP%: it deletes itself once done.
    let code = if args.quiet { quiet_uninstall(&root, args.delete_data) } else { uninstall_window(&root, args) };
    if system::inside(&me, &system::temp()) {
        system::delete_after_exit(&[me]);
    }
    code
}

fn quiet_uninstall(root: &Path, delete_data: bool) -> i32 {
    match install::uninstall(root, delete_data, &|_| {}) {
        Ok(_) => 0,
        Err(e) => {
            log(&format!("Reliquary not uninstalled: {e}"));
            1
        }
    }
}

fn uninstall_window(root: &Path, args: &Args) -> i32 {
    let lang = language(args.lang.as_deref());
    let installed = install::installed();
    let init = json!({
        "mode": "uninstall",
        "lang": lang,
        "version": installed.as_ref().map(|i| i.version.clone()).unwrap_or_else(|| VERSION.into()),
        "folder": root,
        "dataFolder": install::data_dirs()[0],
        "hasData": install::data_dirs()[0].exists(),
    });
    let busy = Arc::new(AtomicBool::new(false));
    let web = web_data("uninstall");
    let root = root.to_path_buf();
    let run = window::run(window::Options { compact: false, init, web_data: web.clone() }, move |v, h| {
        match v.get("t").and_then(Value::as_str).unwrap_or("") {
            "uninstall" => {
                if busy.swap(true, Atomic::SeqCst) {
                    return;
                }
                let delete_data = v.get("deleteData").and_then(Value::as_bool).unwrap_or(false);
                let (h, busy, r) = (h.clone(), busy.clone(), root.clone());
                std::thread::spawn(move || {
                    let report = |m: Value| h.send(m);
                    match install::uninstall(&r, delete_data, &report) {
                        Ok(result) => h.send(json!({"t": "done", "ok": true, "result": result})),
                        Err(e) => h.send(json!({"t": "done", "ok": false, "error": e})),
                    }
                    busy.store(false, Atomic::SeqCst);
                });
            }
            "close" | "quit" => {
                if busy.load(Atomic::SeqCst) {
                    h.send(json!({"t": "busy"}));
                } else {
                    h.close();
                }
            }
            _ => {}
        }
    });
    clean_web_data(&web);
    if let Err(e) = run {
        no_window(&lang, &e);
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(s: &[&str]) -> Args {
        parse(&s.iter().map(|x| x.to_string()).collect::<Vec<_>>())
    }

    #[test]
    fn reads_what_the_apps_updater_passes() {
        // tauri-plugin-updater: nsis_args (/P), /UPDATE, /R, then /ARGS and the app's own arguments.
        let a = args(&["/P", "/UPDATE", "/R", "/ARGS", "--flag", "value"]);
        assert!(a.passive && a.restart && !a.silent && !a.uninstall);
        assert_eq!(a.app_args, vec!["--flag", "value"]);
        assert!(args(&["/S", "/UPDATE"]).silent);
    }

    #[test]
    fn reads_what_windows_uninstall_passes() {
        let a = args(&["--uninstall", "--quiet", "--root", r"D:\Games\Reliquary"]);
        assert!(a.uninstall && a.quiet && !a.delete_data);
        assert_eq!(a.root, Some(PathBuf::from(r"D:\Games\Reliquary")));
    }

    #[test]
    fn no_arguments_is_the_installer_window() {
        assert_eq!(args(&[]), Args::default());
    }

    #[test]
    fn versions_compare_as_numbers() {
        assert_eq!(compare("0.10.0", "0.9.2"), Ordering::Greater);
        assert_eq!(compare("0.2.1", "0.2.1"), Ordering::Equal);
        assert_eq!(compare("0.2.1", "0.3.0"), Ordering::Less);
    }
}
