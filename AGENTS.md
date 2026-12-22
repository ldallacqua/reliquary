# Working on Reliquary

Reliquary is a Windows desktop companion for Warframe, with no ads and no account. Its **Foundry**
shows what you can build and what is missing, and its **Mastery Helper** says what to build next.
Both read mastery from the player's public Warframe profile. Parts come from the inventory read from
the running game, if the player turns that on, or from the player's own marks. This file is for anyone, human or AI, about
to change the code.

**One set of rules for every agent.** Claude, ChatGPT/Codex, Gemini, Copilot, Cursor, Windsurf,
Cline, Aider, Junie and any other agent work under this file and the documents it links, and
nothing else. A tool's own file (`CLAUDE.md`, `GEMINI.md`, `.cursor/`, `.github/copilot-instructions.md`
and the rest, listed [at the end](#where-each-tool-finds-these-rules)) only points here. Never write a
rule, a checklist or a procedure only in one of those: write it here or in `docs/`, and let the tool's
file point to it. Where a tool has a helper for a step (a browser panel, a subagent, a skill), it is
one way to do that step, next to the plain steps any agent can follow by hand.

Read first, in this order:

1. [README.md](README.md): what it does and how to run it.
2. [docs/desktop.md](docs/desktop.md): the window, the installer, the updates and how a release is made.
3. [design/DESIGN.md](design/DESIGN.md): the design system and every screen's spec. The UI follows it.
4. [design/strings.md](design/strings.md): the voice of every line of copy, in both languages.

## Rules that are not negotiable

1. **Read only. Never write to the game.** Reliquary is not a cheat and never becomes one: no writing
   to the game's memory or files, no injection, no overlay, no automated input, no reading of network
   traffic. It reads three things: the public profile service; the game's own log, for the last
   display name (`EE.log`) and to know when the inventory arrives (live, `gamelog.rs`); and, in `src-tauri/src/inventory.rs` alone, the inventory in the game's memory.
   That last one has its own limits:
   - The process is opened with read rights only. A test fails if a way to write appears.
   - It takes item types and amounts. Never the account ID, the name or a login token, and it never
     calls the game's servers.
   - It is off until the player turns it on, after a plain warning that Warframe's terms forbid
     unauthorized programs that collect information about the game, and that the account is at risk.
   - Never hide it from the game or work around its protections. If the game blocks it, it stops.
   - Once on, it reads by itself, only when the game's log says the inventory just arrived (a login, a
     trip, the end of a mission), because the game drops that text seconds later. A few passes, at most
     ten, and it stops. Never on a timer, never at any other moment.
   - Of the live log it keeps nothing. Another program holding it (only one can) is left alone.
   - An agent may run it on the game when the player asks for it, never on its own initiative. No test
     and no automatic script ever does.
2. **Digital Extremes' profile service is rate-limited by IP.** Bad or repeated requests can block the
   owner's IP from logging into Warframe. Never call it from tests, scripts, loops or "just to check":
   only the app calls it, when the player asks, behind the cooldown in `src-tauri/src/profile.rs`
   (2 minutes after a success, 15 after a failure). Validate the ID (24 hexadecimal characters) before
   any request, and never retry by yourself.
3. **A player's account ID and name are private.** Never commit, log, print or paste one, in code,
   tests, issues or commit messages. Sample data uses made-up names (`Orvane`, `Nyxveil`) and IDs
   that are obviously fake (`0123456789abcdef01234567`).
4. **Art and data come from open community sources**: items and art from
   [WFCD warframe-items](https://github.com/WFCD/warframe-items) (MIT), the recipes of parts from
   [warframe-public-export-plus](https://github.com/calamity-inc/warframe-public-export-plus) (MIT), and
   prices from [warframe.market](https://warframe.market). Another source is fine when these lack
   something: check its license, and credit it in the README and in Settings. No Digital Extremes logo, no Lotus symbol, no game UI
   copied, and nothing copied from another companion app's look. Reliquary's mark and palette are its
   own (`design/DESIGN.md`, section 2).
5. **No secret leaves its place.** The updater's signing key lives outside the repository
   ([docs/desktop.md](docs/desktop.md#the-signing-key)); `.env.local` is never committed;
   `.env.example` holds names only. Never print a secret, commit one, or paste one into a message.
6. **Tests never touch the network.** Not WFCD, not Digital Extremes, not warframe.market. They use
   fixtures and the mock backend.
7. **English in the code, two languages in the app.** Code, comments, commit messages and docs are in
   English. Every line the player reads exists in English (`en`) and Brazilian Portuguese (`pt-BR`),
   in `src/lib/i18n.ts`, with the same keys in both dictionaries.
8. **No screen is done before it is reviewed.** Look at every state of a changed screen at 1280×800,
   1600×900 and 1920×1080, in both languages ([how](#checking-a-change)), and fix what you find
   first. Feedback sits on the thing it is about (a card, a part, a row), never in a separate panel
   or activity log.
9. **Releases are made one way.** `pnpm release`, from a clean `main` that is what GitHub has, for a
   version not released before ([docs/desktop.md](docs/desktop.md#making-a-release)). Never publish a
   release by hand, and never replace one that installed apps may have downloaded.

## Commands

| Command | Does |
| --- | --- |
| `pnpm install` | Dependencies. Node 22+, pnpm 10 |
| `pnpm dev` | The UI in a browser at http://localhost:1430, on the mock backend (`src/lib/mock.ts`). Run `pnpm mock:catalog` once first |
| `pnpm mock:catalog` | Downloads the WFCD dataset into `.cache/wfcd` (once) and writes `mock/catalog.json` for the browser preview |
| `pnpm app:dev` | The desktop app with hot reload. Needs Rust (stable, MSVC) and Visual Studio's C++ build tools |
| `pnpm app:build` | A local installer, unsigned for updates: `release/Reliquary_<version>_x64-setup.exe` |
| `pnpm release` | Builds, signs and publishes the version in `src-tauri/tauri.conf.json` as a GitHub release, which every installed app picks up |
| `pnpm typecheck` | TypeScript |
| `pnpm test` | Front-end unit tests (Vitest) |
| `pnpm test:rust` | Rust unit tests: catalog transform, profile parsing and ID checks, update steps, the installer's arguments and paths |
| `pnpm check` | Everything CI checks: types, both test suites, clippy |
| `node scripts/review-shots.mjs [out] [filter]` | Screenshots of every screen state at the three sizes in both languages, for the UI review. Needs `pnpm dev` running |

**Windows path length.** The repository may sit in a deep folder, and MSVC fails on long paths. If a
Rust build fails with a path error, point Cargo at a short folder before building:
`$env:CARGO_TARGET_DIR = "C:\rq-target"` (PowerShell). Every script here honors `CARGO_TARGET_DIR`.

## Where things are

| Path | What |
| --- | --- |
| `src-tauri/src/catalog.rs` | Downloads the WFCD dataset and the recipes of parts (with ETags) and turns them into the app's catalog: items, parts, relics, resources, recipes |
| `src-tauri/src/profile.rs` | The public profile: ID validation, the request, parsing, the cooldown guard, the `EE.log` hint |
| `src-tauri/src/inventory.rs` | The inventory, read from the running game, read-only (rule 1), and the copy saved in the app's data folder. `examples/inventory_probe.rs` runs one reading outside the app and prints counts |
| `src-tauri/src/gamelog.rs` | The game's log, live, through Windows' debug output: the lines that say the inventory arrived |
| `src-tauri/src/watcher.rs` | Reads the inventory when it arrives, while the player has it on, and tells the UI (the `inventory` event) |
| `src-tauri/src/market.rs` | warframe.market: the item index and lowest sell prices, cached |
| `src-tauri/src/images.rs` | The `wfimg://` protocol: item art from WFCD, cached on disk |
| `src-tauri/src/lib.rs` | Commands the UI calls, app state, plugins, the splash and the main window |
| `src-tauri/src/updates.rs` | Updates: installed at a start from the splash, or downloaded while the app runs and offered in the title bar |
| `installer/` | The installer, Reliquary's own (Rust + WebView2, not NSIS): it carries the app, and its page is `installer/ui/index.html` ([docs/desktop.md](docs/desktop.md#the-installer)) |
| `src/lib/` | Logic without UI: mastery math, what can be built (`craft.ts`), Foundry filters, the helper's strategies, i18n, stores, the backend bridge (`backend.ts`) and its browser mock (`mock.ts`) |
| `src/components/`, `src/views/` | The UI: title bar, cards, drawer, settings; Foundry, Mastery, Onboarding |
| `src/styles/` | `tokens.css` (design tokens), `app.css` (components), `extra.css` (additions). Tailwind 4 is loaded too |
| `design/` | The design spec, tokens, motion presets, copy, and the HTML prototype the UI was built from |
| `mock/` | `profile.json`, a sample profile with a made-up name. `catalog.json` is generated, not committed |
| `splash.html`, `src/splash/` | The splash every start opens with; the installer's update window is its double ([docs/desktop.md](docs/desktop.md#starting)) |
| `scripts/` | The review screenshots (`review-shots.mjs`), the installer build (`build-installer.mjs`) and the release (`release.mjs`) |

## How it works

- **Tauri 2** with a Rust backend and a React 19 + TypeScript + Vite front end in WebView2. The window
  has no Windows title bar: the app draws its own (`TitleBar.tsx`), with drag regions and the window
  buttons.
- **Data:** the catalog is built from WFCD's JSON files (refreshed when their ETags change) and kept
  in the app's data folder (`%APPDATA%\io.github.ldallacqua.reliquary`). The profile gives XP per
  item; mastery comes from it with the rules in `src/lib/mastery.ts`. Part marks are the player's,
  stored locally (`userdata_load` / `userdata_save`). With the inventory on, its amounts replace the
  marks on every screen; the marks are kept, and come back when it is turned off.
- **State:** TanStack Query for everything the backend returns, zustand for the player's own data
  (`store.ts`) and the UI (`ui.ts`).
- **Motion:** `motion` (Framer Motion), with presets in `src/lib/motion.ts`. Every animation honors
  the motion setting (system, reduced, full).
- **Browser preview:** outside Tauri, `backend.ts` uses `mock.ts`. URL parameters pick a state:
  `?scenario=` (`synced`, `midgame`, `fresh`, `skipped`, `sync-error`, `catalog-error`, `loading`,
  `all-mastered`, `empty-log`), `?view=`, `?strategy=`, `?open=<item name>`, `?search=`,
  `?filter=buildable,almost`, `?inventory=` (`on`, `new`, `reading`, `closed`, `denied`, `missing`,
  `ask`), `?settings=1`, `?lang=en|pt-BR`, `?update=<version>` (an update waiting).

## Checking a change

1. `pnpm check`: types, front-end and Rust tests, clippy. CI runs the same on every push.
2. **A UI change:** start `pnpm dev`, then `node scripts/review-shots.mjs review/shots <screen>` and
   look at every picture it writes (`review/` is not committed). Any agent can do this; one with a
   browser tool can also open http://localhost:1430 with the parameters above and look directly.
3. **A change to the window, the installer or updates:** build with `pnpm app:build`, run the result,
   and follow [docs/desktop.md](docs/desktop.md#checking-the-desktop-app).
4. Never call the real profile service to test. The mock backend and `profile_import` (a pasted
   profile JSON) cover every profile state.

## Things that bite

- **Tailwind 4 utilities share names with component classes.** The mastery ring is `.mring` because
  Tailwind's `ring` utility broke `.ring`. Before naming a class, check it is not a Tailwind utility.
- **Release builds tighten the content security policy.** Tauri adds nonces to the policy in a
  release build, which switches off `'unsafe-inline'`. `style-src` is kept as written
  (`dangerousDisableAssetCspModification`) because motion's page transitions inject a `<style>`.
  Check a release build's console after touching the policy.
- **The installer carries the app, built first.** `cargo build` in `installer/` without
  `RELIQUARY_APP_EXE` makes an installer with no app in it, which is fine for tests and clippy only.
  Make real ones with `pnpm app:build`. Its page copies the design tokens and the splash's layout:
  a change to `src/styles/tokens.css` or to the splash is made there too.
- **Prices are fetched one at a time**, through a queue (`usePriceQueue.ts`), to stay well inside
  warframe.market's limits. Don't parallelize them.

## Git

- `main` is the branch releases are made from. Work on a branch and open a pull request, or commit to
  `main` directly for small changes; never force-push `main`.
- Commit messages: a short imperative summary in English, then why, if it isn't obvious.
- Never commit `review/`, `release/`, `.env.local`, `mock/catalog.json` or anything under `.cache/`.

## Where each tool finds these rules

Every file below only points here. Most tools (Codex, ChatGPT, Copilot's coding agent, Cursor, Zed,
Amp, opencode, Windsurf, Jules) read `AGENTS.md` directly.

| Tool | Its file |
| --- | --- |
| Claude Code | `CLAUDE.md` (imports this file) |
| Gemini CLI | `GEMINI.md` (imports this file) |
| GitHub Copilot | `.github/copilot-instructions.md` |
| Cursor | `.cursor/rules/agents.mdc` |
| Windsurf | `.windsurf/rules/agents.md` |
| Cline | `.clinerules/agents.md` |
| Aider | `.aider.conf.yml` (loads this file) |
| JetBrains Junie | `.junie/guidelines.md` |
