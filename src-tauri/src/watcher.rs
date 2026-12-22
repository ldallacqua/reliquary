//! Reads the inventory by itself, at the only moments it can be read: when the game's log says it
//! just arrived (a login, a trip, the end of a mission). Nothing runs until the player turns it on,
//! and turning it off stops it within a second.
//!
//! Two threads. One only listens (`gamelog.rs`): the game waits for it at every line it writes, so
//! it must never be busy. The other reads (`inventory.rs`), a few seconds at most each time.

use std::{
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
        mpsc::{Receiver, Sender, channel},
    },
    time::Duration,
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::{AppState, error::CmdError, gamelog, inventory, inventory::InventorySnapshot};

/// How often to look again when it is off, or when another program holds the live log.
const IDLE: Duration = Duration::from_secs(1);
/// The event the UI gets at each step.
const EVENT: &str = "inventory";

/// Whether the arrival of the inventory can be noticed now.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Hearing {
    #[default]
    Off,
    Listening,
    /// Another program (Overwolf, DebugView) holds the live log, and only one can.
    Taken,
    Failed,
}

/// What the UI gets, as `{ kind, … }`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
enum Step<'a> {
    Hearing { hearing: Hearing },
    Reading,
    Read { inventory: &'a InventorySnapshot },
    Failed { error: &'a CmdError },
}

#[derive(Default)]
pub struct Watcher {
    on: AtomicBool,
    /// The game refused a reading: it stops there, until the player turns it off and on again.
    refused: AtomicBool,
    hearing: Mutex<Hearing>,
}

impl Watcher {
    pub fn turn(&self, on: bool) {
        self.on.store(on, Ordering::Relaxed);
        if !on {
            self.refused.store(false, Ordering::Relaxed);
        }
    }

    pub fn hearing(&self) -> Hearing {
        *self.hearing.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn is_on(&self) -> bool {
        self.on.load(Ordering::Relaxed) && !self.refused.load(Ordering::Relaxed)
    }

    fn set(&self, app: &AppHandle, hearing: Hearing) {
        let before = std::mem::replace(&mut *self.hearing.lock().unwrap_or_else(|e| e.into_inner()), hearing);
        if before != hearing {
            let _ = app.emit(EVENT, Step::Hearing { hearing });
        }
    }
}

/// Starts both threads. They stay idle until the player turns the inventory on.
pub fn start(app: &AppHandle) {
    let (arrived, arrivals) = channel();
    let listening = app.clone();
    std::thread::spawn(move || listen(&listening, &arrived));
    let reading = app.clone();
    std::thread::spawn(move || read(&reading, &arrivals));
}

#[cfg(windows)]
fn listen(app: &AppHandle, arrived: &Sender<()>) {
    let state = Arc::clone(app.state::<Arc<AppState>>().inner());
    let watcher = &state.watcher;
    loop {
        if !watcher.is_on() {
            watcher.set(app, Hearing::Off);
        } else {
            match gamelog::Listener::open() {
                Ok(Some(listener)) => {
                    watcher.set(app, Hearing::Listening);
                    while watcher.is_on() {
                        // Every other program's lines come this way too, and are ignored.
                        let heard = listener.next(gamelog::is_cue);
                        if let Some((pid, true)) = heard
                            && inventory::game_pid() == Some(pid)
                        {
                            let _ = arrived.send(());
                        }
                    }
                    continue;
                }
                Ok(None) => watcher.set(app, Hearing::Taken),
                Err(_) => watcher.set(app, Hearing::Failed),
            }
        }
        std::thread::sleep(IDLE);
    }
}

/// Warframe runs on Windows only.
#[cfg(not(windows))]
fn listen(_app: &AppHandle, _arrived: &Sender<()>) {
    let _ = gamelog::is_cue;
}

fn read(app: &AppHandle, arrivals: &Receiver<()>) {
    let state = Arc::clone(app.state::<Arc<AppState>>().inner());
    while arrivals.recv().is_ok() {
        // Several notices before a reading starts are one arrival.
        while arrivals.try_recv().is_ok() {}
        let _ = app.emit(EVENT, Step::Reading);
        let _ = match inventory::catch(&state.data_dir, &state.saving) {
            Ok(inventory) => app.emit(EVENT, Step::Read { inventory: &inventory }),
            Err(error) => {
                if error.code == "game-denied" {
                    state.watcher.refused.store(true, Ordering::Relaxed);
                }
                app.emit(EVENT, Step::Failed { error: &error })
            }
        };
    }
}
