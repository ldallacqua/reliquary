# Reliquary

A personal Warframe companion for Windows: a **Foundry** that shows what you can build and what is missing, and a **Mastery Helper** that tells you what to build next. No ads, no account, no overlay.

- **Mastery** comes from your public Warframe profile (the same data the in-game profile screen shows).
- **Parts and resources** come from your inventory, read from the running game when you log in and after each mission. That is off until you turn it on ([read this first](#read-only-always)). Without it, you mark your parts by hand. Either way, they stay on your PC.
- **Item data** comes from the community [WFCD warframe-items](https://github.com/WFCD/warframe-items) dataset, and the recipes of parts from [warframe-public-export-plus](https://github.com/calamity-inc/warframe-public-export-plus); **prices** from [warframe.market](https://warframe.market).

Reliquary isn't affiliated with Digital Extremes.

## Read-only, always

**Reliquary is not a cheat. It never writes to the game:** not to its memory, not to its files. It doesn't inject code, automate input, draw over the game or read network traffic.

If you turn it on, Reliquary reads your inventory from the running game's memory when the game receives it: at login, after a trip and at the end of each mission, for a few seconds at most, and never at any other moment. It knows when from the game's own log, which it listens to and doesn't keep. It opens the game with read rights only, so Windows itself refuses a write, and it takes item types and amounts, never your account ID, name or login. The result is saved on your PC and sent nowhere. An automated test fails if a way to write is ever added. The code is in [inventory.rs](src-tauri/src/inventory.rs), [gamelog.rs](src-tauri/src/gamelog.rs) and [watcher.rs](src-tauri/src/watcher.rs).

Read-only doesn't mean risk-free. [Warframe's EULA](https://www.warframe.com/eula) forbids unauthorized programs that collect information about the game, and Digital Extremes hasn't approved Reliquary, so your account may be at risk of a suspension or a ban. Reading the inventory is off until you accept that in the app, and you can turn it off in Settings, which deletes the saved inventory.

## Install

Download `Reliquary_<version>_x64-setup.exe` from the [latest release](https://github.com/ldallacqua/reliquary/releases/latest) and run it. It installs for your Windows user only, with no questions, and opens Reliquary. Windows SmartScreen may warn about an unknown publisher the first time: **More info → Run anyway**.

Reliquary updates itself. At every start it looks for a new version and installs it before it opens; while it is open, it downloads one quietly and offers **Update** in the title bar. Every update is signed, and Reliquary refuses one that isn't. More in [docs/desktop.md](docs/desktop.md).

## Run it from source

Needs Node 22+, pnpm 10, Rust (stable) and the Visual Studio C++ build tools.

```powershell
pnpm install
pnpm app:dev        # desktop app with hot reload
pnpm app:build      # installer in release/
```

If the build fails with path-length errors, point Cargo at a short folder:

```powershell
$env:CARGO_TARGET_DIR = "C:\rq-target"
```

## First run

1. Sign in at warframe.com in your browser. Press `F12`, open Application (Storage in Firefox) → Cookies → www.warframe.com, and copy the value of the `user-info` cookie. Don't share it, or any other warframe.com cookie: some keep you signed in.
2. Paste it in Reliquary, which keeps only the 24-character account ID from it, and pick your platform. The profile loads in a second or two.
3. Choose where your parts come from:
   - **By hand:** click a part on a card to cycle it (0 → owned), or open the item for bulk actions.
   - **From the game:** click **Read my inventory** in the Foundry, read the warning, and turn it on. Then log in to Warframe with Reliquary open: your inventory comes by itself, and again after each mission. Close Overwolf first, because only one program at a time can follow the game's log. The last reading stays available with the game closed.

Profile refreshes are rate-limited on purpose (2 min after a success, 15 min after a failure), because Warframe's profile service throttles by IP.

## Develop

| Command | What it does |
|---|---|
| `pnpm dev` | Frontend only, in a browser, on a mock backend (`src/lib/mock.ts`) |
| `pnpm check` | Everything CI checks: types, both test suites, clippy |
| `pnpm test` / `pnpm test:rust` | Unit tests (mastery math, what can be built / catalog, inventory, profile parsing, updates) |
| `pnpm typecheck` | TypeScript |
| `pnpm mock:catalog` | Rebuild `mock/catalog.json` from the cached WFCD files |
| `node scripts/review-shots.mjs` | Screenshot every state at 1280/1600/1920 in en and pt-BR (needs `pnpm dev` running) |
| `pnpm release` | Build, sign and publish a release that installed apps pick up ([how](docs/desktop.md#making-a-release)) |

The browser preview takes `?scenario=` (`synced`, `midgame`, `fresh`, `skipped`, `sync-error`, `catalog-error`, `loading`, `all-mastered`, `empty-log`) plus `?view=`, `?strategy=`, `?open=<item name>`, `?search=`, `?filter=buildable,almost`, `?inventory=` (`on`, `new`, `reading`, `closed`, `denied`, `missing`, `ask`), `?settings=1`, `?lang=` and `?update=<version>`.

Layout: `src-tauri/` (Rust: catalog builder, profile client with cooldown guard, market client, image cache), `src/lib/` (pure logic + data hooks), `src/components/` and `src/views/` (UI), `design/` (the design spec, tokens, motion presets and the reference prototype).

**Working on it, with or without an AI agent:** read [AGENTS.md](AGENTS.md) first. It is the one rulebook for every person and every agent (Claude, ChatGPT/Codex, Gemini, Copilot, Cursor, Windsurf, Cline, Aider, Junie).
