//! The player's inventory, read from the running game. READ-ONLY, always.
//!
//! The game keeps the inventory its servers sent it as JSON in its own memory. This finds that text
//! and keeps item types and amounts. It opens the process with read rights only, so Windows itself
//! refuses a write; `never_writes_to_another_process` keeps every way to write out of the backend.
//! It never looks for, keeps or prints the account ID, the player's name or a login token.
//!
//! One pass per click, and only for a player who turned it on. The last result stays in
//! `inventory.json`, so the Foundry can be consulted with the game closed.

use std::{
    collections::{BTreeMap, BTreeSet},
    path::{Path, PathBuf},
    sync::Mutex,
};

use memchr::memmem;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{
    error::{CmdError, CmdResult},
    http,
};

/// A key only the inventory's top level has.
const ANCHOR: &[u8] = b"\"RegularCredits\":";
/// Longest inventory looked for. A real one was under 1 MB.
const MAX_JSON: usize = 8 << 20;

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Stack {
    pub item_type: String,
    #[serde(default)]
    pub item_count: i64,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Gear {
    pub item_type: String,
}

/// The few fields Reliquary needs. Serde drops everything else in the JSON.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Inventory {
    pub regular_credits: i64,
    /// Resources and built parts.
    pub misc_items: Vec<Stack>,
    /// Blueprints.
    pub recipes: Vec<Stack>,
    /// What the Foundry is building.
    #[serde(default)]
    pub pending_recipes: Vec<Gear>,
    #[serde(default)]
    pub suits: Vec<Gear>,
    #[serde(default)]
    pub long_guns: Vec<Gear>,
    #[serde(default)]
    pub pistols: Vec<Gear>,
    #[serde(default)]
    pub melee: Vec<Gear>,
    #[serde(default)]
    pub space_suits: Vec<Gear>,
    #[serde(default)]
    pub space_guns: Vec<Gear>,
    #[serde(default)]
    pub space_melee: Vec<Gear>,
    #[serde(default)]
    pub mech_suits: Vec<Gear>,
    #[serde(default)]
    pub sentinels: Vec<Gear>,
    #[serde(default)]
    pub sentinel_weapons: Vec<Gear>,
    /// When the game last got it from its servers.
    #[serde(default)]
    last_inventory_sync: Option<SyncMark>,
}

/// A database mark that starts with its time. Only the time is ever used.
#[derive(Debug, Clone, PartialEq, Deserialize)]
struct SyncMark {
    #[serde(rename = "$oid")]
    oid: String,
}

impl Inventory {
    /// When the game last got it from its servers, in milliseconds.
    pub fn synced_at(&self) -> Option<u64> {
        let secs = self.last_inventory_sync.as_ref()?.oid.get(..8)?;
        u64::from_str_radix(secs, 16).ok().map(|s| s * 1000)
    }

    fn gear(&self) -> impl Iterator<Item = &Gear> {
        [
            &self.suits,
            &self.long_guns,
            &self.pistols,
            &self.melee,
            &self.space_suits,
            &self.space_guns,
            &self.space_melee,
            &self.mech_suits,
            &self.sentinels,
            &self.sentinel_weapons,
        ]
        .into_iter()
        .flatten()
    }
}

/// What the app keeps and the UI gets: item types and amounts, nothing about the player.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InventorySnapshot {
    pub read_at: u64,
    /// When the game last got the inventory from its servers: what it shows is from then.
    pub synced_at: Option<u64>,
    pub credits: i64,
    /// Resources, built parts, blueprints and built items, by type.
    pub items: BTreeMap<String, i64>,
    /// Blueprints being built now.
    pub building: BTreeSet<String>,
}

impl InventorySnapshot {
    fn new(inventory: &Inventory, read_at: u64) -> Self {
        let mut items = BTreeMap::new();
        for stack in inventory.misc_items.iter().chain(&inventory.recipes) {
            if stack.item_count > 0 {
                *items.entry(stack.item_type.clone()).or_default() += stack.item_count;
            }
        }
        for gear in inventory.gear() {
            *items.entry(gear.item_type.clone()).or_default() += 1;
        }
        Self {
            read_at,
            synced_at: inventory.synced_at(),
            credits: inventory.regular_credits,
            items,
            building: inventory.pending_recipes.iter().map(|g| g.item_type.clone()).collect(),
        }
    }
}

fn cache_path(data_dir: &Path) -> PathBuf {
    data_dir.join("inventory.json")
}

/// The last inventory read, if any.
pub fn read_cached(data_dir: &Path) -> Option<InventorySnapshot> {
    serde_json::from_slice(&std::fs::read(cache_path(data_dir)).ok()?).ok()
}

/// Forgets the last inventory read.
pub fn clear(data_dir: &Path) -> CmdResult<()> {
    match std::fs::remove_file(cache_path(data_dir)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.into()),
        _ => Ok(()),
    }
}

/// The newest of the inventories found: the game may still hold an older one.
fn newest(found: &[Inventory]) -> Option<&Inventory> {
    found.iter().max_by_key(|i| i.synced_at())
}

/// Reads the running game once and keeps the result.
pub fn refresh(data_dir: &Path, busy: &Mutex<()>) -> CmdResult<InventorySnapshot> {
    // Checked here too, not only in the UI: off until the player turns it on.
    if !turned_on(data_dir) {
        return Err(CmdError::new("inventory-off", "reading the inventory is turned off"));
    }
    let Ok(_one_at_a_time) = busy.try_lock() else {
        return Err(CmdError::new("inventory-busy", "a reading is already running"));
    };
    let pid = game_pid().ok_or_else(|| CmdError::new("game-closed", "Warframe isn't running"))?;
    let found = read(pid)?;
    let inventory = newest(&found)
        .ok_or_else(|| CmdError::new("inventory-missing", "no inventory in the game's memory"))?;
    let snapshot = InventorySnapshot::new(inventory, http::now_ms());
    http::write_atomic(&cache_path(data_dir), &serde_json::to_vec(&snapshot)?)?;
    Ok(snapshot)
}

/// The player's own switch, as saved with their data (`store.ts`, `inventoryOn`).
fn turned_on(data_dir: &Path) -> bool {
    std::fs::read(data_dir.join("user.json"))
        .ok()
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
        .is_some_and(|user| user["inventoryOn"] == true)
}

/// The inventory whose anchor is at `at`. A cut or overwritten copy doesn't parse, and is left out.
fn parse_at(memory: &[u8], at: usize) -> Option<Inventory> {
    let start = enclosing_brace(memory, at)?;
    let end = memory.len().min(start + MAX_JSON);
    serde_json::Deserializer::from_slice(&memory[start..end]).into_iter().next()?.ok()
}

/// The `{` of the object that holds position `at`. Braces inside strings (the game nests JSON as
/// text) come in pairs, so counting them is enough; a wrong guess fails to parse.
fn enclosing_brace(memory: &[u8], at: usize) -> Option<usize> {
    let mut depth = 0usize;
    for i in (at.saturating_sub(MAX_JSON)..at).rev() {
        match memory[i] {
            b'}' => depth += 1,
            b'{' if depth == 0 => return Some(i),
            b'{' => depth -= 1,
            0 => return None,
            _ => {}
        }
    }
    None
}

#[cfg(windows)]
pub use reader::{game_pid, read};

/// Warframe runs on Windows only.
#[cfg(not(windows))]
pub fn game_pid() -> Option<u32> {
    None
}

#[cfg(not(windows))]
pub fn read(_pid: u32) -> CmdResult<Vec<Inventory>> {
    Ok(Vec::new())
}

#[cfg(windows)]
mod reader {
    use std::{
        ffi::c_void,
        mem::size_of,
        sync::atomic::{AtomicUsize, Ordering},
    };

    use windows_sys::Win32::{
        Foundation::{CloseHandle, ERROR_ACCESS_DENIED, HANDLE, INVALID_HANDLE_VALUE},
        System::{
            Diagnostics::{
                Debug::ReadProcessMemory,
                ToolHelp::{
                    CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
                    TH32CS_SNAPPROCESS,
                },
            },
            Memory::{
                MEM_COMMIT, MEM_PRIVATE, MEMORY_BASIC_INFORMATION, PAGE_GUARD, PAGE_READWRITE,
                VirtualQueryEx,
            },
            Threading::{OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ},
        },
    };

    use super::{ANCHOR, Inventory, MAX_JSON, memmem, parse_at};
    use crate::error::{CmdError, CmdResult};

    const GAME: &str = "Warframe.x64.exe";
    /// Read at a time by each thread, into a buffer it reuses. Small, so it stays in the cache.
    const CHUNK: usize = 1 << 20;
    /// Threads at most, and never more than half the processor's: the game is running.
    const MAX_THREADS: usize = 8;
    const PAGE: usize = 4096;

    struct Handle(HANDLE);

    // SAFETY: a process handle may be used from any thread; it is only read through and closed once.
    unsafe impl Sync for Handle {}

    impl Drop for Handle {
        fn drop(&mut self) {
            // SAFETY: the handle was opened here, is valid, and is closed once.
            unsafe { CloseHandle(self.0) };
        }
    }

    /// The running game, if there is one.
    pub fn game_pid() -> Option<u32> {
        // SAFETY: plain Win32 calls; `entry` is zeroed plain data with its size set, as documented.
        unsafe {
            let raw = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if raw == INVALID_HANDLE_VALUE {
                return None;
            }
            let list = Handle(raw);
            let mut entry: PROCESSENTRY32W = std::mem::zeroed();
            entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;
            let mut more = Process32FirstW(list.0, &mut entry);
            while more != 0 {
                let len = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(0);
                if String::from_utf16_lossy(&entry.szExeFile[..len]).eq_ignore_ascii_case(GAME) {
                    return Some(entry.th32ProcessID);
                }
                more = Process32NextW(list.0, &mut entry);
            }
        }
        None
    }

    /// Reads a process once and returns the different inventories found in it.
    pub fn read(pid: u32) -> CmdResult<Vec<Inventory>> {
        // Read and query rights only. Never add another right here.
        // SAFETY: a plain call; a null handle is checked below.
        let raw = unsafe { OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, 0, pid) };
        if raw.is_null() {
            let error = std::io::Error::last_os_error();
            // Refused: it stops here. Never look for another way in.
            return Err(if error.raw_os_error() == Some(ERROR_ACCESS_DENIED as i32) {
                CmdError::new("game-denied", error.to_string())
            } else {
                CmdError::io(error)
            });
        }
        let process = Handle(raw);
        let regions = regions(&process);
        let mut found: Vec<Inventory> = Vec::new();
        for (region, at) in anchors(&process, &regions) {
            // Only around an anchor is anything longer than a chunk read.
            let (base, len) = regions[region];
            let from = base.max(at.saturating_sub(MAX_JSON));
            let to = (base + len).min(at + MAX_JSON);
            let mut around = vec![0u8; to - from];
            let read = copy(&process, from, &mut around);
            if let Some(inventory) = parse_at(&around[..read], (at - from).min(read))
                && !found.contains(&inventory)
            {
                found.push(inventory);
            }
        }
        Ok(found)
    }

    /// Where the anchor is, as (region, address). Every thread takes the next chunk not yet taken.
    fn anchors(process: &Handle, regions: &[(usize, usize)]) -> Vec<(usize, usize)> {
        let chunks: Vec<(usize, usize)> = regions
            .iter()
            .enumerate()
            .flat_map(|(region, &(_, len))| (0..len).step_by(CHUNK).map(move |offset| (region, offset)))
            .collect();
        let half = std::thread::available_parallelism().map_or(1, |n| n.get() / 2);
        let next = AtomicUsize::new(0);
        let work = || {
            // A chunk also reads the first bytes of the next one, for an anchor across the border.
            let mut buffer = vec![0u8; CHUNK + ANCHOR.len() - 1];
            let finder = memmem::Finder::new(ANCHOR);
            let mut hits = Vec::new();
            while let Some(&(region, offset)) = chunks.get(next.fetch_add(1, Ordering::Relaxed)) {
                let (base, len) = regions[region];
                let mut address = base + offset;
                let end = base + len.min(offset + buffer.len());
                while address < end {
                    let read = copy(process, address, &mut buffer[..end - address]);
                    hits.extend(finder.find_iter(&buffer[..read]).map(|i| (region, address + i)));
                    // The game may have just freed a page: go on after it.
                    address = (address + read + PAGE) & !(PAGE - 1);
                }
            }
            hits
        };
        let mut hits: Vec<(usize, usize)> = std::thread::scope(|scope| {
            let threads: Vec<_> = (0..half.clamp(1, MAX_THREADS)).map(|_| scope.spawn(work)).collect();
            threads.into_iter().flat_map(|t| t.join().unwrap_or_default()).collect()
        });
        hits.sort_unstable();
        hits
    }

    /// The process's own data in use, as (address, length), with neighbors joined.
    fn regions(process: &Handle) -> Vec<(usize, usize)> {
        let mut out: Vec<(usize, usize)> = Vec::new();
        let mut address = 0usize;
        loop {
            // SAFETY: `info` is plain data of the size passed; the call only fills it.
            let (info, written) = unsafe {
                let mut info: MEMORY_BASIC_INFORMATION = std::mem::zeroed();
                let size = size_of::<MEMORY_BASIC_INFORMATION>();
                let written = VirtualQueryEx(process.0, address as *const c_void, &mut info, size);
                (info, written)
            };
            if written == 0 || info.RegionSize == 0 {
                return out;
            }
            let base = info.BaseAddress as usize;
            let data = info.State == MEM_COMMIT
                && info.Type == MEM_PRIVATE
                && info.Protect & PAGE_READWRITE != 0
                && info.Protect & PAGE_GUARD == 0;
            if data {
                match out.last_mut() {
                    Some((start, len)) if *start + *len == base => *len += info.RegionSize,
                    _ => out.push((base, info.RegionSize)),
                }
            }
            let Some(next) = base.checked_add(info.RegionSize) else { return out };
            address = next;
        }
    }

    /// Copies what is at `address` into our own `buffer`, and says how many bytes came.
    fn copy(process: &Handle, address: usize, buffer: &mut [u8]) -> usize {
        let mut read = 0usize;
        // SAFETY: the call writes at most `buffer.len()` bytes, into `buffer` alone.
        unsafe {
            ReadProcessMemory(
                process.0,
                address as *const c_void,
                buffer.as_mut_ptr().cast(),
                buffer.len(),
                &mut read,
            );
        }
        read
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r#"{"Suits":[{"ItemType":"/Lotus/A","XP":1},{"ItemType":"/Lotus/A","XP":0}],"Upgrades":[{"UpgradeFingerprint":"{\"lvl\":3}"}],"RegularCredits":1234,"MiscItems":[{"ItemCount":7,"ItemType":"/Lotus/Ore"},{"ItemCount":0,"ItemType":"/Lotus/Gone"}],"Recipes":[{"ItemCount":2,"ItemType":"/Lotus/ABlueprint"}],"PendingRecipes":[{"ItemType":"/Lotus/BBlueprint"}],"LastInventorySync":{"$oid":"650000000000000000000000"}}"#;

    /// Every whole inventory in `memory`.
    fn find(memory: &[u8]) -> Vec<Inventory> {
        memmem::find_iter(memory, ANCHOR).filter_map(|at| parse_at(memory, at)).collect()
    }

    fn sample() -> Inventory {
        find(SAMPLE.as_bytes()).remove(0)
    }

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("reliquary-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn finds_an_inventory_between_other_bytes() {
        let mut memory = b"\x00noise }{ \x00".to_vec();
        memory.extend_from_slice(SAMPLE.as_bytes());
        memory.extend_from_slice(b"\x00\xff more");
        let found = find(&memory);
        assert_eq!(found, [sample()]);
        assert_eq!(found[0].regular_credits, 1234);
        assert_eq!(found[0].recipes[0].item_type, "/Lotus/ABlueprint");
    }

    #[test]
    fn leaves_out_broken_copies() {
        assert!(find(&SAMPLE.as_bytes()[..SAMPLE.len() - 20]).is_empty());
        assert!(find(&SAMPLE.as_bytes()[10..]).is_empty());
        assert!(find(br#"{"RegularCredits":5}"#).is_empty());
        assert!(find(b"").is_empty());
    }

    #[test]
    fn keeps_types_and_amounts_only() {
        let snapshot = InventorySnapshot::new(&sample(), 5);
        assert_eq!(
            serde_json::to_value(&snapshot).unwrap(),
            serde_json::json!({
                "readAt": 5,
                "syncedAt": 0x6500_0000u64 * 1000,
                "credits": 1234,
                "items": { "/Lotus/A": 2, "/Lotus/ABlueprint": 2, "/Lotus/Ore": 7 },
                "building": ["/Lotus/BBlueprint"],
            })
        );
    }

    #[test]
    fn takes_the_newest_inventory() {
        let old = sample();
        let mut new = sample();
        new.last_inventory_sync = Some(SyncMark { oid: "660000000000000000000000".into() });
        let mut unknown = sample();
        unknown.last_inventory_sync = None;
        assert_eq!(newest(&[old, new.clone(), unknown]), Some(&new));
        assert_eq!(newest(&[]), None);
    }

    /// Off by default. Each of these returns before the game is even looked for.
    #[test]
    fn reads_nothing_until_turned_on() {
        let dir = temp_dir("inventory-off");
        for user in [None, Some("{}"), Some(r#"{"inventoryOn":false}"#), Some(r#"{"inventoryOn":"yes"}"#)] {
            if let Some(user) = user {
                std::fs::write(dir.join("user.json"), user).unwrap();
            }
            assert_eq!(refresh(&dir, &Mutex::new(())).unwrap_err().code, "inventory-off");
        }
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn forgets_the_saved_inventory() {
        let dir = temp_dir("inventory-clear");
        let snapshot = InventorySnapshot::new(&sample(), 5);
        std::fs::write(cache_path(&dir), serde_json::to_vec(&snapshot).unwrap()).unwrap();
        assert_eq!(read_cached(&dir), Some(snapshot));
        clear(&dir).unwrap();
        clear(&dir).unwrap();
        assert_eq!(read_cached(&dir), None);
        std::fs::remove_dir_all(dir).unwrap();
    }

    /// The Windows part, on this test's own process: never on the game. The copies sit where a
    /// chunk ends, so that some are cut by a border.
    #[cfg(windows)]
    #[test]
    fn reads_a_process() {
        let mut held = vec![b' '; 6 << 20];
        let sizes = [987_654, 987_655, 987_656];
        for (n, credits) in sizes.iter().enumerate() {
            let text = SAMPLE.replace("1234", &credits.to_string());
            let anchor = text.find("\"RegularCredits\"").unwrap();
            let base = held.as_ptr() as usize;
            let border = (base + ((n + 1) << 20)).next_multiple_of(1 << 20) - base;
            let at = border - anchor - 4 * (n + 1);
            held[at - 1] = 0;
            held[at..at + text.len()].copy_from_slice(text.as_bytes());
        }
        let found = read(std::process::id()).expect("own process opens");
        for credits in sizes {
            assert!(found.iter().any(|i| i.regular_credits == credits), "{credits}");
        }
        drop(std::hint::black_box(held));
    }

    /// How fast a pass is, on this test's own process: `cargo test --release -- --ignored speed`.
    #[cfg(windows)]
    #[test]
    #[ignore = "a measurement, with 4 GB of memory"]
    fn speed() {
        let mut held: Vec<u64> = (0..(4u64 << 30) / 8).map(|n| n.wrapping_mul(0x9E37_79B9_7F4A_7C15)).collect();
        held[7] = 0;
        let text = SAMPLE.replace("1234", "987657");
        let sample = std::hint::black_box(text.into_bytes());
        let started = std::time::Instant::now();
        let found = read(std::process::id()).unwrap();
        println!("4 GB in {:.2} s, {} found", started.elapsed().as_secs_f32(), found.len());
        assert!(found.iter().any(|i| i.regular_credits == 987_657));
        drop(std::hint::black_box((held, sample)));
    }

    #[test]
    fn never_writes_to_another_process() {
        // Split, so that this list doesn't find itself.
        let banned = [
            concat!("WriteProcess", "Memory"),
            concat!("NtWriteVirtual", "Memory"),
            concat!("VirtualAlloc", "Ex"),
            concat!("VirtualProtect", "Ex"),
            concat!("CreateRemote", "Thread"),
            concat!("SetWindowsHook", "Ex"),
            concat!("PROCESS_VM_", "WRITE"),
            concat!("PROCESS_VM_", "OPERATION"),
            concat!("PROCESS_ALL_", "ACCESS"),
        ];
        let src = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        for file in std::fs::read_dir(src).unwrap().map(|f| f.unwrap().path()) {
            if file.extension().is_some_and(|e| e == "rs") {
                let text = std::fs::read_to_string(&file).unwrap();
                for name in banned {
                    assert!(!text.contains(name), "{name} in {}", file.display());
                }
            }
        }
    }
}
