//! `cargo run --release --example inventory_probe` with Warframe open and logged in.
//!
//! Checks that the inventory can be read from the game: one read-only pass, then counts on screen.
//! It saves nothing, sends nothing, and never prints an account ID or a name. Reading the game's
//! memory can put the account at risk (AGENTS.md, rule 1): run it only when the player asks for it.

#[cfg(windows)]
fn main() {
    use reliquary_lib::inventory;

    let Some(pid) = inventory::game_pid() else {
        eprintln!("Warframe isn't running.");
        std::process::exit(1);
    };
    let started = std::time::Instant::now();
    let found = inventory::read(pid).unwrap_or_else(|e| {
        eprintln!("could not read: {e}");
        std::process::exit(1);
    });
    println!("{} inventories in {:.1} s", found.len(), started.elapsed().as_secs_f32());
    for i in &found {
        println!(
            "  resources and parts {}, blueprints {}, building {}, warframes {}, weapons {}",
            i.misc_items.len(),
            i.recipes.len(),
            i.pending_recipes.len(),
            i.suits.len(),
            i.long_guns.len() + i.pistols.len() + i.melee.len(),
        );
    }
}

#[cfg(not(windows))]
fn main() {
    eprintln!("Windows only.");
}
