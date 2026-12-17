//! Shared HTTP agent and small file helpers.

use std::{
    path::Path,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use crate::error::{CmdError, CmdResult};

pub const USER_AGENT: &str = concat!("Reliquary/", env!("CARGO_PKG_VERSION"), " (personal Warframe companion)");

pub fn agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(45)))
        .user_agent(USER_AGENT)
        .http_status_as_error(false)
        .build()
        .into()
}

pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Writes through a temp file and a rename, so a crash never leaves half a file behind.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> CmdResult<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, bytes)?;
    std::fs::rename(&tmp, path).map_err(CmdError::from)
}

/// Reads a response body with a generous size cap (the relic table alone is ~10 MB).
pub fn read_body(resp: &mut ureq::http::Response<ureq::Body>, limit: u64) -> CmdResult<Vec<u8>> {
    resp.body_mut().with_config().limit(limit).read_to_vec().map_err(CmdError::from)
}
