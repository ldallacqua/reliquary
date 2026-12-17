//! One error type for every command. It reaches the UI as `{ code, message, retryAfterSecs? }`
//! so the frontend can pick a translated message by `code` instead of parsing text.

use serde::Serialize;

#[derive(Debug, Clone, Serialize, thiserror::Error)]
#[serde(rename_all = "camelCase")]
#[error("{code}: {message}")]
pub struct CmdError {
    pub code: &'static str,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub retry_after_secs: Option<u64>,
}

impl CmdError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self { code, message: message.into(), retry_after_secs: None }
    }

    pub fn retry_after(mut self, secs: u64) -> Self {
        self.retry_after_secs = Some(secs);
        self
    }

    pub fn net(err: impl std::fmt::Display) -> Self {
        Self::new("network", err.to_string())
    }

    pub fn io(err: impl std::fmt::Display) -> Self {
        Self::new("io", err.to_string())
    }

    pub fn data(err: impl std::fmt::Display) -> Self {
        Self::new("data", err.to_string())
    }
}

impl From<std::io::Error> for CmdError {
    fn from(err: std::io::Error) -> Self {
        Self::io(err)
    }
}

impl From<serde_json::Error> for CmdError {
    fn from(err: serde_json::Error) -> Self {
        Self::data(err)
    }
}

impl From<ureq::Error> for CmdError {
    fn from(err: ureq::Error) -> Self {
        Self::net(err)
    }
}

pub type CmdResult<T> = Result<T, CmdError>;
