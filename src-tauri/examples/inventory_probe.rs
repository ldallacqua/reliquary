//! `cargo run --release --example inventory_probe`, then log in to Warframe or finish a mission.
//!
//! Checks outside the app that the inventory can be read from the game: it waits for the game's log
//! to say the inventory arrived, makes read-only passes for a few seconds, and prints counts. It
//! saves nothing, sends nothing, and never prints an account ID or a name. Reading the game's
//! memory can put the account at risk (AGENTS.md, rule 1): run it only when the player asks for it.

#[cfg(windows)]
fn main() {
    use std::time::{Duration, Instant};

    use reliquary_lib::{gamelog, inventory};

    let listener = match gamelog::Listener::open() {
        Ok(Some(listener)) => listener,
        Ok(None) => return eprintln!("Another program (Overwolf, DebugView) is listening to the game's log. Close it."),
        Err(e) => return eprintln!("could not listen: {e}"),
    };
    println!("Waiting for the game to receive the inventory: log in, or finish a mission.");
    let pid = loop {
        if let Some((pid, Some(gamelog::Notice::Arrived))) = listener.next(gamelog::notice)
            && inventory::game_pid() == Some(pid)
        {
            break pid;
        }
    };
    // The game waits for whoever listens: let go before the slow part.
    drop(listener);
    let arrived = Instant::now();
    for pass in 1..=10 {
        let started = Instant::now();
        let scan = match inventory::read(pid) {
            Ok(scan) => scan,
            Err(e) => return eprintln!("could not read: {e}"),
        };
        println!(
            "pass {pass}, {:.1} s after it arrived, in {:.1} s: {scan}",
            (started - arrived).as_secs_f32(),
            started.elapsed().as_secs_f32()
        );
        for i in &scan.inventories {
            println!(
                "  resources and parts {}, blueprints {}, building {}, warframes {}, weapons {}",
                i.misc_items.len(),
                i.recipes.len(),
                i.pending_recipes.len(),
                i.suits.len(),
                i.long_guns.len() + i.pistols.len() + i.melee.len(),
            );
        }
        if !scan.inventories.is_empty() {
            return;
        }
        std::thread::sleep(Duration::from_millis(500));
    }
}

#[cfg(not(windows))]
fn main() {
    eprintln!("Windows only.");
}
