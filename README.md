# Reliquary

A personal Warframe companion for Windows: a **Foundry** that tracks the parts you own, and a **Mastery Helper** that tells you what to build next. No ads, no account, no overlay.

- **Mastery** comes from your public Warframe profile (the same data the in-game profile screen shows).
- **Parts** are marked by you. Warframe doesn't share your inventory, and Reliquary never reads game memory or network traffic. Your marks stay on this PC.
- **Item data** comes from the community [WFCD warframe-items](https://github.com/WFCD/warframe-items) dataset; **prices** from [warframe.market](https://warframe.market).

Reliquary isn't affiliated with Digital Extremes.

## Run it

Needs Node 22+, pnpm 10, Rust (stable) and the Visual Studio C++ build tools.

```powershell
pnpm install
pnpm app:dev        # desktop app with hot reload
pnpm app:build      # installer in src-tauri/target/release/bundle/nsis
```

If the build fails with path-length errors, point Cargo at a short folder:

```powershell
$env:CARGO_TARGET_DIR = "C:\rq-target"
```

## First run

1. Sign in at warframe.com, then open `https://www.warframe.com/api/user-data` in the same browser and copy your 24-character account ID.
2. Paste it in Reliquary and pick your platform. The profile loads in a second or two.
3. Mark parts as you get them: click a part on a card to cycle it (0 → owned), or open the item for bulk actions.

Profile refreshes are rate-limited on purpose (2 min after a success, 15 min after a failure), because Warframe's profile service throttles by IP.

## Develop

| Command | What it does |
|---|---|
| `pnpm dev` | Frontend only, in a browser, on a mock backend (`src/lib/mock.ts`) |
| `pnpm test` / `pnpm test:rust` | Unit tests (mastery math / catalog + profile parsing) |
| `pnpm typecheck` | TypeScript |
| `pnpm mock:catalog` | Rebuild `mock/catalog.json` from the cached WFCD files |
| `node scripts/review-shots.mjs` | Screenshot every state at 1280/1600/1920 in en and pt-BR (needs `pnpm dev` running) |

The browser preview takes `?scenario=` (`synced`, `midgame`, `fresh`, `skipped`, `sync-error`, `catalog-error`, `loading`, `all-mastered`, `empty-log`) plus `?view=`, `?strategy=`, `?open=<item name>`, `?search=`, `?settings=1` and `?lang=`.

Layout: `src-tauri/` (Rust: catalog builder, profile client with cooldown guard, market client, image cache), `src/lib/` (pure logic + data hooks), `src/components/` and `src/views/` (UI), `design/` (the design spec, tokens, motion presets and the reference prototype).
