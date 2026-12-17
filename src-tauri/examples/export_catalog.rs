//! `cargo run --example export_catalog -- <cache-dir> <out.json>` (or `pnpm mock:catalog`)
//!
//! Downloads (or reuses) the dataset into `<cache-dir>` and writes the catalog the app would
//! build. The browser preview (`pnpm dev` without Tauri) reads this file.

use std::path::PathBuf;

fn main() {
    let mut args = std::env::args().skip(1);
    let (Some(cache), Some(out)) = (args.next(), args.next()) else {
        eprintln!("usage: export_catalog <cache-dir> <out.json>");
        std::process::exit(2);
    };
    let cache = PathBuf::from(cache);
    let agent = reliquary_lib::http::agent();
    let (files, _) = reliquary_lib::catalog::fetch_sources(&agent, &cache).unwrap_or_else(|e| {
        eprintln!("download failed: {e}");
        std::process::exit(1);
    });
    let catalog = reliquary_lib::catalog::build(&files).unwrap_or_else(|e| {
        eprintln!("build failed: {e}");
        std::process::exit(1);
    });
    let json = serde_json::to_vec(&catalog).expect("catalog serializes");
    std::fs::write(&out, &json).expect("write catalog");

    let mut by_cat = std::collections::BTreeMap::<&str, usize>::new();
    for item in &catalog.items {
        *by_cat.entry(item.category.as_str()).or_default() += 1;
    }
    println!("{} items, {:.1} MB -> {out}", catalog.items.len(), json.len() as f64 / 1e6);
    for (cat, n) in by_cat {
        println!("  {cat:<18} {n}");
    }
}
