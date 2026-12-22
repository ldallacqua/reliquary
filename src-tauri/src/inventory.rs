//! The player's inventory, read from the running game. READ-ONLY, always.
//!
//! A prototype: only `examples/inventory_probe.rs` uses it, and no command of the app does yet.
//!
//! The game keeps the inventory its servers sent it as JSON in its own memory. This finds that text
//! and keeps item types and amounts. It opens the process with read rights only, so Windows itself
//! refuses a write; `never_writes_to_another_process` keeps every way to write out of the backend.
//! It never looks for, keeps or prints the account ID, the player's name or a login token.

use memchr::memmem;
use serde::Deserialize;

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
}

/// Every whole inventory in `memory`. Cut or overwritten copies don't parse, and are left out.
pub fn find(memory: &[u8]) -> Vec<Inventory> {
    memmem::find_iter(memory, ANCHOR)
        .filter_map(|at| {
            let start = enclosing_brace(memory, at)?;
            let end = memory.len().min(start + MAX_JSON);
            serde_json::Deserializer::from_slice(&memory[start..end]).into_iter().next()?.ok()
        })
        .collect()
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

#[cfg(windows)]
mod reader {
    use std::{ffi::c_void, mem::size_of};

    use windows_sys::Win32::{
        Foundation::{CloseHandle, HANDLE, INVALID_HANDLE_VALUE},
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

    use super::{Inventory, MAX_JSON, find};
    use crate::error::{CmdError, CmdResult};

    const GAME: &str = "Warframe.x64.exe";
    /// Read at a time. Windows overlap by `MAX_JSON`, so an inventory on a border is seen whole.
    const WINDOW: usize = 32 << 20;

    struct Handle(HANDLE);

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
            return Err(CmdError::io(std::io::Error::last_os_error()));
        }
        let process = Handle(raw);
        let mut found: Vec<Inventory> = Vec::new();
        for (base, len) in regions(&process) {
            let mut offset = 0;
            loop {
                let size = WINDOW.min(len - offset);
                for inventory in find(&copy(&process, base + offset, size)) {
                    if !found.contains(&inventory) {
                        found.push(inventory);
                    }
                }
                if offset + size >= len {
                    break;
                }
                offset += WINDOW - MAX_JSON;
            }
        }
        Ok(found)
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

    /// Copies `len` bytes at `address` into our own memory; empty if the game just freed them.
    fn copy(process: &Handle, address: usize, len: usize) -> Vec<u8> {
        let mut buffer = vec![0u8; len];
        let mut read = 0usize;
        // SAFETY: `buffer` holds `len` bytes, and the call writes at most that many, into it alone.
        unsafe {
            ReadProcessMemory(
                process.0,
                address as *const c_void,
                buffer.as_mut_ptr().cast(),
                len,
                &mut read,
            );
        }
        buffer.truncate(read);
        buffer
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r#"{"Suits":[{"ItemType":"/Lotus/A","XP":1}],"Upgrades":[{"UpgradeFingerprint":"{\"lvl\":3}"}],"RegularCredits":1234,"MiscItems":[{"ItemCount":7,"ItemType":"/Lotus/Ore"}],"Recipes":[{"ItemCount":2,"ItemType":"/Lotus/ABlueprint"}],"PendingRecipes":[]}"#;

    #[test]
    fn finds_an_inventory_between_other_bytes() {
        let mut memory = b"\x00noise }{ \x00".to_vec();
        memory.extend_from_slice(SAMPLE.as_bytes());
        memory.extend_from_slice(b"\x00\xff more");
        let found = find(&memory);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].regular_credits, 1234);
        assert_eq!(found[0].misc_items[0].item_count, 7);
        assert_eq!(found[0].recipes[0].item_type, "/Lotus/ABlueprint");
        assert_eq!(found[0].suits.len(), 1);
    }

    #[test]
    fn leaves_out_broken_copies() {
        assert!(find(&SAMPLE.as_bytes()[..SAMPLE.len() - 20]).is_empty());
        assert!(find(&SAMPLE.as_bytes()[10..]).is_empty());
        assert!(find(br#"{"RegularCredits":5}"#).is_empty());
        assert!(find(b"").is_empty());
    }

    /// The Windows part, on this test's own process: never on the game.
    #[cfg(windows)]
    #[test]
    fn reads_a_process() {
        let held = SAMPLE.replace("1234", "987654").into_bytes();
        let found = read(std::process::id()).expect("own process opens");
        assert!(found.iter().any(|i| i.regular_credits == 987_654));
        drop(std::hint::black_box(held));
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
