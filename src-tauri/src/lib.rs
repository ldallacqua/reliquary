//! Reliquary desktop backend. Everything that needs the network or the disk lives here; the
//! React UI calls these commands and owns all presentation and mastery math.

pub mod catalog;
pub mod error;
pub mod gamelog;
pub mod http;
mod images;
pub mod inventory;
pub mod market;
pub mod profile;
mod updates;
mod watcher;

use std::{
    path::PathBuf,
    sync::{Arc, Mutex},
    time::Duration,
};

use serde_json::Value;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::{
    catalog::Catalog,
    error::{CmdError, CmdResult},
    inventory::InventorySnapshot,
    market::{MarketIndex, MarketPrice, MarketState},
    profile::{LogHint, ProfileSnapshot, ProfileState},
    updates::{Step, Updates},
    watcher::{Hearing, Watcher},
};

/// How long the main window may take to say its first screen is drawn before it is shown anyway.
const SHOW_AT_MOST: Duration = Duration::from_secs(10);
/// The same for the splash: it shows once drawn, never as an empty frame.
const SPLASH_AT_MOST: Duration = Duration::from_millis(1500);

pub struct AppState {
    data_dir: PathBuf,
    agent: ureq::Agent,
    profile: ProfileState,
    market: MarketState,
    /// Held while the inventory is saved or deleted.
    saving: Mutex<()>,
    watcher: Watcher,
}

type Shared<'a> = State<'a, Arc<AppState>>;

/// Runs blocking work (network, disk, big JSON) off the async runtime.
async fn blocking<T, F>(state: &Shared<'_>, f: F) -> CmdResult<T>
where
    T: Send + 'static,
    F: FnOnce(&AppState) -> CmdResult<T> + Send + 'static,
{
    let app = Arc::clone(state.inner());
    tauri::async_runtime::spawn_blocking(move || f(&app))
        .await
        .map_err(|e| CmdError::new("internal", e.to_string()))?
}

#[tauri::command]
async fn catalog_cached(state: Shared<'_>) -> CmdResult<Option<Catalog>> {
    blocking(&state, |s| Ok(catalog::read_cached(&s.data_dir))).await
}

#[tauri::command]
async fn catalog_refresh(state: Shared<'_>) -> CmdResult<Catalog> {
    blocking(&state, |s| catalog::refresh(&s.agent, &s.data_dir)).await
}

#[tauri::command]
async fn profile_cached(state: Shared<'_>) -> CmdResult<Option<ProfileSnapshot>> {
    blocking(&state, |s| Ok(profile::read_cached(&s.data_dir))).await
}

#[tauri::command]
async fn profile_sync(state: Shared<'_>, account_id: String, platform: String) -> CmdResult<ProfileSnapshot> {
    blocking(&state, move |s| profile::fetch(&s.agent, &s.profile, &s.data_dir, &account_id, &platform)).await
}

#[tauri::command]
async fn profile_import(state: Shared<'_>, raw: String) -> CmdResult<ProfileSnapshot> {
    blocking(&state, move |s| profile::import(&s.data_dir, &raw)).await
}

#[tauri::command]
fn profile_cooldown(state: Shared<'_>) -> Option<u64> {
    state.profile.wait_secs()
}

#[tauri::command]
async fn profile_detect() -> LogHint {
    tauri::async_runtime::spawn_blocking(profile::detect_from_log)
        .await
        .unwrap_or(LogHint { log_found: false, display_name: None, account_id: None })
}

#[tauri::command]
async fn inventory_cached(state: Shared<'_>) -> CmdResult<Option<InventorySnapshot>> {
    blocking(&state, |s| Ok(inventory::read_cached(&s.data_dir))).await
}

/// Whether the arrival of the inventory can be noticed now (watcher.rs). The readings themselves
/// reach the UI as `inventory` events.
#[tauri::command]
fn inventory_hearing(state: Shared<'_>) -> Hearing {
    state.watcher.hearing()
}

#[tauri::command]
async fn inventory_clear(state: Shared<'_>) -> CmdResult<()> {
    blocking(&state, |s| {
        let _one_at_a_time = s.saving.lock().unwrap_or_else(|e| e.into_inner());
        inventory::clear(&s.data_dir)
    })
    .await
}

#[tauri::command]
async fn market_index(state: Shared<'_>) -> CmdResult<MarketIndex> {
    blocking(&state, |s| market::index(&s.agent, &s.market, &s.data_dir)).await
}

#[tauri::command]
async fn market_price(state: Shared<'_>, slug: String) -> CmdResult<MarketPrice> {
    blocking(&state, move |s| market::price(&s.agent, &s.market, &slug)).await
}

#[tauri::command]
fn market_cached(state: Shared<'_>) -> Vec<MarketPrice> {
    market::cached_prices(&state.market)
}

#[tauri::command]
async fn userdata_load(state: Shared<'_>) -> CmdResult<Value> {
    blocking(&state, |s| {
        let path = s.data_dir.join("user.json");
        Ok(std::fs::read(path).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null))
    })
    .await
}

#[tauri::command]
async fn userdata_save(state: Shared<'_>, data: Value) -> CmdResult<()> {
    blocking(&state, move |s| {
        http::write_atomic(&s.data_dir.join("user.json"), &serde_json::to_vec_pretty(&data)?)?;
        s.watcher.turn(data["inventoryOn"] == true);
        Ok(())
    })
    .await
}

/// Asked by the splash, first thing at every start (docs/desktop.md, "Starting"): an update found
/// in a few seconds is installed, and the installer opens the new version; otherwise the main window
/// is made, unseen, and `app_ready` brings it forward.
#[tauri::command]
async fn start(app: AppHandle, on_step: Channel<Step>) -> Result<(), String> {
    updates::at_start(&app, &on_step).await;
    let _ = on_step.send(Step::Opening);
    open_main(&app).map_err(|error| error.to_string())
}

/// Asked by the splash once its first frame is drawn. It was made hidden so that it never shows
/// empty: after an update, the installer's window stays up until this one is on screen, in the
/// same place, and the hand-off must not blink.
#[tauri::command]
fn splash_ready(window: WebviewWindow) {
    if window.label() == "splash" && !window.is_visible().unwrap_or(true) {
        let _ = window.show();
    }
}

/// Asked by the main window once its first screen is drawn: it comes forward and the splash goes.
#[tauri::command]
fn app_ready(window: WebviewWindow) {
    if window.label() == "main" {
        reveal(&window);
    }
}

/// The version downloaded while the app ran and waiting to be installed, if any.
#[tauri::command]
fn update_ready(updates: State<'_, Updates>) -> Option<String> {
    updates.ready()
}

/// Installs the waiting update: the app ends and the installer opens the new version. An error
/// means it could not, and the app goes on.
#[tauri::command]
fn update_install(updates: State<'_, Updates>) -> Result<(), String> {
    updates.install()
}

/// The small window every start opens with, the size and look of the installer's, in the same
/// place: without a shadow it has no invisible resize border, so it centers as the installer does.
fn open_splash(app: &AppHandle) -> tauri::Result<()> {
    let splash = WebviewWindowBuilder::new(app, "splash", WebviewUrl::App("splash.html".into()))
        .title("Reliquary")
        .inner_size(320.0, 360.0)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .shadow(false)
        .background_color(tauri::window::Color(10, 12, 20, 255))
        .center()
        .visible(false)
        .build()?;
    round_corners(&splash);
    // A splash slow to draw is shown anyway (a closed one is left alone).
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(SPLASH_AT_MOST).await;
        splash_ready(splash);
    });
    Ok(())
}

/// Windows 11's rounded corners, which a window without a frame doesn't get by itself. Windows 10
/// has none and ignores this.
#[cfg(windows)]
fn round_corners(window: &WebviewWindow) {
    use windows_sys::Win32::Graphics::Dwm::{DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND, DwmSetWindowAttribute};
    if let Ok(hwnd) = window.hwnd() {
        let round = DWMWCP_ROUND;
        // SAFETY: a live window handle, and a pointer to a value of the size given.
        unsafe {
            DwmSetWindowAttribute(
                hwnd.0 as _,
                DWMWA_WINDOW_CORNER_PREFERENCE as u32,
                (&raw const round).cast(),
                size_of_val(&round) as u32,
            );
        }
    }
}

#[cfg(not(windows))]
fn round_corners(_window: &WebviewWindow) {}

/// The main window, from its entry in `tauri.conf.json`, unseen until its first screen is drawn.
fn open_main(app: &AppHandle) -> tauri::Result<()> {
    if let Some(main) = app.get_webview_window("main") {
        reveal(&main);
        return Ok(());
    }
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "main")
        .cloned()
        .expect("tauri.conf.json describes the main window");
    let main = WebviewWindowBuilder::from_config(app, &config)?.build()?;
    updates::watch(app);
    // A first screen slow to draw is shown anyway, rather than leave the splash up.
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(SHOW_AT_MOST).await;
        reveal(&main);
    });
    Ok(())
}

/// The main window comes forward and the splash goes.
fn reveal(main: &WebviewWindow) {
    if !main.is_visible().unwrap_or(false) {
        let _ = main.show();
        let _ = main.set_focus();
    }
    if let Some(splash) = main.app_handle().get_webview_window("splash") {
        let _ = splash.close();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // A second start brings the running app forward instead of opening another.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let window = app.get_webview_window("main").or_else(|| app.get_webview_window("splash"));
            if let Some(window) = window {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Updates::default())
        .setup(|app| {
            let data_dir = match std::env::var_os("RELIQUARY_DATA_DIR") {
                Some(dir) => PathBuf::from(dir),
                None => app.path().app_data_dir()?,
            };
            std::fs::create_dir_all(&data_dir)?;
            let watcher = Watcher::default();
            watcher.turn(inventory::turned_on(&data_dir));
            app.manage(Arc::new(AppState {
                profile: ProfileState::load(&data_dir),
                market: MarketState::load(&data_dir),
                agent: http::agent(),
                saving: Mutex::new(()),
                watcher,
                data_dir,
            }));
            watcher::start(app.handle());
            open_splash(app.handle())?;
            Ok(())
        })
        .register_asynchronous_uri_scheme_protocol("wfimg", |ctx, request, responder| {
            let state = Arc::clone(ctx.app_handle().state::<Arc<AppState>>().inner());
            let path = request.uri().path().to_owned();
            std::thread::spawn(move || responder.respond(images::serve(&state.agent, &state.data_dir, &path)));
        })
        .invoke_handler(tauri::generate_handler![
            catalog_cached,
            catalog_refresh,
            profile_cached,
            profile_sync,
            profile_import,
            profile_cooldown,
            profile_detect,
            inventory_cached,
            inventory_hearing,
            inventory_clear,
            market_index,
            market_price,
            market_cached,
            userdata_load,
            userdata_save,
            start,
            splash_ready,
            app_ready,
            update_ready,
            update_install,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Reliquary");
}
