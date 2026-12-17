//! Updates (docs/desktop.md, "Updates"). The splash looks for one at every start and installs it
//! before the app opens. While the app stays open it also looks now and then: what it finds is
//! downloaded quietly and kept, the title bar offers it, and nothing installs until the player says
//! so. Installing ends the app; the installer opens the new version.
//!
//! Every update is checked against the public key in `tauri.conf.json` before it is kept: one not
//! signed with Reliquary's key is refused.

use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

/// How long the splash waits to learn whether there is an update before it opens the app anyway.
const CHECK_AT_START: Duration = Duration::from_secs(5);
/// How long an update may take to arrive while the splash shows it.
const DOWNLOAD_AT_START: Duration = Duration::from_secs(120);
/// How long after the start the app looks again: the splash has just looked.
const FIRST_LOOK: Duration = Duration::from_secs(30 * 60);
/// How often it looks after that.
const LOOK_EVERY: Duration = Duration::from_secs(60 * 60);
/// How long GitHub has to answer a look.
const CHECK_AT_MOST: Duration = Duration::from_secs(30);
/// How long a quiet download may take: nobody waits on it.
const DOWNLOAD_AT_MOST: Duration = Duration::from_secs(15 * 60);

/// What the splash is told while the app starts.
#[derive(Clone, Serialize)]
#[serde(tag = "step", rename_all = "lowercase")]
pub enum Step {
    Checking,
    /// Bytes so far, and of the whole update when GitHub says.
    Downloading { done: u64, total: Option<u64> },
    Installing,
    Opening,
}

/// At a start, in a release build: an update found within a few seconds is downloaded and
/// installed, and on Windows the installer ends this app and opens the new one. Returning means
/// there was none, or it could not be had, and the app opens as it is.
pub async fn at_start(app: &AppHandle, steps: &Channel<Step>) {
    if cfg!(debug_assertions) {
        // A development build has no releases to compare itself with.
        return;
    }
    let _ = steps.send(Step::Checking);
    let Ok(updater) = app.updater_builder().timeout(DOWNLOAD_AT_START).build() else {
        return;
    };
    let update = match tokio::time::timeout(CHECK_AT_START, updater.check()).await {
        Ok(Ok(Some(update))) => update,
        Ok(Ok(None)) => return,
        Ok(Err(error)) => {
            eprintln!("could not look for an update: {error}");
            return;
        }
        Err(_) => {
            eprintln!("GitHub did not say in time whether there is an update");
            return;
        }
    };
    let mut done = 0u64;
    let installed = update
        .download_and_install(
            |chunk, total| {
                done += chunk as u64;
                let _ = steps.send(Step::Downloading { done, total });
            },
            || {
                let _ = steps.send(Step::Installing);
            },
        )
        .await;
    if let Err(error) = installed {
        eprintln!("could not install the update: {error}");
    }
}

/// An update downloaded while the app ran, already checked against its signature.
struct Ready {
    update: Update,
    bytes: Vec<u8>,
}

/// What is waiting to be installed, if anything.
#[derive(Default)]
pub struct Updates(Mutex<Option<Ready>>);

impl Updates {
    /// The version waiting, if one is.
    pub fn ready(&self) -> Option<String> {
        #[cfg(debug_assertions)]
        if let Some(version) = stand_in() {
            return Some(version);
        }
        self.0.lock().unwrap().as_ref().map(|ready| ready.update.version.clone())
    }

    /// Installs what is waiting. On Windows the app ends here; returning means it could not.
    pub fn install(&self) -> Result<(), String> {
        #[cfg(debug_assertions)]
        if stand_in().is_some() {
            return Err("the stand-in installs nothing".into());
        }
        let ready = self.0.lock().unwrap();
        let Some(ready) = ready.as_ref() else {
            return Err("no update is waiting".into());
        };
        ready.update.install(&ready.bytes).map_err(|error| error.to_string())
    }
}

/// A development build has no releases: `RELIQUARY_UPDATE_STAND_IN=0.9.0` makes one look ready, so
/// the title bar's offer can be seen. Installing it fails, as an install can.
#[cfg(debug_assertions)]
fn stand_in() -> Option<String> {
    std::env::var("RELIQUARY_UPDATE_STAND_IN").ok().filter(|v| !v.is_empty())
}

/// Starts looking now and then, in a release build.
pub fn watch(app: &AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(FIRST_LOOK).await;
        loop {
            look(&app).await;
            tokio::time::sleep(LOOK_EVERY).await;
        }
    });
}

/// One look: a newer version is downloaded, kept, and announced to the window. One already kept is
/// not looked past; the next start takes whatever is newest.
async fn look(app: &AppHandle) {
    let updates = app.state::<Updates>();
    if updates.0.lock().unwrap().is_some() {
        return;
    }
    let Ok(updater) = app.updater_builder().timeout(DOWNLOAD_AT_MOST).build() else {
        return;
    };
    let update = match tokio::time::timeout(CHECK_AT_MOST, updater.check()).await {
        Ok(Ok(Some(update))) => update,
        Ok(Ok(None)) | Err(_) => return,
        Ok(Err(error)) => {
            eprintln!("could not look for an update: {error}");
            return;
        }
    };
    match update.download(|_, _| {}, || {}).await {
        Ok(bytes) => {
            let version = update.version.clone();
            *updates.0.lock().unwrap() = Some(Ready { update, bytes });
            let _ = app.emit("update-ready", version);
        }
        Err(error) => eprintln!("could not download the update: {error}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nothing_waits_until_one_is_downloaded() {
        let updates = Updates::default();
        if std::env::var_os("RELIQUARY_UPDATE_STAND_IN").is_none() {
            assert_eq!(updates.ready(), None);
            assert!(updates.install().is_err());
        }
    }

    #[test]
    fn the_splash_is_told_each_step_by_name() {
        let step = serde_json::to_value(Step::Downloading { done: 5, total: Some(10) }).unwrap();
        assert_eq!(step, serde_json::json!({ "step": "downloading", "done": 5, "total": 10 }));
        assert_eq!(serde_json::to_value(Step::Opening).unwrap(), serde_json::json!({ "step": "opening" }));
    }
}
