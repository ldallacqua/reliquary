//! Platinum prices from warframe.market (public API, ~3 requests/second allowed).
//!
//! Requests go out one at a time, at least `SPACING_MS` apart, and answers are cached on disk,
//! so scrolling the "With platinum" list never floods the site.

use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::Mutex,
    time::Duration,
};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{
    error::{CmdError, CmdResult},
    http::{now_ms, read_body, write_atomic},
};

const API: &str = "https://api.warframe.market/v2";
const SPACING_MS: u64 = 400;
const PRICE_TTL_MS: u64 = 60 * 60 * 1000;
const INDEX_TTL_MS: u64 = 24 * 60 * 60 * 1000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketIndex {
    pub fetched_at: u64,
    pub entries: Vec<MarketEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketEntry {
    pub slug: String,
    pub name: String,
    pub set: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketPrice {
    pub slug: String,
    /// Lowest sell order from a player who is online or in game.
    pub sell: Option<u64>,
    /// Highest buy order from a player who is online or in game.
    pub buy: Option<u64>,
    pub fetched_at: u64,
}

pub struct MarketState {
    last_request_ms: Mutex<u64>,
    prices: Mutex<HashMap<String, MarketPrice>>,
    prices_path: PathBuf,
}

impl MarketState {
    pub fn load(data_dir: &Path) -> Self {
        let prices_path = data_dir.join("market-prices.json");
        let prices = std::fs::read(&prices_path)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        Self { last_request_ms: Mutex::new(0), prices: Mutex::new(prices), prices_path }
    }

    fn get_json(&self, agent: &ureq::Agent, url: &str) -> CmdResult<Value> {
        // Hold the lock across the request: one request in flight, spaced out.
        let mut last = self.last_request_ms.lock().expect("market limiter poisoned");
        let wait = (*last + SPACING_MS).saturating_sub(now_ms());
        if wait > 0 {
            std::thread::sleep(Duration::from_millis(wait));
        }
        let response = agent.get(url).header("Accept", "application/json").header("Platform", "pc").call();
        *last = now_ms();
        let mut response = response?;
        let status = response.status().as_u16();
        if status == 404 {
            return Err(CmdError::new("market-unknown", url.to_owned()));
        }
        if status != 200 {
            return Err(CmdError::new("market-http", format!("HTTP {status}")));
        }
        let body = read_body(&mut response, 16 * 1024 * 1024)?;
        Ok(serde_json::from_slice(&body)?)
    }
}

fn index_path(data_dir: &Path) -> PathBuf {
    data_dir.join("market-index.json")
}

pub fn index(agent: &ureq::Agent, state: &MarketState, data_dir: &Path) -> CmdResult<MarketIndex> {
    let cached: Option<MarketIndex> =
        std::fs::read(index_path(data_dir)).ok().and_then(|b| serde_json::from_slice(&b).ok());
    if let Some(c) = &cached
        && now_ms().saturating_sub(c.fetched_at) < INDEX_TTL_MS
    {
        return Ok(c.clone());
    }

    let fresh = state.get_json(agent, &format!("{API}/items")).and_then(|root| {
        let list = root
            .get("data")
            .and_then(Value::as_array)
            .ok_or_else(|| CmdError::data("market item list has no data"))?;
        let entries = list
            .iter()
            .filter_map(|e| {
                let slug = e.get("slug")?.as_str()?.to_owned();
                let name = e.pointer("/i18n/en/name")?.as_str()?.to_owned();
                let set = e
                    .get("tags")
                    .and_then(Value::as_array)
                    .is_some_and(|t| t.iter().any(|x| x.as_str() == Some("set")));
                Some(MarketEntry { slug, name, set })
            })
            .collect();
        Ok(MarketIndex { fetched_at: now_ms(), entries })
    });

    match (fresh, cached) {
        (Ok(index), _) => {
            write_atomic(&index_path(data_dir), &serde_json::to_vec(&index)?)?;
            Ok(index)
        }
        (Err(_), Some(stale)) => Ok(stale),
        (Err(e), None) => Err(e),
    }
}

fn valid_slug(slug: &str) -> bool {
    !slug.is_empty() && slug.len() < 120 && slug.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'_')
}

pub fn price(agent: &ureq::Agent, state: &MarketState, slug: &str) -> CmdResult<MarketPrice> {
    if !valid_slug(slug) {
        return Err(CmdError::new("market-unknown", format!("bad slug {slug}")));
    }
    if let Some(hit) = state.prices.lock().expect("market cache poisoned").get(slug)
        && now_ms().saturating_sub(hit.fetched_at) < PRICE_TTL_MS
    {
        return Ok(hit.clone());
    }

    let root = state.get_json(agent, &format!("{API}/orders/item/{slug}/top"))?;
    let active = |o: &&Value| {
        matches!(o.pointer("/user/status").and_then(Value::as_str), Some("ingame" | "online"))
    };
    let plat = |o: &Value| o.get("platinum").and_then(Value::as_u64);
    let sell = root
        .pointer("/data/sell")
        .and_then(Value::as_array)
        .and_then(|l| l.iter().filter(active).filter_map(plat).min());
    let buy = root
        .pointer("/data/buy")
        .and_then(Value::as_array)
        .and_then(|l| l.iter().filter(active).filter_map(plat).max());

    let result = MarketPrice { slug: slug.to_owned(), sell, buy, fetched_at: now_ms() };
    let snapshot = {
        let mut prices = state.prices.lock().expect("market cache poisoned");
        prices.insert(slug.to_owned(), result.clone());
        serde_json::to_vec(&*prices)?
    };
    write_atomic(&state.prices_path, &snapshot)?;
    Ok(result)
}

/// Every cached price, fresh or not, so the UI can paint instantly and refresh behind.
pub fn cached_prices(state: &MarketState) -> Vec<MarketPrice> {
    state.prices.lock().expect("market cache poisoned").values().cloned().collect()
}
