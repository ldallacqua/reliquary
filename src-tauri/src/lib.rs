//! Reliquary desktop backend. Everything that needs the network or the disk lives here; the
//! React UI calls these commands and owns all presentation and mastery math.

pub mod catalog;
pub mod error;
pub mod http;
mod images;
pub mod market;
pub mod profile;

use std::{path::PathBuf, sync::Arc};

use serde_json::Value;
use tauri::{Manager, State};

use crate::{
    catalog::Catalog,
    error::{CmdError, CmdResult},
    market::{MarketIndex, MarketPrice, MarketState},
    profile::{LogHint, ProfileSnapshot, ProfileState},
};

pub struct AppState {
    data_dir: PathBuf,
    agent: ureq::Agent,
    profile: ProfileState,
    market: MarketState,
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
    blocking(&state, move |s| http::write_atomic(&s.data_dir.join("user.json"), &serde_json::to_vec_pretty(&data)?))
        .await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data_dir = match std::env::var_os("RELIQUARY_DATA_DIR") {
                Some(dir) => PathBuf::from(dir),
                None => app.path().app_data_dir()?,
            };
            std::fs::create_dir_all(&data_dir)?;
            app.manage(Arc::new(AppState {
                profile: ProfileState::load(&data_dir),
                market: MarketState::load(&data_dir),
                agent: http::agent(),
                data_dir,
            }));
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
            market_index,
            market_price,
            market_cached,
            userdata_load,
            userdata_save,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Reliquary");
}
