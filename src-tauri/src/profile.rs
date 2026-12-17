//! The player's public profile: mastery rank and XP on every item they have ever leveled.
//!
//! DE serves it from the same endpoint the game uses to show someone's profile. That endpoint
//! is rate-limited per IP address, and bad or repeated requests can block the network from
//! logging into the game for a while. So this module:
//! - never sends a request with an ID that is not 24 hex characters;
//! - allows one request per cooldown window, persisted across restarts;
//! - backs off for much longer after a failed answer;
//! - never retries on its own. The UI asks the user to press "Sync" again.
//!
//! A pasted profile (copied from the browser) is the zero-request fallback.

use std::{
    path::{Path, PathBuf},
    sync::Mutex,
};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{
    error::{CmdError, CmdResult},
    http::{now_ms, read_body, write_atomic},
};

/// Minimum spacing between two requests after a good answer.
const COOLDOWN_OK_SECS: u64 = 120;
/// Spacing after an answer that suggests a bad ID or rate limiting.
const COOLDOWN_FAIL_SECS: u64 = 15 * 60;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileSnapshot {
    pub account_id: Option<String>,
    pub display_name: String,
    pub mastery_rank: u32,
    pub xp: Vec<XpEntry>,
    /// Sum of all Railjack and Drifter intrinsic ranks (1,500 mastery each).
    pub intrinsic_ranks: u32,
    pub fetched_at: u64,
    /// "api" | "import"
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct XpEntry {
    pub id: String,
    pub xp: u64,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Guard {
    last_attempt_ms: u64,
    cooldown_secs: u64,
}

pub struct ProfileState {
    guard: Mutex<Guard>,
    guard_path: PathBuf,
}

impl ProfileState {
    pub fn load(data_dir: &Path) -> Self {
        let guard_path = data_dir.join("profile-guard.json");
        let guard = std::fs::read(&guard_path)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        Self { guard: Mutex::new(guard), guard_path }
    }

    /// Seconds left before another request is allowed, if any.
    pub fn wait_secs(&self) -> Option<u64> {
        let g = self.guard.lock().expect("profile guard poisoned");
        let elapsed = now_ms().saturating_sub(g.last_attempt_ms) / 1000;
        (elapsed < g.cooldown_secs).then(|| g.cooldown_secs - elapsed)
    }

    fn record(&self, cooldown_secs: u64) {
        let mut g = self.guard.lock().expect("profile guard poisoned");
        g.last_attempt_ms = now_ms();
        g.cooldown_secs = cooldown_secs;
        if let Ok(bytes) = serde_json::to_vec(&*g) {
            let _ = write_atomic(&self.guard_path, &bytes);
        }
    }
}

pub fn is_valid_account_id(id: &str) -> bool {
    id.len() == 24 && id.bytes().all(|c| c.is_ascii_hexdigit())
}

fn host_for(platform: &str) -> CmdResult<&'static str> {
    Ok(match platform {
        "pc" => "api.warframe.com",
        "ps" => "api-ps4.warframe.com",
        "xbox" => "api-xb1.warframe.com",
        "switch" => "api-swi.warframe.com",
        "ios" => "api-mob.warframe.com",
        "android" => "api-and.warframe.com",
        other => return Err(CmdError::new("invalid-platform", format!("unknown platform {other}"))),
    })
}

pub fn snapshot_path(data_dir: &Path) -> PathBuf {
    data_dir.join("profile.json")
}

pub fn read_cached(data_dir: &Path) -> Option<ProfileSnapshot> {
    let bytes = std::fs::read(snapshot_path(data_dir)).ok()?;
    serde_json::from_slice(&bytes).ok()
}

fn save(data_dir: &Path, snapshot: &ProfileSnapshot) -> CmdResult<()> {
    write_atomic(&snapshot_path(data_dir), &serde_json::to_vec(snapshot)?)
}

pub fn fetch(
    agent: &ureq::Agent,
    state: &ProfileState,
    data_dir: &Path,
    account_id: &str,
    platform: &str,
) -> CmdResult<ProfileSnapshot> {
    let account_id = account_id.trim().to_ascii_lowercase();
    if !is_valid_account_id(&account_id) {
        return Err(CmdError::new("invalid-id", "an account ID is 24 characters, 0-9 and a-f"));
    }
    let host = host_for(platform)?;
    if let Some(wait) = state.wait_secs() {
        return Err(CmdError::new("cooldown", "waiting before asking DE again").retry_after(wait));
    }

    let url = format!("https://{host}/cdn/getProfileViewingData.php?playerId={account_id}");
    let response = agent.get(&url).call();
    let mut response = match response {
        Ok(r) => r,
        Err(e) => {
            state.record(COOLDOWN_OK_SECS);
            return Err(CmdError::net(e));
        }
    };

    let status = response.status().as_u16();
    let body = read_body(&mut response, 16 * 1024 * 1024)?;
    let text = String::from_utf8_lossy(&body);

    match status {
        200 if text.trim().is_empty() => {
            // DE answers an empty page both for an ID unknown on this platform and while it
            // is throttling this network. Either way, wait long before trying again.
            state.record(COOLDOWN_FAIL_SECS);
            Err(CmdError::new("empty", "DE returned an empty profile").retry_after(COOLDOWN_FAIL_SECS))
        }
        200 => {
            state.record(COOLDOWN_OK_SECS);
            let mut snapshot = parse(&text, "api")?;
            snapshot.account_id = Some(account_id);
            save(data_dir, &snapshot)?;
            Ok(snapshot)
        }
        409 => {
            state.record(COOLDOWN_FAIL_SECS);
            Err(CmdError::new("not-found", text.trim().to_owned()).retry_after(COOLDOWN_FAIL_SECS))
        }
        403 | 429 => {
            state.record(COOLDOWN_FAIL_SECS);
            Err(CmdError::new("throttled", format!("HTTP {status}")).retry_after(COOLDOWN_FAIL_SECS))
        }
        _ => {
            state.record(COOLDOWN_OK_SECS);
            Err(CmdError::new("http", format!("HTTP {status}")))
        }
    }
}

/// Imports a profile the user copied from their browser. No network.
pub fn import(data_dir: &Path, raw: &str) -> CmdResult<ProfileSnapshot> {
    let snapshot = parse(raw, "import")?;
    save(data_dir, &snapshot)?;
    Ok(snapshot)
}

/// Strips the private-use glyph the game appends to names to mark the platform.
fn clean_name(name: &str) -> String {
    name.chars().filter(|c| !('\u{E000}'..='\u{F8FF}').contains(c)).collect::<String>().trim().to_owned()
}

pub fn parse(raw: &str, source: &str) -> CmdResult<ProfileSnapshot> {
    let root: Value = serde_json::from_str(raw.trim())
        .map_err(|_| CmdError::new("bad-profile", "this is not the profile JSON"))?;
    let result = root
        .get("Results")
        .and_then(Value::as_array)
        .and_then(|r| r.first())
        .ok_or_else(|| CmdError::new("bad-profile", "no Results in the profile"))?;

    let xp = result
        .get("LoadOutInventory")
        .and_then(|l| l.get("XPInfo"))
        .and_then(Value::as_array)
        .map(|list| {
            list.iter()
                .filter_map(|e| {
                    Some(XpEntry {
                        id: e.get("ItemType")?.as_str()?.to_owned(),
                        xp: e.get("XP")?.as_u64().unwrap_or(0),
                    })
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    let intrinsic_ranks = result
        .get("PlayerSkills")
        .and_then(Value::as_object)
        .map(|skills| {
            skills
                .iter()
                .filter(|(k, _)| k.starts_with("LPS_"))
                .filter_map(|(_, v)| v.as_u64())
                .sum::<u64>() as u32
        })
        .unwrap_or(0);

    let account_id = result.get("AccountId").and_then(|v| {
        v.as_str()
            .map(str::to_owned)
            .or_else(|| v.get("$oid").and_then(Value::as_str).map(str::to_owned))
    });

    Ok(ProfileSnapshot {
        account_id,
        display_name: clean_name(result.get("DisplayName").and_then(Value::as_str).unwrap_or("Tenno")),
        mastery_rank: result.get("PlayerLevel").and_then(Value::as_u64).unwrap_or(0) as u32,
        xp,
        intrinsic_ranks,
        fetched_at: now_ms(),
        source: source.to_owned(),
    })
}

// ---------------------------------------------------------------------------------------------
// Local game log

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogHint {
    pub log_found: bool,
    pub display_name: Option<String>,
    /// Only when the log still prints "Logged in <name> (<id>)"; recent builds dropped the ID.
    pub account_id: Option<String>,
}

/// Reads the game's EE.log for the last login. Purely local.
pub fn detect_from_log() -> LogHint {
    let Some(local) = std::env::var_os("LOCALAPPDATA") else {
        return LogHint { log_found: false, display_name: None, account_id: None };
    };
    let path = PathBuf::from(local).join("Warframe").join("EE.log");
    let Ok(bytes) = std::fs::read(&path) else {
        return LogHint { log_found: false, display_name: None, account_id: None };
    };
    let text = String::from_utf8_lossy(&bytes);
    let mut hint = LogHint { log_found: true, display_name: None, account_id: None };
    for line in text.lines() {
        let Some((_, rest)) = line.split_once("Logged in ") else { continue };
        let rest = rest.trim();
        if let Some((name, tail)) = rest.split_once(" (") {
            let id = tail.trim_end_matches(')').trim();
            hint.display_name = Some(clean_name(name));
            hint.account_id = is_valid_account_id(id).then(|| id.to_ascii_lowercase());
        } else {
            hint.display_name = Some(clean_name(rest));
        }
    }
    hint
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_ids() {
        assert!(is_valid_account_id("0123456789abcdef01234567"));
        assert!(!is_valid_account_id("0123456789abcdef0123456"));
        assert!(!is_valid_account_id("zz23456789abcdef01234567"));
    }

    #[test]
    fn parses_minimal_profile() {
        let raw = r#"{"Results":[{"DisplayName":"Tenno","PlayerLevel":12,
            "LoadOutInventory":{"XPInfo":[{"ItemType":"/Lotus/Powersuits/Ninja/Ninja","XP":900000}]},
            "PlayerSkills":{"LPS_PILOTING":10,"LPP_SPACE":4000,"LPS_DRIFT_COMBAT":3}}]}"#;
        let p = parse(raw, "import").unwrap();
        assert_eq!(p.display_name, "Tenno");
        assert_eq!(p.mastery_rank, 12);
        assert_eq!(p.xp.len(), 1);
        assert_eq!(p.intrinsic_ranks, 13);
    }
}
