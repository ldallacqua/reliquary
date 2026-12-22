//! The item catalog: every masterable item with its parts and where they drop.
//!
//! Sources, both community-maintained and MIT: the WFCD `warframe-items` dataset, and the recipes of
//! `warframe-public-export-plus`, because WFCD leaves out how parts are built. The files (raw JSON
//! on GitHub) are downloaded with ETags, cached on disk and reduced to the small shape the UI needs,
//! so a warm start reads one ~2 MB file and never touches the network.

use std::{
    collections::{BTreeMap, HashMap},
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{
    error::{CmdError, CmdResult},
    http::{now_ms, read_body, write_atomic},
};

const BASE_URL: &str = "https://raw.githubusercontent.com/WFCD/warframe-items/master/data/json/";
const RECIPES_URL: &str = "https://raw.githubusercontent.com/calamity-inc/warframe-public-export-plus/senpai/";
/// Every blueprint's recipe, by the blueprint's type. Only part recipes are taken from it.
const RECIPES_FILE: &str = "ExportRecipes";

/// Files that hold masterable items, in the order categories are resolved.
const ITEM_FILES: &[&str] = &[
    "Warframes",
    "Primary",
    "Secondary",
    "Melee",
    "Archwing",
    "Arch-Gun",
    "Arch-Melee",
    "Sentinels",
    "SentinelWeapons",
    "Pets",
    "Misc",
];

/// Lookup tables: part names and drops, relic vault status, resource names.
const AUX_FILES: &[&str] = &["Components", "Relics", "Resources"];

/// Bump when the catalog shape changes so stale caches are rebuilt.
pub const CATALOG_VERSION: u32 = 2;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    pub version: u32,
    pub built_at: u64,
    pub items: Vec<Item>,
    /// How to build the parts and resources that are themselves built, by their type.
    pub recipes: BTreeMap<String, Recipe>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Recipe {
    pub blueprint: String,
    pub credits: u64,
    pub secs: u64,
    /// How many one build gives.
    pub makes: u64,
    pub ingredients: Vec<Ingredient>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Ingredient {
    pub id: String,
    pub name: String,
    pub count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    /// The game's internal path; it is also the key in the player's profile XP list.
    pub id: String,
    pub name: String,
    pub category: String,
    /// The dataset's finer type, e.g. "Rifle", "Kubrow", "Necramech".
    pub kind: String,
    pub image: Option<String>,
    pub mastery_req: u32,
    pub max_rank: u32,
    pub prime: bool,
    pub vaulted: bool,
    /// Credits for the blueprint in the in-game market, when it is sold there.
    pub bp_credits: Option<u64>,
    /// Platinum price in the in-game market, when it is sold there.
    pub market_plat: Option<u64>,
    pub build_credits: Option<u64>,
    pub build_secs: Option<u64>,
    pub released: Option<String>,
    pub wiki: Option<String>,
    pub components: Vec<Component>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Component {
    pub id: String,
    pub name: String,
    pub image: Option<String>,
    pub count: u64,
    /// "blueprint" | "part" | "item" | "resource"
    pub kind: String,
    pub tradable: bool,
    pub ducats: Option<u64>,
    pub sources: Vec<Source>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Source {
    /// "Axi B1" for relics, otherwise the drop location as the dataset names it.
    pub name: String,
    /// Percent (0-100). For relics: the Intact chance.
    pub chance: f64,
    pub rarity: Option<String>,
    pub relic: bool,
    pub vaulted: bool,
}

// ---------------------------------------------------------------------------------------------
// Download

/// Downloads every source file, reusing the cached copy when the server says it is unchanged
/// (or when the network fails and a cached copy exists). Returns the parsed files and whether
/// any of them changed. The recipes may be missing: everything else works without them.
pub fn fetch_sources(agent: &ureq::Agent, raw_dir: &Path) -> CmdResult<(HashMap<String, Value>, bool)> {
    std::fs::create_dir_all(raw_dir)?;
    let sources: Vec<(&str, &str)> =
        ITEM_FILES.iter().chain(AUX_FILES).map(|name| (BASE_URL, *name)).chain([(RECIPES_URL, RECIPES_FILE)]).collect();

    type Download = (String, CmdResult<(Vec<u8>, bool)>);
    let results: Vec<Download> = std::thread::scope(|scope| {
        let handles: Vec<_> = sources
            .iter()
            .map(|(base, name)| {
                let agent = agent.clone();
                scope.spawn(move || (name.to_string(), fetch_one(&agent, base, raw_dir, name)))
            })
            .collect();
        handles.into_iter().map(|h| h.join().expect("download thread panicked")).collect()
    });

    let mut files = HashMap::new();
    let mut changed = false;
    for (name, result) in results {
        let (bytes, file_changed) = match result {
            Err(e) if name == RECIPES_FILE => {
                eprintln!("catalog: no part recipes: {e}");
                continue;
            }
            other => other?,
        };
        changed |= file_changed;
        let value: Value = serde_json::from_slice(&bytes)
            .map_err(|e| CmdError::data(format!("{name}.json is not valid JSON: {e}")))?;
        files.insert(name, value);
    }
    Ok((files, changed))
}

fn fetch_one(agent: &ureq::Agent, base_url: &str, raw_dir: &Path, name: &str) -> CmdResult<(Vec<u8>, bool)> {
    let path = raw_dir.join(format!("{name}.json"));
    let etag_path = raw_dir.join(format!("{name}.etag"));
    let cached = path.exists();

    let mut request = agent.get(format!("{base_url}{name}.json"));
    if cached && let Ok(etag) = std::fs::read_to_string(&etag_path) {
        request = request.header("If-None-Match", etag.trim());
    }

    let response = request.call();
    let mut response = match response {
        Ok(r) => r,
        Err(e) if cached => {
            eprintln!("catalog: {name}: offline ({e}), using cached copy");
            return Ok((std::fs::read(&path)?, false));
        }
        Err(e) => return Err(CmdError::net(format!("{name}.json: {e}"))),
    };

    match response.status().as_u16() {
        304 if cached => Ok((std::fs::read(&path)?, false)),
        200 => {
            let etag = response.headers().get("etag").and_then(|v| v.to_str().ok()).map(str::to_owned);
            let bytes = read_body(&mut response, 64 * 1024 * 1024)?;
            write_atomic(&path, &bytes)?;
            if let Some(etag) = etag {
                write_atomic(&etag_path, etag.as_bytes())?;
            }
            Ok((bytes, true))
        }
        status if cached => {
            eprintln!("catalog: {name}: HTTP {status}, using cached copy");
            Ok((std::fs::read(&path)?, false))
        }
        status => Err(CmdError::net(format!("{name}.json: HTTP {status}"))),
    }
}

// ---------------------------------------------------------------------------------------------
// Cache

pub fn catalog_path(data_dir: &Path) -> PathBuf {
    data_dir.join("catalog.json")
}

pub fn raw_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("raw")
}

pub fn read_cached(data_dir: &Path) -> Option<Catalog> {
    let bytes = std::fs::read(catalog_path(data_dir)).ok()?;
    let catalog: Catalog = serde_json::from_slice(&bytes).ok()?;
    (catalog.version == CATALOG_VERSION).then_some(catalog)
}

/// Downloads what changed and rebuilds. Returns the cached catalog untouched when nothing changed.
pub fn refresh(agent: &ureq::Agent, data_dir: &Path) -> CmdResult<Catalog> {
    let (files, changed) = fetch_sources(agent, &raw_dir(data_dir))?;
    if !changed && let Some(cached) = read_cached(data_dir) {
        return Ok(cached);
    }
    let catalog = build(&files)?;
    write_atomic(&catalog_path(data_dir), &serde_json::to_vec(&catalog)?)?;
    Ok(catalog)
}

// ---------------------------------------------------------------------------------------------
// Transform

fn arr<'a>(files: &'a HashMap<String, Value>, name: &str) -> CmdResult<&'a Vec<Value>> {
    files
        .get(name)
        .and_then(Value::as_array)
        .ok_or_else(|| CmdError::data(format!("{name}.json is missing or not a list")))
}

fn s<'a>(v: &'a Value, key: &str) -> Option<&'a str> {
    v.get(key).and_then(Value::as_str)
}

fn u(v: &Value, key: &str) -> Option<u64> {
    v.get(key).and_then(|x| x.as_u64().or_else(|| x.as_f64().map(|f| f as u64)))
}

fn b(v: &Value, key: &str) -> bool {
    v.get(key).and_then(Value::as_bool).unwrap_or(false)
}

/// Maps a dataset entry to our category, or `None` when it does not count for mastery here.
fn category_of(file: &str, entry: &Value) -> Option<&'static str> {
    let kind = s(entry, "type").unwrap_or_default();
    let name = s(entry, "name").unwrap_or_default();
    let id = s(entry, "uniqueName").unwrap_or_default();
    let masterable = b(entry, "masterable");
    // Kitgun chambers carry the mastery; the dataset misses the flag on some (Sporelacer…).
    if file == "Misc" && id.contains("KitGun") && id.contains("/Barrels/") {
        return Some("modular");
    }
    let cat = match file {
        "Warframes" if kind == "Necramech" => "necramech",
        "Warframes" => "warframe",
        "Primary" if kind == "Companion Weapon" => "companion-weapon",
        "Primary" => "primary",
        "SentinelWeapons" => "companion-weapon",
        "Secondary" => "secondary",
        "Melee" if kind == "Zaw Component" => "modular",
        "Melee" => "melee",
        "Archwing" => "archwing",
        "Arch-Gun" => "arch-gun",
        "Arch-Melee" => "arch-melee",
        "Sentinels" | "Pets" => "companion",
        "Misc" if kind == "Kitgun Component" && masterable => "modular",
        "Misc" if kind == "K-Drive Component" && masterable => "kdrive",
        // Amps are leveled as a whole but tracked by their prism.
        "Misc" if kind == "Amp" && name.ends_with("Prism") => return Some("amp"),
        _ => return None,
    };
    masterable.then_some(cat)
}

/// "Axi B1 Relic (Radiant)" -> ("Axi B1", Some("Radiant"))
fn relic_base(location: &str) -> Option<(&str, Option<&str>)> {
    let idx = location.find(" Relic")?;
    let base = &location[..idx];
    let refinement = location[idx..].split_once('(').and_then(|(_, r)| r.strip_suffix(')'));
    Some((base, refinement))
}

/// "Axi A1 Exceptional" -> "Axi A1"
fn relic_name_base(name: &str) -> &str {
    for suffix in [" Intact", " Exceptional", " Flawless", " Radiant"] {
        if let Some(base) = name.strip_suffix(suffix) {
            return base;
        }
    }
    name
}

fn rarity_rank(r: Option<&str>) -> u8 {
    match r {
        Some("Common") => 0,
        Some("Uncommon") => 1,
        Some("Rare") => 2,
        _ => 3,
    }
}

/// Relic reward rarity from its Intact drop chance (percent).
fn relic_rarity(intact_chance: f64) -> &'static str {
    if intact_chance >= 20.0 {
        "Common"
    } else if intact_chance >= 6.0 {
        "Uncommon"
    } else {
        "Rare"
    }
}

fn pretty_last_segment(id: &str) -> String {
    let last = id.rsplit('/').next().unwrap_or(id);
    let mut out = String::with_capacity(last.len() + 4);
    for (i, ch) in last.chars().enumerate() {
        if i > 0 && ch.is_uppercase() {
            out.push(' ');
        }
        out.push(ch);
    }
    out
}

fn sources_from_drops(drops: Option<&Value>, vaulted_relics: &HashMap<String, bool>) -> Vec<Source> {
    let Some(drops) = drops.and_then(Value::as_array) else { return Vec::new() };

    // Relics: one entry per relic, keeping the Intact chance and rarity when present.
    let mut relics: HashMap<String, Source> = HashMap::new();
    let mut others: HashMap<String, Source> = HashMap::new();

    for drop in drops {
        let Some(location) = s(drop, "location") else { continue };
        let chance = drop.get("chance").and_then(Value::as_f64).unwrap_or(0.0);
        // The dataset mixes fractions and percents; normalize to percent.
        let chance = if chance <= 1.0 { chance * 100.0 } else { chance };
        let rarity = s(drop, "rarity").map(str::to_owned);

        if let Some((base, refinement)) = relic_base(location) {
            let intact = matches!(refinement, None | Some("Intact"));
            let vaulted = vaulted_relics.get(base).copied().unwrap_or(false);
            let entry = relics.entry(base.to_owned()).or_insert_with(|| Source {
                name: base.to_owned(),
                chance,
                rarity: rarity.clone(),
                relic: true,
                vaulted,
            });
            if intact {
                entry.chance = chance;
                entry.rarity = rarity;
            }
            // The dataset's relic rarity labels are unreliable (intact commons appear as
            // "Uncommon"); the Intact chances are not: ~25.33 common, ~11 uncommon, ~2 rare.
            entry.rarity = Some(relic_rarity(entry.chance).to_owned());
        } else {
            let entry = others.entry(location.to_owned()).or_insert_with(|| Source {
                name: location.to_owned(),
                chance,
                rarity: rarity.clone(),
                relic: false,
                vaulted: false,
            });
            if chance > entry.chance {
                entry.chance = chance;
                entry.rarity = rarity;
            }
        }
    }

    let mut relics: Vec<Source> = relics.into_values().collect();
    relics.sort_by(|a, b| {
        a.vaulted
            .cmp(&b.vaulted)
            .then(rarity_rank(a.rarity.as_deref()).cmp(&rarity_rank(b.rarity.as_deref())))
            .then(a.name.cmp(&b.name))
    });

    let mut others: Vec<Source> = others.into_values().collect();
    others.sort_by(|a, b| b.chance.total_cmp(&a.chance).then(a.name.cmp(&b.name)));
    others.truncate(6);

    relics.extend(others);
    relics
}

pub fn build(files: &HashMap<String, Value>) -> CmdResult<Catalog> {
    // Relic vault status by base name ("Axi A1" -> vaulted?).
    let mut vaulted_relics: HashMap<String, bool> = HashMap::new();
    for relic in arr(files, "Relics")? {
        if let Some(name) = s(relic, "name") {
            let vaulted = b(relic, "vaulted");
            vaulted_relics
                .entry(relic_name_base(name).to_owned())
                .and_modify(|v| *v = *v && vaulted)
                .or_insert(vaulted);
        }
    }

    // Lookup tables for parts.
    let mut parts: HashMap<&str, &Value> = HashMap::new();
    for c in arr(files, "Components")? {
        if let Some(id) = s(c, "uniqueName") {
            parts.entry(id).or_insert(c);
        }
    }
    let mut resources: HashMap<&str, &Value> = HashMap::new();
    for r in arr(files, "Resources")? {
        if let Some(id) = s(r, "uniqueName") {
            resources.entry(id).or_insert(r);
        }
    }
    let mut everything: HashMap<&str, &Value> = HashMap::new();
    for file in ITEM_FILES {
        for e in arr(files, file)? {
            if let Some(id) = s(e, "uniqueName") {
                everything.entry(id).or_insert(e);
            }
        }
    }

    let mut items = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for file in ITEM_FILES {
        for entry in arr(files, file)? {
            let Some(category) = category_of(file, entry) else { continue };
            let (Some(id), Some(name)) = (s(entry, "uniqueName"), s(entry, "name")) else { continue };
            if !seen.insert(id.to_owned()) {
                continue;
            }

            let components = entry
                .get("components")
                .and_then(Value::as_array)
                .map(|list| {
                    list.iter()
                        .filter_map(|c| {
                            let cid = s(c, "uniqueName")?;
                            Some(resolve_component(
                                cid,
                                u(c, "itemCount").unwrap_or(1),
                                &parts,
                                &resources,
                                &everything,
                                &vaulted_relics,
                            ))
                        })
                        .collect::<Vec<_>>()
                })
                .map(merge_duplicates)
                .unwrap_or_default();

            // Necramechs level to 40; the dataset leaves their cap out.
            let default_cap = if category == "necramech" { 40 } else { 30 };
            let max_rank = u(entry, "maxLevelCap").map(|r| r as u32).unwrap_or(default_cap);
            let prime = b(entry, "isPrime");
            let vaulted = prime
                && (b(entry, "vaulted")
                    || (components.iter().any(|c| c.sources.iter().any(|s| s.relic))
                        && components
                            .iter()
                            .flat_map(|c| c.sources.iter().filter(|s| s.relic))
                            .all(|s| s.vaulted)));

            items.push(Item {
                id: id.to_owned(),
                name: name.to_owned(),
                category: category.to_owned(),
                kind: s(entry, "type").unwrap_or_default().to_owned(),
                image: s(entry, "imageName").map(str::to_owned),
                mastery_req: u(entry, "masteryReq").unwrap_or(0) as u32,
                max_rank,
                prime,
                vaulted,
                bp_credits: u(entry, "bpCost"),
                market_plat: u(entry, "marketCost"),
                build_credits: u(entry, "buildPrice"),
                build_secs: u(entry, "buildTime"),
                released: s(entry, "releaseDate").map(str::to_owned),
                wiki: s(entry, "wikiaUrl").map(str::to_owned),
                components,
            });
        }
    }

    items.sort_by(|a, b| a.name.cmp(&b.name));
    let name_of = |id: &str| {
        [&parts, &resources, &everything].iter().find_map(|table| s(table.get(id)?, "name")).map(str::to_owned)
    };
    let recipes = part_recipes(files.get(RECIPES_FILE), &items, name_of);
    Ok(Catalog { version: CATALOG_VERSION, built_at: now_ms(), items, recipes })
}

/// The recipes of what the items are made of, when that is built too (a chassis, a Fieldron).
/// Whole items used as an ingredient have their own entry in the catalog, so they are left out.
fn part_recipes(
    table: Option<&Value>,
    items: &[Item],
    name_of: impl Fn(&str) -> Option<String>,
) -> BTreeMap<String, Recipe> {
    let Some(table) = table.and_then(Value::as_object) else { return BTreeMap::new() };
    let needed: std::collections::HashSet<&str> = items
        .iter()
        .flat_map(|i| &i.components)
        .filter(|c| c.kind == "part" || c.kind == "resource")
        .map(|c| c.id.as_str())
        .collect();

    let mut recipes: BTreeMap<String, Recipe> = BTreeMap::new();
    for (blueprint, entry) in table {
        let Some(result) = s(entry, "resultType").filter(|id| needed.contains(id)) else { continue };
        let ingredients: Vec<Ingredient> = entry
            .get("ingredients")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(|i| {
                let id = s(i, "ItemType")?;
                Some(Ingredient {
                    id: id.to_owned(),
                    name: name_of(id).unwrap_or_else(|| pretty_last_segment(id)),
                    count: u(i, "ItemCount").unwrap_or(1),
                })
            })
            .collect();
        // Two blueprints may claim one part, by a slip in the data: the one named after it is right.
        let named_after = blueprint.strip_suffix("Blueprint") == Some(result);
        if ingredients.is_empty() || (recipes.contains_key(result) && !named_after) {
            continue;
        }
        recipes.insert(
            result.to_owned(),
            Recipe {
                blueprint: blueprint.clone(),
                credits: u(entry, "buildPrice").unwrap_or(0),
                secs: u(entry, "buildTime").unwrap_or(0),
                makes: u(entry, "num").unwrap_or(1).max(1),
                ingredients,
            },
        );
    }
    recipes
}

/// What a recipe ingredient is, from its path and name.
fn classify(id: &str, name: &str) -> &'static str {
    if name == "Blueprint" || name.ends_with(" Blueprint") {
        "blueprint"
    } else if id.contains("/Recipes/") || id.contains("/Vehicles/") || id.contains("Necromech") {
        "part"
    } else if id.starts_with("/Lotus/Weapons/") || id.starts_with("/Lotus/Powersuits/") {
        "item"
    } else {
        "resource"
    }
}

/// The dataset sometimes lists one ingredient twice (two Bronco Prime for Akbronco Prime).
/// Keeps first-seen order: blueprint, then parts, as the game shows them.
fn merge_duplicates(list: Vec<Component>) -> Vec<Component> {
    let mut out: Vec<Component> = Vec::with_capacity(list.len());
    for c in list {
        match out.iter_mut().find(|o| o.id == c.id) {
            Some(existing) => existing.count += c.count,
            None => out.push(c),
        }
    }
    // Blueprint first, then parts and items, resources last.
    out.sort_by_key(|c| match c.kind.as_str() {
        "blueprint" => 0,
        "part" | "item" => 1,
        _ => 2,
    });
    out
}

fn resolve_component(
    id: &str,
    count: u64,
    parts: &HashMap<&str, &Value>,
    resources: &HashMap<&str, &Value>,
    everything: &HashMap<&str, &Value>,
    vaulted_relics: &HashMap<String, bool>,
) -> Component {
    if let Some(p) = parts.get(id) {
        let name = s(p, "name").unwrap_or("Part").to_owned();
        // The components table also lists resources (Orokin Cell, Kuva…) and whole items.
        let kind = classify(id, &name);
        return Component {
            id: id.to_owned(),
            name,
            image: s(p, "imageName").map(str::to_owned),
            count,
            kind: kind.to_owned(),
            tradable: b(p, "tradable"),
            ducats: u(p, "ducats"),
            sources: if kind == "resource" { Vec::new() } else { sources_from_drops(p.get("drops"), vaulted_relics) },
        };
    }
    if let Some(r) = resources.get(id) {
        return Component {
            id: id.to_owned(),
            name: s(r, "name").unwrap_or("Resource").to_owned(),
            image: s(r, "imageName").map(str::to_owned),
            count,
            // Necramech parts are filed as resources but are farmed and built like parts.
            kind: if classify(id, "") == "part" { "part" } else { "resource" }.to_owned(),
            tradable: b(r, "tradable"),
            ducats: None,
            sources: Vec::new(),
        };
    }
    if let Some(e) = everything.get(id) {
        // Another item used as an ingredient (e.g. two Bronco Prime for Akbronco Prime),
        // or a Necramech part that the dataset files under Misc.
        let kind = classify(id, s(e, "name").unwrap_or_default());
        return Component {
            id: id.to_owned(),
            name: s(e, "name").unwrap_or("Item").to_owned(),
            image: s(e, "imageName").map(str::to_owned),
            count,
            kind: kind.to_owned(),
            tradable: b(e, "tradable"),
            ducats: u(e, "ducats"),
            sources: sources_from_drops(e.get("drops"), vaulted_relics),
        };
    }
    let looks_like_part = id.contains("/Recipes/") || id.contains("Component") || id.contains("Part");
    Component {
        id: id.to_owned(),
        name: pretty_last_segment(id),
        image: None,
        count,
        kind: if looks_like_part { "part" } else { "resource" }.to_owned(),
        tradable: false,
        ducats: None,
        sources: Vec::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn relic_rarity_from_intact_chance() {
        assert_eq!(relic_rarity(25.33), "Common");
        assert_eq!(relic_rarity(11.0), "Uncommon");
        assert_eq!(relic_rarity(2.0), "Rare");
    }

    #[test]
    fn relic_names() {
        assert_eq!(relic_base("Axi B1 Relic (Radiant)"), Some(("Axi B1", Some("Radiant"))));
        assert_eq!(relic_base("Lith C2 Relic"), Some(("Lith C2", None)));
        assert_eq!(relic_base("Lephantis"), None);
        assert_eq!(relic_name_base("Axi A1 Exceptional"), "Axi A1");
        assert_eq!(relic_name_base("Requiem I Intact"), "Requiem I");
    }

    #[test]
    fn recipes_of_parts() {
        let component = |id: &str, kind: &str| Component {
            id: id.into(),
            name: "Part".into(),
            image: None,
            count: 1,
            kind: kind.into(),
            tradable: false,
            ducats: None,
            sources: Vec::new(),
        };
        let item: Item = serde_json::from_value(serde_json::json!({
            "id": "/X", "name": "X", "category": "warframe", "kind": "", "masteryReq": 0, "maxRank": 30,
            "prime": false, "vaulted": false,
            "components": [component("/XChassisComponent", "part"), component("/XBarrel", "part"), component("/Bolto", "item")],
        }))
        .unwrap();
        let ore = |count: u64| serde_json::json!([{ "ItemType": "/Items/RedOre", "ItemCount": count }]);
        let table = serde_json::json!({
            "/XChassisBlueprint": { "resultType": "/XChassisComponent", "buildPrice": 15000, "buildTime": 43200, "num": 1, "ingredients": ore(300) },
            "/XBarrelBlueprint": { "resultType": "/XBarrel", "buildPrice": 1, "buildTime": 2, "num": 1, "ingredients": ore(5) },
            "/XStockBlueprint": { "resultType": "/XBarrel", "buildPrice": 1, "buildTime": 2, "num": 1, "ingredients": ore(9) },
            "/BoltoBlueprint": { "resultType": "/Bolto", "ingredients": ore(1) },
            "/UnrelatedBlueprint": { "resultType": "/Unrelated", "ingredients": ore(1) },
        });
        let recipes = part_recipes(Some(&table), std::slice::from_ref(&item), |id| (id == "/Items/Named").then(|| "Named".into()));
        assert_eq!(recipes.keys().collect::<Vec<_>>(), ["/XBarrel", "/XChassisComponent"]);
        assert_eq!(recipes["/XBarrel"].blueprint, "/XBarrelBlueprint");
        assert_eq!(
            recipes["/XChassisComponent"],
            Recipe {
                blueprint: "/XChassisBlueprint".into(),
                credits: 15000,
                secs: 43200,
                makes: 1,
                ingredients: vec![Ingredient { id: "/Items/RedOre".into(), name: "Red Ore".into(), count: 300 }],
            }
        );
        assert!(part_recipes(None, &[item], |_| None).is_empty());
    }

    #[test]
    fn pretty_names() {
        assert_eq!(pretty_last_segment("/Lotus/Types/Items/MiscItems/OrokinCell"), "Orokin Cell");
    }
}
