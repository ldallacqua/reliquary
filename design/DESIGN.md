# Reliquary — Design System & Screen Spec (Phase 1)

> A free, ad-free Warframe companion for Windows. Phase 1 covers the **Foundry** and the **Mastery Helper**.
> Stack: Tauri 2 (WebView2) · React 19 · TypeScript · Vite · Tailwind CSS v4 · `motion` · lucide-react.

Files in this folder:

| File | What it is |
|---|---|
| `DESIGN.md` | This spec: direction, tokens, components, motion, screens, implementation notes |
| `tokens.css` | Tailwind v4 `@theme static` block, semantic roles, `:root` layout vars, keyframes, utilities, reduced-motion rules |
| `motion.ts` | Typed `motion/react` presets (springs, easings, variants, entrance math, reduced-motion helpers). No dependency except `motion` |
| `prototype.html` | A single-file working prototype with real items and real motion. Serve it over http (see §13) |
| `strings.md` | All UI copy in en-US and pt-BR, plus voice, length budget and terms to confirm |

---

## 1. Direction

**The mood: an Orokin reliquary in the Void.** Picture a lacquered black case, porcelain labels, thin brass hairlines and a cold cyan light inside. It's quiet and precious, and it is precise like an instrument. The Warframe game UI is loud and busy. Reliquary is the calm drawer where you keep track of it all.

- **Void-black lacquer** is the base: blue-black surfaces (`void-*`), never neutral grey.
- **Porcelain** is the text and the primary action: warm off-white (`porcelain-*` / `ink-50`). Primary buttons are porcelain with dark text. Sovngarde uses gold for this; we deliberately don't.
- **Lumen cyan** is the inner light: focus, selection, the active state and "leveling".
- **Brass/gold** is earned: it means mastered, and it marks rare relic drops. Gold is never decoration on a control. When something is gold, the player achieved it.
- **Geometry:** bevelled corners (one chamfered corner per card), octagonal seals and diamond markers. They echo relic and Orokin shapes without copying any game asset.

**What we do *not* do:** no Digital Extremes logo or Warframe wordmark, no Lotus symbol, no in-game screenshots as backgrounds, and nothing lifted from AlecaFrame (its card layout, its colors or its ad column). Item and part images come from the community CDN (`cdn.warframestat.us`) and appear only as item thumbnails.

**Principles**

1. **Feedback lives on the thing.** Marking a part animates that chip and its card. A sync result pulses the card whose rank changed. A price that is loading shimmers where the price will appear. There is no activity side panel and no toast stack.
2. **Honest about automation.** Mastery state is *synced* from the public profile, and the app shows "Synced 2 min ago" plus a refresh button. Owned parts are *manual*, and the UI says so ("Parts: marked by you") right where you mark them.
3. **Fast to toggle, satisfying to finish.** One click marks a part, with no confirmation and no modal. Completing a set earns a visible moment (the forge sweep, then "Ready to build").
4. **Less clutter than the incumbent.** There's no ad rail. Card chrome is minimal: name, meta, parts, state and the MP gain. Everything else lives in the drawer.
5. **Bilingual by construction.** Every layout was checked in pt-BR (~30% longer) at 1280×800.

---

## 2. Brand

### Name

**Reliquary** is the working name and is used in every file. A reliquary is the case that holds relics, which is exactly what the app is: the place you keep track of relics, parts and what you've mastered. It's one word, easy to say in English and Portuguese (in pt-BR it reads like "Relicário"), and it isn't a game trademark.

Alternatives for the owner:

| Name | Why | Risk |
|---|---|---|
| **Orrery** | A mechanical model of the heavens; it hints at the Star Chart and at precision. | Less obvious what it does |
| **Lattice** | The Orokin lattice and the grid of items; it's modern and short. | Generic, hard to search for |
| **Vessel** | Something that holds; it also ties into Warframe lore. | "Vessel" carries lore weight that some players read darkly |

### Mark

An octagonal brass frame (the reliquary) holds a lacquer-black inner case with a cyan "lumen" core and a porcelain shard. The two side bars are the case hinges. It works from 16 px (favicon and taskbar) up to 128 px.

```svg
<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="rq-brass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F4DFA6"/><stop offset="1" stop-color="#BF923A"/>
    </linearGradient>
    <radialGradient id="rq-core" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#DDFAFF"/>
      <stop offset=".45" stop-color="#36D1EE" stop-opacity=".9"/>
      <stop offset="1" stop-color="#36D1EE" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <path d="M12 2h8l6 6v16l-6 6h-8l-6-6V8z" stroke="url(#rq-brass)" stroke-width="1.5"/>
  <path d="M16 6.2l5.6 4.6v10.4L16 25.8l-5.6-4.6V10.8z" fill="#0F121C" stroke="url(#rq-brass)" stroke-opacity=".5"/>
  <ellipse cx="16" cy="16" rx="5.4" ry="7.4" fill="url(#rq-core)"/>
  <path d="M16 10.4l2.1 5.6-2.1 5.6-2.1-5.6z" fill="#F4FDFF"/>
  <path d="M3 12.5v7M29 12.5v7" stroke="url(#rq-brass)" stroke-width="1.5" stroke-linecap="round"/>
</svg>
```

- In the title bar it's 28 px with `drop-shadow(0 0 10px rgb(54 209 238 / .35))`.
- **Gradient IDs must be unique per instance** in React: use `useId()`. Duplicate IDs inside one document break the gradients after the first mark.
- Monochrome version for a 16 px favicon or tray icon: drop the gradients and use `#DDB259` strokes with a `#36D1EE` core.

### Wordmark

`RELIQUARY` is set in **Oxanium 600, 14 px, tracking 0.3em, uppercase**, filled with the porcelain gradient (`.text-porcelain`: `#fff → porcelain-100 → porcelain-300`, top to bottom). The tagline below it is Inter 10.5 px in `fg-3`, shown only at ≥1800 px wide ("Foundry & mastery companion" / "Seu companheiro de fundição e maestria").

---

## 3. Color

All values live in `tokens.css`. The `@theme static` block emits every variable, so they're available to plain CSS too.

### Raw palette

| Family | Steps (hex) | Use |
|---|---|---|
| `void` | 950 `#06070c` · 900 `#0a0c14` · 850 `#0f121c` · 800 `#141824` · 750 `#1a1f2e` · 700 `#222839` · 600 `#2d3449` · 500 `#3e4762` · 400 `#566082` | Surfaces and lines |
| `ink` | 50 `#eef0f6` · 200 `#b3bacb` · 400 `#8a93a9` · 600 `#5d6579` | Text |
| `porcelain` | 50 `#fbf8f1` · 100 `#f1ecdf` · 200 `#e2dac6` · 300 `#c9bea3` | Primary button, display text gradient, Prime tag |
| `lumen` | 100 `#ddfaff` · 200 `#a9f0fc` · 300 `#6fe3f6` · **400 `#36d1ee`** · 500 `#14afd0` · 600 `#0b84a0` · 700 `#0b4a5b` · 900 `#06242d` | Accent, focus, leveling |
| `gold` | 100 `#fbf0d2` · 200 `#f4dfa6` · 300 `#ebcb7c` · **400 `#ddb259`** · 500 `#bf923a` · 600 `#8c6827` · 700 `#54401a` | Mastered, rare, MR |
| `verdant` | 200 `#b5f5d0` · 300 `#7eeab0` · **400 `#46d990`** · 500 `#22b573` · 600 `#17845a` | Owned, ready to build, success |
| `vault` | 200 `#dad2ff` · 300 `#bdb0fa` · **400 `#9c8cf0`** · 500 `#7b69d9` | Vaulted |
| `ember` | 200 `#ffc9c2` · 300 `#ff9e92` · **400 `#ff6f61`** · 500 `#e8483b` | Error / danger |
| `amber` | 300 `#ffc97a` · **400 `#f7a944`** · 500 `#d9862a` | Warning, stale data |
| `bronze` / `silver` | bronze 200 `#f0c4a0` · 300 `#dda073` · 400 `#c27d4c` · 600 `#7a4a2a`; silver 200 `#e6ebf2` · 300 `#c3ccd9` · 400 `#9aa5b7` · 600 `#5d6676` | Relic rarity common / uncommon; platinum figures |

### Roles (use these in components, not raw steps)

| Role token | Maps to | Meaning |
|---|---|---|
| `surface-0` | void-950 | Window, title bar (at 72% alpha with blur) |
| `surface-1` | void-900 | Page canvas |
| `surface-2` | void-850 | Wells, inputs, drawer body, modal |
| `surface-3` | void-800 | Cards, panels, rows |
| `surface-4` | void-750 | Hovered card or row, popover, tooltip |
| `surface-5` | void-700 | Controls that sit on a card (part chips) |
| `fg-1` / `fg-2` / `fg-3` / `fg-4` | ink 50 / 200 / 400 / 600 | Primary / secondary / meta / disabled text |
| `line-1` / `line-2` / `line-3` | white at 6 / 10 / 16% | Card border / control border / hover border |
| `line-brass` | gold-400 at 32% | Ornamental dividers, the MR seal ring |
| `accent`, `accent-fg`, `focus` | lumen 400 / 300 / 400 | Selection, active tab ink, focus ring |
| `mastered`, `mastered-fg` | gold 400 / 300 | Ring, state label, seal |
| `leveling`, `leveling-fg` | lumen 400 / 300 | Ring, mini bar, state label |
| `unmastered` | `#6b7389` | Dashed ring track, dot |
| `owned`, `ready` | verdant 400 (fg 300) | Part chip owned, ready-to-build border and label |
| `vaulted` | vault 400 (fg 300) | Vaulted tag, vaulted relic lock |
| `prime` | porcelain-100 | Prime tag (outline) |
| `rarity-common` / `-uncommon` / `-rare` | bronze 400 / silver 400 / gold 400 (fg = the 300 step) | Relic diamonds and labels |
| `success` / `warning` / `danger` / `info` | verdant / amber / ember / lumen | Status |
| `platinum` | silver-200 | Price figures |
| `credits` | ink-200 | Credit figures |

**Color is never the only signal.** Mastery state shows as a ring *and* a word ("Mastered", "Rank 17/30", "Not mastered"). Rarity is a colored diamond *and* a word ("Rare"), or a tooltip in the compact pill. Owned shows as a check badge and a full-color image, not only the green border.

### Contrast (measured, WCAG 2.1)

Text pairs (AA requires 4.5:1 for body text and 3:1 for large text and UI):

| Foreground | On | Ratio | Passes |
|---|---|---|---|
| fg-1 `#eef0f6` | surface-1 … surface-5 | 12.88 – 17.66 | AAA |
| fg-2 `#b3bacb` | surface-1 … surface-5 | 7.55 – 10.35 | AAA |
| fg-3 `#8a93a9` | surface-5 (worst) / surface-3 / surface-1 | 4.77 / 5.76 / 6.54 | AA |
| fg-4 `#5d6579` | surface-3 | ≈3.0 | disabled text only (exempt) |
| lumen-400 | surface-3 | 9.71 | AAA |
| gold-400 | surface-3 | 8.93 | AAA |
| verdant-400 | surface-3 | 9.77 | AAA |
| vault-400 | surface-3 | 6.26 | AA |
| ember-400 | surface-3 | 6.49 | AA |
| bronze-300 / silver-300 | surface-3 | 7.88 / 10.93 | AAA |
| void-950 on porcelain-100 (primary button) | — | 17.06 | AAA |
| void-950 on lumen-400 / gold-400 / verdant-400 fills | — | 11.03 / 10.15 / 11.11 | AAA |
| Badge text (300 step) on a 14% tint over surface-3 | — | 6.60 – 9.11 | AA+ |
| Focus ring lumen-400 vs surface-3 | — | 9.71 | ≥3:1 non-text |

The unmastered ring track (`#6b7389`, ≈3.4:1) is a non-text graphic and passes 3:1.

---

## 4. Typography

| Role | Family | npm package | Notes |
|---|---|---|---|
| UI / body | **Inter Variable** | `@fontsource-variable/inter` (5.3.x) | Enable `cv11`, `ss01`, `ss03` (single-storey a, open digits). Use **`tnum`** for every number (`.nums`) |
| Display (titles, names in the drawer, big numbers, MR seal, wordmark) | **Oxanium Variable** | `@fontsource-variable/oxanium` (5.3.x) | Squared, technical, not Warframe's own font. **Its default digits are already tabular** (the font has `pnum` but no `tnum`), so count-ups don't jitter |
| Paths, IDs, technical details | **JetBrains Mono Variable** | `@fontsource-variable/jetbrains-mono` (5.3.x) | Paths in onboarding and settings, error details |

```ts
// main.tsx
import "@fontsource-variable/inter";
import "@fontsource-variable/oxanium";
import "@fontsource-variable/jetbrains-mono";
```

Scale (`--text-*`, replacing Tailwind's defaults; the app's base is 13.5 px, a desktop-dense size):

| Token | Size / line | Used for |
|---|---|---|
| `2xs` | 10.5 / 14, 600, +0.14em, uppercase | Overlines, section headers, "SOON" |
| `xs` | 11.5 / 16 | Meta, captions, tooltip small text |
| `sm` | 12.5 / 18 | Secondary UI, chips, nav |
| `base` | 13.5 / 20 | Body, buttons (13 / 600) |
| `md` | 15 / 20 | Card name (600), helper MP value (Oxanium) |
| `lg` | 18 / 24 | Panel titles |
| `xl` | 22 / 28 | Page titles (Oxanium 600, +0.04em) |
| `2xl` | 28 / 32 | Drawer item name at ≥1600 (26 at 1280), celebration |
| `3xl` | 40 / 44 | Seal numerals (md seal is 34) |
| `4xl` | 56 / 56 | Reserved (big celebration numbers) |

Rules:

- Oxanium is only for display: titles, item names in the drawer, MP and platinum figures, the seal and the wordmark. Never use it for body text or buttons.
- Card names stay in Inter 15/600. With about 1,000 items they scan faster in a humanist face.
- Page titles and the drawer item name use the porcelain gradient (`.text-porcelain`). The celebration title uses the gold gradient (`.text-gilded`).
- Never fake small caps. Overlines are real uppercase at 10.5 px with tracking.

---

## 5. Space, shape, depth

**Spacing** uses a 4 px base. The common steps are 4, 6, 8, 10, 12, 14, 16, 20, 24, 32 and 40.

| Thing | Value |
|---|---|
| Page padding X | 24 / 32 / 40 px at 1280 / 1600 / 1920 (`--page-pad-x`) |
| Grid gap | 16 px gallery, 8×12 px compact |
| Card padding | 10 px top, 12 px sides |
| Drawer section padding | 16 px top, 20 px sides |
| Title bar height | 52 px |

**Radii:** `xs 3` · `sm 5` · `md 7` · `lg 10` · `xl 14` · `2xl 18`. Pills (filter chips, the relic `af` chips) use full rounding only for removable tokens.

**Chamfer (the signature corner).** Cards, part chips, filter chips, helper rows, panels and modals have **one bevelled corner (top-right)**. It's done with native CSS:

```css
border-radius: 7px 16px 7px 7px;
corner-shape: round bevel round round;   /* utility: chamfer-md */
```

Borders, backgrounds and box-shadows all follow the bevel. Where `corner-shape` isn't supported, the corner falls back to a 16 px round, which still looks intentional. It's verified in current Chromium (the WebView2 engine is evergreen). Seals and state icons use `border-radius: 30%; corner-shape: bevel` to get an octagon. **Don't** use `clip-path` for this: it clips focus rings and shadows.

Bevel sizes (`--chamfer-*`): `chamfer-sm` 9 px (chips), `chamfer-md` 16 px (cards, rows), `chamfer-lg` 22 px on two opposite corners (summary band, onboarding card, modal).

**Borders:** a 1 px white-alpha hairline (`line-1` at rest, `line-2` on hover, `line-3` on control hover). The only colored borders are state (lumen when selected, verdant when ready to build, gold on mastered panels) and the brass hairline under the title bar.

**Elevation and glows**

| Token | Use |
|---|---|
| `shadow-card` | inset top highlight + 10/28 soft drop: resting card |
| `shadow-raised` | hovered or selected card, onboarding card |
| `shadow-popover` | menus, tooltip, modal |
| `shadow-sheet` | drawer (`-40px 0 80px -30px`) |
| `shadow-glow-accent` | lumen ring + glow: tab ink, focus emphasis |
| `shadow-glow-mastered` | gold glow on the seal and mastered ring |
| `shadow-glow-owned` | the verdant halo on a ready card and the chip badge |
| `shadow-glow-danger` | error icon tile |

The page background is a **void canvas** with three very slow drifting blooms (cyan top-left, violet top-right, faint brass bottom; 40–60 s, `drift`), a 28 px lattice grid that fades out from the top, and 3.5% grain. All of it is `pointer-events:none` on one fixed layer behind the app. Reduced motion freezes the drift.

---

## 6. Iconography

- **lucide-react** at 16 px (`.i`), 14 px (`i-sm`) and 12 px (`i-xs`), stroke 2, `currentColor`. Icons sit next to labels and never replace them, except in the density toggle and the icon-only helper actions below 1600 (those get `aria-label` + tooltip).
- Icon map:

| Concept | Icon |
|---|---|
| Foundry | `Anvil` |
| Mastery | `Award` |
| Relics (soon) | `Gem` |
| World timers (soon) | `Orbit` |
| Market (soon) | `Store` |
| Settings | `Settings` |
| Sync | `RefreshCw` |
| Search | `Search` |
| Favorite | `Star` (filled with gold-400 when on) |
| Gallery / compact | `LayoutGrid` / `Rows3` |
| Vaulted | `Vault` |
| Ready to build | `Hammer` |
| Owned / marked by you | `CircleCheck` |
| Sort | `ArrowDownWideNarrow` |
| Easy / relics / platinum | `Sparkles` / `Gem` / `Coins` |
| Open in Foundry | `ArrowUpRight` |
| Parts | `Layers` |
| Error | `CloudOff` |
| Empty search | `FileSearch` |
| Onboarding steps | `FolderSearch`, `UserRoundSearch`, `ScanLine` |
| Retry | `RotateCcw` |
| Warning | `TriangleAlert` |
| Info | `Info` |
| External | `ExternalLink` |

- **Custom ornaments** (inline SVG or CSS, not lucide):
  - The brand mark.
  - The **MR seal** (bevelled octagon, brass ring, Oxanium numerals with the gold gradient).
  - **Lock-on brackets** (four 11 px L-shaped corners).
  - **Rarity diamonds** (a 7 px square rotated 45°, with a glow in the rarity color).
  - The **tab ink diamond** (a 6 px diamond on the ink line).
  - The **`rule-ornate`** divider (a brass hairline with a centre lozenge, in `tokens.css`).
- **Item and part art:** `https://cdn.warframestat.us/img/<imageName>`, where `imageName` comes from the item data (see the gotchas in §12). Item art is always `object-fit: contain` inside a fixed box, with `drop-shadow(0 10px 14px rgb(0 0 0/.55))` and a radial glow behind it tinted by mastery state. If an image fails, show a dashed octagon tile with `PackageOpen` in `fg-4`.

---

## 7. Layout

### Breakpoints

The app targets three window sizes. Everything is fluid between them, and the media queries change density.

| Width | Name | Page pad | Grid columns (min 272) | Card h | Art h | Drawer w | Search w |
|---|---|---|---|---|---|---|---|
| 1280 (≥1280) | **S** | 24 | **4** | 244 | 96 | 440 | 240 |
| 1600 (≥1600) | **M** | 32 | **5** | 244 | 96 | 480 | 300 |
| 1920 (≥1920) | **L** | 40 | **6** | 264 | 116 | 520 | 340 |

Minimum window size: **1100×700** (set in `tauri.conf.json`). That gives 3 columns, and everything else holds.

Grid: `grid-template-columns: repeat(auto-fill, minmax(272px, 1fr))`, gap 16, rows fixed at `--card-h`. Compact density uses `minmax(380px,1fr)` (3 / 4 / 4–5 columns) with 76 px rows and an 8×12 gap.

### What changes per size

| Element | S 1280 | M 1600 | L 1920 |
|---|---|---|---|
| Title bar "soon" nav items | icon-only, dim, tooltip "Relics · Coming in a later update" | icon + label + `SOON` badge | same |
| Brand tagline | hidden | hidden | shown (≥1800) |
| Foundry tabs | All · Warframes · Primary · Secondary · Melee · Modular · More▾ (all fit, pt-BR too) | same | same |
| "Parts: marked by you" hint | icon only + tooltip | icon + text | icon + text |
| Grid | 4 cols | 5 cols | 6 cols, taller cards (116 px art) |
| Drawer | 440 overlay with scrim | 480 | 520 |
| Mastery Helper content | full width | full width | capped at 1520 + padding, centred |
| Helper row actions | icon-only "Parts" + "Open" (84 px column) | labelled (252 px column) | labelled |
| "Relics worth opening" | horizontal strip above the list | right column (320 px, sticky) | right column |
| Category breakdown | 8 columns (labels ellipsize) | 8 columns | 8 columns |

---

## 8. Components

States are listed for every component. **Focus** is always a 2 px `lumen-400` outline with a 2 px offset (`:focus-visible` only).

### 8.1 Title bar (`<TitleBar>`)

- 52 px, `surface-0` at 72% with `backdrop-filter: blur(18px) saturate(140%)`. The bottom 1 px hairline is a gradient: transparent → brass 28% → lumen 22% → brass 18% → transparent.
- Left to right:
  - The brand (mark + wordmark [+ tagline]).
  - The nav group (a 36 px pill well, `rgb(0 0 0/.25)` with a `line-1` border): Foundry, Mastery | divider | Relics, World timers, Market (soon).
  - A drag spacer (`data-tauri-drag-region`).
  - The profile chip, the settings icon button and the window controls (46 px wide each; close hover `#e81123`).
- **Nav item:**

  | State | Look |
  |---|---|
  | Rest | `fg-3` |
  | Hover | `fg-1` |
  | Active | `fg-1`, icon `lumen-300`, plus the sliding **ink pill** behind it (a white 11%→3.5% gradient, `line-2` border, a lumen underline glow 5 px below). The pill moves with `layoutId="nav-ink"` and `spring.snap` |
  | Soon | `aria-disabled="true"` (not `disabled`, so the tooltip still works), `fg-4`, no hover, tooltip |
  | Focus | ring |

- **Profile chip:** a 38 px chip with the MR seal (26 px), the name (12.5/600), the sync line (11 px `fg-3`) and a 28 px refresh button.

  | State | Look |
  |---|---|
  | Synced | "Synced 2 min ago" |
  | Syncing | The label swaps with a vertical slide ("Syncing profile…") and the icon spins (0.9 s linear) |
  | Failed | The chip turns amber (border amber 35%, bg amber 6%), label "Sync failed · retry", and clicking anywhere on the chip retries |
  | No profile | The chip is hidden; the Foundry shows the connect banner instead |
  | Just synced | The seal emits one gold ring pulse (700 ms) |

### 8.2 Buttons

| Variant | Rest | Hover | Active | Disabled | Loading |
|---|---|---|---|---|---|
| **Primary** | porcelain gradient fill, `void-950` text, brass 35% ring, soft porcelain glow | y −1, a sheen sweeps once (1.1 s) | scale .96 | 45% opacity | Spinner replaces the icon, label stays, `disabled` |
| **Secondary** | white 5% fill, `line-2` border | white 9%, `line-3` | scale .96 | 45% | same |
| **Ghost** | text `fg-2` | white 6% bg, `fg-1` | scale .96 | 45% | same |
| **Danger** | ember-300 text, ember 8% bg, ember 25% border | — | — | — | Two-step confirm: the label changes to "Click again to clear" for 3 s |

Heights: 34 px (default) and 28 px (`sm`); radius 7. Transitions use the `spring.ui` curve (CSS `linear()`).

### 8.3 Foundry header

- **Tabs:** 38 px tall, text 13/500, `fg-3` → `fg-1` on hover. The selected tab's **ink** is a 2 px lumen line with a 6 px lumen diamond on top and a 10 px glow. It slides between tabs with `spring.snap`. "More ▾" opens a menu (Companions, Archwing, Arch-guns, Arch-melee, Robotic weapons, Amps, K-Drives, Necramechs, each with a count). Picking one renames the tab to that category and moves the ink onto it.
- **Search:** 34 px, `surface-2`, a 14 px search icon on the left, and a `/` keycap hint on the right that becomes a clear (×) button once there's text.

  | State | Look |
  |---|---|
  | Focus | lumen border 55% + 3 px lumen 14% halo, background becomes `void-900` |
  | Escape (with text) | clears the text |
  | Escape (empty) | blurs the field |

  Search is diacritics-insensitive (NFD and strip marks) and case-insensitive, and matches anywhere in the name.
- **Filter chips** (toggle buttons, `aria-pressed`): 28 px, `chamfer-sm`, `line-2` border, 12/500.
  - The state filters have a colored dot (gold, lumen, grey). The others have an icon (Vault, Star) or nothing.
  - **On:** a tint and border in the filter's own tone (lumen / gold / verdant / vault / neutral), and a 12 px check slides in from 0 width (`spring.snap`).
  - **Press:** scale .95.
  - Logic: state chips are OR'd among themselves, everything else is AND.
- **Inventory button** (`<InventoryButton>`, 34 px, between the tabs and the search):

  | State | Look |
  |---|---|
  | Off | neutral, `PackageSearch` + "Read my inventory". Opens the warning (§8.14). The tooltip explains marking by hand |
  | Waiting | neutral, `Hourglass` + "Waiting for the game": on, and nothing read yet |
  | Read | verdant border, `PackageOpen` + "Inventory · 6 min ago" |
  | Reading | verdant border, a spinner + "Reading…" |
  | Not read | amber, `TriangleAlert` + "Inventory not read" |
  | Log taken | amber, `TriangleAlert` + "Can't follow the game": another program (Overwolf) holds the game's log |

  Once on, a click never reads: the app reads by itself when the inventory arrives in the game. The click opens a popover anchored to the button that says what is going on and what to do. It never opens by itself, because the player is in the game then.
- **Filters with the inventory on:** "Can build now" (verdant) and "One thing short" (gold) take the place of "Has owned parts". Those two are OR'd.
- **Right cluster:** the result count (`29 items`, tabular), the **Sort** menu (Name, Mastery state, Parts owned, MR requirement) and the **density** segmented control (Gallery ▦ / Compact ☰, with a porcelain thumb that slides).

### 8.4 Item card (`<ItemCard>`): gallery 244 / 264 px, compact 76 px

```
┌──────────────────────────────╲   ← chamfered top-right corner (16 px)
│ ☆  [▣ Vaulted]           (26) │   star · tag · mastery ring (36 px)
│            ░▒▓ART▓▒░          │   art box 96 / 116 px, radial glow in state color
│ Styanax Prime                 │   15/600, ellipsis
│ Warframe · MR 0               │   12 fg-3
│ [bp✓][neu ][cha✓][sys✓]   3/4 │   part chips 34 px + count
│───────────────────────────────│
│ ⚒ Ready to build    +6,000 MP │   state line · MP value
└───────────────────────────────┘
```

- **Structure / a11y:** use the stretched-button pattern. The item name is a `<button>` whose `::after` covers the whole card (it opens the drawer). The star and the part chips are separate buttons stacked above it (`z-index:2`). Use `:has(.c-open:focus-visible)` to put the focus ring on the whole card.
- **Mastery ring** (36 px, stroke 3):

  | State | Look |
  |---|---|
  | Mastered | Full gold ring with a gold glow; center shows the max rank (30/40) |
  | Leveling | Lumen arc, `rank/max` of the circumference; center shows the rank |
  | Not mastered | A dashed `#6b7389` track; center shows "–" |
  | No profile | Empty track; center shows "?" |

- **Footer state line:**

  | State | Left side | Right side |
  |---|---|---|
  | Mastered | `CircleCheck` + "Mastered" in gold-300 | "6,000 MP" in `fg-3`, already counted |
  | Leveling | a 38 px lumen mini bar + "Rank 17/30" in lumen-300 | "2,600 MP left" |
  | Not mastered | "Not mastered" in `fg-3` | "+6,000 MP" in gold-200 Oxanium |
  | Ready to build | `Hammer` + "Ready to build" in verdant-300 600 | (overrides "not mastered") |

  With the inventory on, "not mastered" also gives way to, in this order: "Being built" (`Hourglass`, lumen-300), "In your arsenal", "Missing: Lex 1/2" or "Build first: Neuroptics" when one thing is short (gold-200), and "Missing: Blueprint" (`fg-3`). These show without a profile too.

- **Card states:**

  | State | Look |
  |---|---|
  | Rest | `surface-3`, `line-1`, `shadow-card` |
  | Hover | y −2, `surface-4`, `line-2`, `shadow-raised`, art lifts (y −4, scale 1.04), glow grows, **lock-on brackets** fly in from 6 px outside each corner (`spring.snap`) |
  | Selected (drawer open on it) | hover look + lumen 50% border; brackets stay on |
  | Focus-visible | 2 px lumen outline, offset 3 |
  | Ready to build | verdant 38% border + a verdant halo glow; brackets turn verdant |
  | Mastered | the parts row drops to 55% opacity (restores on hover). Parts can still be marked, they just recede |
  | Loading | skeleton card (§8.12) |
  | Image failed | dashed octagon placeholder |

- **Compact density** (76 px rows):

  ```
  [art 64×58] [Name / meta / chips 28px] [count] [ring 32 + star]
  ```

  The footer is hidden. The MP and state show in the tooltip on the ring.

### 8.5 Part chip (`<PartChip>`): the manual "owned" toggle

- 34 px (card), 44 px (drawer), 28 px (compact). `surface-5` background, `line-2` border, `chamfer-sm`. The part image is 26 px.
- `aria-pressed`, and `aria-label` = "Neuroptics · click to mark owned".

| State | Look |
|---|---|
| Missing | image grayscale(.8), 60% opacity |
| Partial (×2 parts, 1 owned) | image grayscale(.3), 80% opacity; the `×2` badge bottom-right; **pips** (2 px bars at the bottom), one lit verdant |
| Owned | verdant 55% border, verdant gradient fill, image in full color; a 15 px **verdant check badge** top-right (with a 2 px `surface-3` gap ring) |
| Hover | y −1, `line-3` |
| Press | scale .88 (90 ms) |
| Focus | ring |

- **Toggle choreography** (≈450 ms total, nothing blocks input):
  1. Press squash: scale .88 → back with `spring.pop`, about 22% overshoot.
  2. **Ping ring**: a 1.5 px verdant ring expands from scale .85 to 1.75 and fades (520 ms, `ease.emerge`). It plays only when *adding*.
  3. The image goes from desaturated to color (240 ms).
  4. The badge pops from scale 0 to 1 (`spring.pop`), then the check path draws (`pathLength` 0→1, 220 ms, 60 ms delay).
  5. The card's count `3/4` bumps (scale 1.35 → 1, `spring.pop`).
  6. If this completes the set: a **forge sweep** (a conic verdant highlight) runs once around the card border (950 ms), the state line swaps to "⚒ Ready to build" (a slide up with `spring.ui`; the hammer rotates −35° → +12° → 0), and the card gains the ready glow.
- **From the inventory** the chip is not a button: it shows the amount and marks nothing, and a click on a card opens the drawer. A missing part has a dashed border when it can be built now (verdant), is being built (lumen) or only has its blueprint (`line-3`).
- Cycle on click: 0 → 1 → … → n → 0. Unmarking has no ping.
- Persist immediately (optimistic). Debounce the disk write by 300 ms.
- Announce changes in a polite live region ("Neuroptics marked as owned").

### 8.6 Item drawer (`<ItemDrawer>`)

An overlay from the right, below the title bar (`top: 52px`), with a scrim (`void-950` at 55%) over the page. It is **not** a push panel: see §12 for why.

```
┌ ‹ › 26 of 29                    ☆  × ┐  48 px bar
│        ◇ lattice · glow · orbit ◇     │
│              [ HERO ART ]             │  hero 276 px
│            Styanax Prime              │  Oxanium 26, porcelain gradient
│       Warframe · MR 0 [Prime]         │
│ MASTERY ───────────────────────────── │
│ ( – )  Not mastered yet               │
│        Reach rank 30 for +6,000 MP    │
│ COMPONENTS ──────── ✓ Marked by you   │
│ [chip] Blueprint            [✓ Owned] │
│        Drops from                     │
│        ◆Axi A21 Common ◆Neo V13 Common│
│ [chip] Neuroptics        [Mark owned] │
│        ◆Lith S18 Rare                 │
│ Build: 25,000 credits · 5× Orokin Cell│
│ HOW TO GET IT ─────────────────────── │
│ ◇ Parts come from Void relics…        │
│ MARKET PRICES ─────────────────────── │
│ Full set                          78p │
│ Blueprint 6p · Neuroptics 34p · …     │
│ What you still need               34p │
│ ⓘ warframe.market · median of 24 …    │
├───────────────────────────────────────┤
│ [✓ Mark all owned] Clear marks  ↗wfm  │  sticky footer
└───────────────────────────────────────┘
```

- **Keyboard:** Esc closes. ← and → step through the *current filtered, sorted list* and scroll the grid so the selected card stays in view. Focus moves to the close button when the drawer opens and returns to the card's name button when it closes. Trap focus while it's open (`aria-modal`).
- **Mastery box:**

  | State | Content |
  |---|---|
  | Mastered | gold border, "Mastered · 6,000 MP counted toward your rank", full gold bar |
  | Leveling | "Rank 17 of 30 · 3,400 of 6,000 MP earned · 2,600 MP left" + lumen bar |
  | Not mastered | "Not mastered yet · Reach rank 30 for +6,000 MP" |

- **Component row:**
  - A 44 px chip (`grid-row: 1/3`), the name (×n), a "Drops from" caption and an **own toggle** button on the right ("Mark owned" → "✓ Owned" in verdant; for ×2 parts, "1/2 owned").
  - Relic pills sit on the full width below.
  - Up to 6 relic sources are shown; there's a "+n" if more.
  - Non-relic sources show a source pill ("Market blueprint · 30,000 credits", "Dojo · Energy Lab", "Jackal · Venus 38.7%").
- **How to build a part:** a part that is still missing lists its credits, resources and time.
- **With the inventory on:** the section note says "From your inventory · 6 min ago". A line above the rows says what is missing, or that everything is there. Every amount reads have/need, verdant when it is enough and amber when it isn't, and the own toggles and the footer's mark buttons are gone.
- **Relic pill:** 22 px, a diamond in the rarity color, the relic name (11.5/500) and the rarity word (10.5/600 in the rarity-fg color).

  | Variant | Look |
  |---|---|
  | Vaulted relic | 62% opacity + a `Vault` icon in vault-300 |
  | In Helper rows | **compact** pill: the rarity word is hidden and lives in the tooltip |

- **Market section** states:

  | State | Content |
  |---|---|
  | Loading | skeleton bars where the numbers will appear |
  | Loaded | set price + per-part prices + "What you still need" (shown only when some but not all parts are owned) + the source line "warframe.market · median of n sell orders · 4 min ago" |
  | Unavailable | "—" + "No one is selling right now." |
  | Untradable (non-Prime) | lock icon + "This item can't be traded." |
  | Stale (offline) | amber time stamp "Prices from 3 h ago" |

- **Footer:** "Mark all owned" (secondary), "Clear marks" (ghost) and the external "warframe.market ↗" (ghost, Prime items only).

### 8.7 Mastery summary (`<MasterySummary>`)

- A `surface-3` band with bevelled top-right and bottom-left corners (`chamfer-lg`) and a lattice that fades in from the left.
- It's a three-column grid:

  | Column | Content |
  |---|---|
  | **MR seal** (84 px, bevelled octagon, gold numerals) | the current rank |
  | **MR progress** | overline "MASTERY RANK", then "MR 24 → 25" (Oxanium 22) + "58,750 MP to MR 25". An 8 px gold bar with quarter ticks. Below: "1,503,750 / 1,562,500" and "52%" |
  | **Available** | overline "MASTERY STILL AVAILABLE" + **412,800 MP** (Oxanium 30, gold-200) + "across 168 items you haven't mastered" |

- **Category breakdown:** a full-width row of 8 meters (Warframes 54/62 … Modular 29/52). Each is a 4 px stacked bar (gold for mastered + lumen for leveling) with a tooltip "Warframes: 54 mastered · 2 leveling · 62".
- MR thresholds are 2,500 × MR² up to MR 30. Above that come the Legendary ranks (L1…), which use their own table: see §12.

### 8.8 Strategy tabs + helper rows

- **Strategy tabs** are a segmented control with a glass thumb and a lumen underline glow, `spring.snap`. Each tab has an icon, a label and a count pill. A one-line description sits next to it (and ellipsizes).

| Tab | Groups | Sort |
|---|---|---|
| **Easy** | "Finish leveling · you already own these" (leveling items), "Ready in the Foundry" (all parts marked), "Buy and build" (Market credit blueprints and Dojo research) | finish: least MP left first. Buy: credit cost asc, then MR |
| **From relics** | unmastered, **unvaulted** Primes with missing parts that drop from relics in rotation | fewest missing parts, then the highest-rarity drop |
| **With platinum** | unmastered Primes with a price | **MP per platinum**, descending. Cost = the sum of the medians of the *missing* parts, or the set price if nothing is owned and the set is cheaper. No sellers → bottom |

- **Helper row** (72 px, `chamfer-md`). The columns are fixed so every row lines up: `52 | name 1.1fr | MP 84 | why 2fr | cost 112 | actions 84/252`.

  ```
  [art] Styanax Prime        +6,000   ◇ 1 missing part: Neuroptics          1 relic  [▤ Parts 3/4] [↗ Open in Foundry]
        Warframe · MR 0         MP    ◆Lith S18                          in rotation
  ```

  - The **why** column always explains the pick in one line: "Rank 17/30 · just use it", "All parts marked · build it now", "Market blueprint", "Dojo · Energy Lab", "2 missing parts: Blade, Handle" + relic pills, or "176 MP per platinum · Only Neuroptics left".
  - **Cost:**

    | Tab | Cost shows |
    |---|---|
    | Easy | "Free" / "25,000 credits" / "Research" |
    | From relics | "n relics in rotation" |
    | With platinum | "34p · missing parts only" or "75p · full set" |

  - **Actions:** "Parts a/b" opens the **parts popover** (a 2-column grid of chips plus names; toggling there updates the card and the row live). "Open in Foundry" switches to the Foundry, scrolls the card into view and opens its drawer.

  | Row state | Look |
  |---|---|
  | Hover | `surface-4`, `line-2` |
  | Ready | verdant 30% border |
  | Price loading | a shimmer where the cost and the MP/p will be; then the row re-renders with a one-off lumen outline pulse |
  | Locked by MR (in the app) | 60% opacity + a "Needs MR 14" lock chip in place of the actions |

- **Relics worth opening**: at ≥1600 a sticky 320 px panel on the right; at 1280 a horizontal strip of 236 px cards above the list. Each card shows the relic name (Oxanium), "3 parts you need" (lumen), and the list of those parts with rarity diamonds and words. Ranking: number of needed parts × 10 + rarity weight (common 3, uncommon 2, rare 1).

### 8.9 Popover / menu / tooltip / modal

| Component | Spec |
|---|---|
| **Popover / menu** | `surface-4`, radius 9, `shadow-popover`, 6 px padding; items 30 px with radius 6. Checked items show a lumen check. Origin is top-right; `spring.ui` in, 140 ms out. Esc and outside-click close it. Arrow keys move between items |
| **Tooltip** | `surface-4`, `line-2`, radius 6, 12/16. Optional second line in `fg-3`. 380 ms hover delay, instant on keyboard focus, never on programmatic focus. Placed below the anchor and flipped above near the bottom edge. One global tooltip element |
| **Modal (Settings)** | 620 px wide, `surface-2`, `chamfer-lg`, scrim at 62% with a 4 px blur. In: `spring.sheet` with y 12 and scale .97. Focus trap. Esc closes it |

### 8.10 Onboarding / first run (`<ProfileSetup>`)

A centred card (560 px wide, `chamfer-lg`) with:

- An **emblem**: the brand mark with a rotating dashed lumen orbit (14 s), an inner brass ring and a scanning light sweep (2.2 s).
- The title "Let's find your profile" and a privacy-forward paragraph.
- Three **steps**:
  1. Find Warframe's log
  2. Read your account
  3. Load your public profile
- The footer: "Read-only. Reliquary never changes game files."

| Step state | Icon tile |
|---|---|
| wait | grey outline icon, "Waiting" |
| run | lumen spinner |
| ok | verdant filled tile with a check that pops (`spring.pop`) + the found value in mono (path, masked account ID `5f1c…e2a9`) |
| fail | amber tile with `TriangleAlert` + a 320 ms horizontal shake + an inline help block with actions |

**Failure variants:**

| Case | Message | Actions |
|---|---|---|
| **Log not found** (game never run here) | "We couldn't find Warframe's log" + explanation | Look again · Locate EE.log… · Enter account ID instead |
| **Private profile** | "Your profile isn't public" + explanation | Try again · Skip for now |
| **No network** | handled by the profile chip and the error panel | — |

On success, a **found card** rises in (brass border, seal + name + "MR 24 · 1,503,750 MP") and the primary button "Open the Foundry" pops in.

"Skip for now" lands on the Foundry in **no-profile mode**: rings show "?", there's no MP, and a lumen banner reads "Mastery isn't connected… Your part marks work either way" with a [Connect profile] button.

### 8.11 Error, empty and celebration panels

| Panel | Spec |
|---|---|
| **Error** (`<ErrorPanel>`) | A 64 px octagon tile in ember (`CloudOff`, ember glow), a title, and a body that says *what still works* ("Your Foundry still works with the data from 2 h ago"). Primary **Try again** (spinner while retrying), secondary **Use data from 2 h ago**, and a disclosure **Technical details** (mono, selectable, with a copy button in the app). Never a bare "Could not load". |
| **Empty search** | `FileSearch` tile, "No items match “zzrx”", the hint "Check the spelling, try part of the name, or loosen the filters.", removable chips for the active filters, and Clear search / Clear filters buttons. |
| **Everything mastered** | Rotating gold **rays** (a repeating conic gradient, 24 s per turn, radial mask), a gold halo, a 128 px **seal** that *stamps* in (scale 1.6 → 1, rotate −8° → 0, blur 10 → 0, `spring.soft`), a check that draws inside it, **18 diamond motes** bursting out radially (1.1 s), the title in the gold gradient, body copy, and three count-up stats (877 items mastered · 2,330,750 total mastery · MR 30). Plays once per visit. |

### 8.12 Skeletons

- `.skeleton` blocks: white 4.5% base + a 100° highlight band. The trick is `background-attachment: fixed` with a `200vw` background size, so **every skeleton on screen shares one sweep**, like a single light passing over the page, instead of each block shimmering on its own. The cycle is 1.6 s linear.
- Skeleton cards copy the real card's geometry: star, ring, art blob, name, meta, 4 chips, footer.
- Helper rows, the summary band and the drawer market prices each have their own skeleton.
- Under reduced motion there is no sweep, just the flat base.

### 8.13 Settings (light)

| Section | Controls |
|---|---|
| Language | segmented: English (US) / Português (Brasil). Switches instantly, no restart |
| Profile | radio cards: **Find automatically** (shows the EE.log path in mono and "Account found · Nyxveil" in verdant) / **Account ID** (24-char field, validated inline) |
| Data | Refresh profile (On launch / Every 30 min / Manually) · Item data ("Updated Dec 13, 2026" + Refresh now) · **Clear all part marks** (danger, two-step) |
| Inventory | Read from the game: off / on and when it was read, or what stops it · **Turn on…** (opens §8.14) / **Turn off** (deletes the saved inventory; the player's marks come back) |
| Motion | Follow Windows / Reduced / Full |
| About | version + data sources + "not affiliated with Digital Extremes" |

### 8.14 Inventory warning (`<InventoryDialog>`)

A 520 px modal, shown before the inventory can be turned on. It says when it reads, three facts with verdant checks (it only reads; never the account ID, name or login; it stays on this PC), then the risk in an amber box. "Not now" is the primary button, and the one that turns it on is secondary. Accepting doesn't read anything: the first reading comes with the next login or mission.

---

## 9. Motion system

Motion is **physical and short**: springs for things you touch, expo-out for things that arrive, and quick ease-in for things that leave. Every animation uses only `transform`, `opacity` or `filter`, with no layout properties, and nothing ever blocks input.

### 9.1 Tokens (`motion.ts` ⇄ `tokens.css`)

| Spring | stiffness / damping / mass | Settles | Overshoot | CSS twin | Use |
|---|---|---|---|---|---|
| `spring.snap` | 560 / 34 / 0.6 | 214 ms | 0% | `--ease-spring-snap` | Indicators: nav ink, tab ink, segmented thumbs, brackets, filter check |
| `spring.ui` | 400 / 32 / 0.7 | 307 ms | 0% | `--ease-spring-ui` | General UI: hover lifts, popovers, state swaps |
| `spring.pop` | 700 / 16 / 0.5 | 393 ms | 22% | `--ease-spring-pop` | Confirmations: chip press, badge, count bump, step check |
| `spring.sheet` | 320 / 36 / 0.9 | 519 ms | 0% | `--ease-spring-sheet` | Drawer, modal, hero flight |
| `spring.soft` | 170 / 22 / 1 | 620 ms | 0.7% | `--ease-spring-soft` | Big panels, the seal stamp, onboarding result |

Each CSS twin is a `linear()` easing sampled from the same spring, paired with `--duration-spring-*`. **CSS transitions and motion springs therefore feel identical**, so you can do hover and press states in CSS (cheap, with ~1,000 cards) and the choreography in `motion`.

| Easing | Bezier | Use |
|---|---|---|
| `ease.emerge` | 0.16, 1, 0.3, 1 (expo-out) | Entrances, fills, count-ups |
| `ease.glide` | 0.65, 0, 0.35, 1 | Symmetric moves, page exits, sweeps |
| `ease.sharp` | 0.2, 0, 0, 1 | Color and opacity changes |
| `ease.depart` | 0.5, 0, 0.75, 0 | Things leaving (drawer close, menu out) |

| Duration | Value |
|---|---|
| `instant` | 90 ms |
| `fast` | 160 ms |
| `base` | 240 ms |
| `slow` | 380 ms |
| `slower` | 600 ms |
| `epic` | 1100 ms |

### 9.2 Choreography

| Moment | What happens | Preset |
|---|---|---|
| **Page switch** (Foundry ⇄ Mastery) | The old page fades out and slides 16 px opposite the travel direction, blurring 4 px over 160 ms (`glide`). The new page comes in from 28 px on the travel side, blur 6 → 0, 420 ms `emerge`, 60 ms delay. Direction follows nav order | `page` (custom = dir), `pageChild` |
| **Nav / tab / segmented indicator** | A shared-layout pill or ink slides and resizes to the target | `layoutId` + `spring.snap` |
| **Grid entrance** | A **diagonal wave** over the *first visible batch only*: delay = (row + col) × 32 ms, capped at 360 ms and ≤ 24 items. Each card goes from y 14, scale .98, opacity 0 to rest over 460 ms `emerge`. The rings fill 120 ms after their card (800 ms). Cards mounted later by scrolling use `initial={false}`. After a filter, sort or search change: the *soft* wave (18 ms steps, y 8, 340 ms, 240 ms cap) | `gridEntranceDelay()`, `gridItem` |
| **List entrance** (helper) | Rows and group headers stagger at 28 ms (cap 320 ms), y 8 | `listEntranceDelay()`, `listItem` |
| **Card hover** | Card y −2, surface and border step up, the shadow raises. The art lifts (y −4, scale 1.04) and its glow grows. The **lock-on brackets** move in from 6 px outside each corner and fade in. CSS only | `--ease-spring-ui`, `--ease-spring-snap` |
| **Chip toggle** | press squash → ping ring → color → badge pop → check draw → count bump (§8.5) | `chipPress`, `chip`, `chipPing`, `chipBadge`, `chipCheck`, `chipArt` |
| **Ready to build** | A conic **forge sweep** travels once around the border (950 ms, `glide`, via `@property --sweep`). The state line swaps with `swap`, the hammer swings, and the verdant glow settles | `@keyframes forge-sweep`, `swap` |
| **Favorite** | The star scales 1 → 1.35 (rotate −12°) → 1 over 420 ms and fills with gold | `star` |
| **Drawer open** | The scrim fades in (240 ms). The panel comes from x 48 with opacity, `spring.sheet`. Sections stagger at 45 ms (y 12). **Hero flight:** the card's art flies from its box into the hero box (a FLIP flyer in a portal, `spring.sheet` + 60 ms); the hero stays hidden until it lands, and the source art dims to 15% meanwhile | `drawerScrim`, `drawerPanel`, `drawerSection`, `heroArt` |
| **Drawer step** (← →) | The content slides 24 px out (160 ms) and the next one in from the other side (`spring.ui`) | `drawerStep` (custom = dir) |
| **Drawer close** | The panel goes to x 48 with opacity, 200 ms `depart`; focus returns to the card | — |
| **Popover / menu** | From y −4, scale .96 at the top-right origin, `spring.ui`; out 140 ms | `popover` |
| **Modal** | Backdrop 200 ms; panel from y 12, scale .97, `spring.sheet` | `modal` |
| **Count-up** (MP, MR XP, celebration stats) | An expo-out number tween whose duration scales with log10(Δ), clamped to 450–1200 ms; tabular digits | `countUp(from, to)` |
| **Progress fill** (MR bar, breakdown meters) | scaleX 0 → value, 900 ms `emerge` (100 ms delay); the breakdown meters stagger at 40 ms | `progressFill` |
| **Ring fill** | `stroke-dashoffset` with `pathLength=100`, 800 ms `emerge` | `ringFill` |
| **Sync** | The icon spins (0.9 s linear, looping); the label swaps with a vertical slide. On success the seal pulses once, **each changed card** fills its ring to the new value and plays a 1.4 s lumen **pulse ring**, and the helper numbers count from old to new | `syncSpin`, `swap` |
| **Skeleton** | One shared sweep, 1.6 s linear | `animate-shimmer` |
| **Onboarding step** | The spinner turns into a check (`spring.pop`); a failure shakes ±4 px over 320 ms; the result card goes from y 10, scale .98, `spring.soft` | — |
| **Celebration** | seal stamp (soft) → rays and halo (1.1 s) → check draw (420 ms, +380 ms) → 18 motes (1.1 s, small offsets) → text stagger (80 ms) → stats count up | `sealStamp`, `rays`, `burstMotes()`, `celebrateText` |
| **Background** | Three blooms drift over 40–60 s, alternating | `animate-drift` |

### 9.3 Reduced motion

- The setting has three values: **Follow Windows** (`prefers-reduced-motion`), **Reduced** and **Full**. Wrap the app in `<MotionConfig reducedMotion={setting === "system" ? "user" : setting === "reduced" ? "always" : "never"}>` and set `data-motion` on `<html>` so the CSS overrides in `tokens.css` apply.
- In reduced mode:
  - Travel (x, y, scale, rotate, blur, pathLength) is removed.
  - Opacity crossfades stay, capped at 120 ms.
  - Count-ups jump to the final value.
  - The shimmer, drift, rays, motes, sweep and ping are off.
  - Indicators jump instead of sliding.
- `reduceVariants()` and `useMotionPresets(setting)` in `motion.ts` do the stripping for you.

### 9.4 Performance rules

1. Card hover and press live in CSS (transitions with the `linear()` springs). Don't give 1,000 cards `whileHover`.
2. Animate only `transform`, `opacity` and `filter`. The MR bar and the meters use `scaleX`, never `width`.
3. Don't use `layout` props inside the virtualized grid. Reflows from filtering are handled by the soft entrance wave, not by FLIP.
4. `will-change` only while something is animating (motion does this for you). Never put it on every card.
5. The blooms and grain are one fixed layer. Don't put `backdrop-filter` on cards; only the title bar and the modal scrim use it.

---

## 10. Screens: ASCII layouts

Legend: `▣` active nav, `◇` soon item, `( )` ring, `[ ]` chip/button, `━◆━` tab ink, `╲` chamfered corner.

### 10.1 Foundry: 1280×800 (4 columns)

```
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│ ⬡ RELIQUARY  ╭[▣ Foundry]  Mastery │ ◇ ◇ ◇╮                  ╭(24) Nyxveil      ↻╮ ⚙  ─ □ ✕ │ 52
│ ════════════════════ brass/lumen hairline ══════════════════════════════════════════════════ │
│ Foundry   All  Warframes  Primary  Secondary  Melee  Modular  More ▾          [⌕ Search    /] │
│           ━◆━ ───────────────────────────────────────────────────────────                     │
│ (●Mastered)(●Leveling)(●Not mastered) │ (Has owned parts)(Prime)(▣Vaulted)(☆Favorites)        │
│                                                       ✓  29 items  [⇅ Sort: Name ▾] [▦|☰]   │
│ ┌──────────────────╲ ┌──────────────────╲ ┌──────────────────╲ ┌──────────────────╲          │
│ │☆ [Vaulted]   ( – )│ │☆ [Vaulted]   ( – )│ │☆ [Vaulted]   (30) │ │☆             ( – )│        │
│ │      ▒▓ART▓▒      │ │      ▒▓ART▓▒      │ │      ▒▓ART▓▒      │ │      ▒▓ART▓▒      │        │
│ │Acceltra Prime     │ │Akstiletto Prime   │ │Ash Prime          │ │Boltor             │        │
│ │Primary · MR 14    │ │Secondary · MR 10  │ │Warframe · MR 0    │ │Primary · MR 2     │        │
│ │[ ][ ][✓][ ]   1/4 │ │[ ][2][2][ ]   1/6 │ │[ ][ ][ ][ ]   0/4 │ │[ ]            0/1 │        │
│ │Not mastered +3,000│ │Not mastered +3,000│ │✓ Mastered   6,000 │ │Not mastered +3,000│        │
│ └───────────────────┘ └───────────────────┘ └───────────────────┘ └───────────────────┘        │
│ ┌──────────────────╲ ...  (rows of 244 px; virtualized)                                       │
│                                                                                     ▕scroll▏ │
└─────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 10.2 Foundry: 1920×1080 (6 columns, drawer open)

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ ⬡ RELIQUARY            ╭[▣ Foundry] Mastery │ ◇ Relics SOON  ◇ World timers SOON  ◇ Market SOON╮  ╭(24) Nyxveil  ↻╮ ⚙ ─ □ ✕│
│   Foundry & mastery companion                                                                                            │
│ Foundry  All Warframes Primary Secondary Melee Modular More▾                                    [⌕ Search items        /] │
│ (●Mastered)(●Leveling)(●Not mastered) │ (Has owned parts)(Prime)(Vaulted)(☆Favorites)    ✓ Parts: marked by you  29 items  [Sort ▾][▦|☰] │
│ ┌────────╲ ┌────────╲ ┌────────╲ ┌────────╲ ┌──────── ░░░░░░░░░░░░ ┌ ‹ › 9 of 29            ☆ ✕ ┐ │
│ │ card   │ │ card   │ │ card   │ │ card   │ │ card  ░ scrim 55% ░░ │      ◇ HERO ART ◇          │ │
│ │ 264 px │ │        │ │        │ │        │ │       ░░░░░░░░░░░░░░ │     Dual Zoren Prime       │ │
│ └────────┘ └────────┘ └────────┘ └────────┘ └────── ░░░░░░░░░░░░░░ │  Melee · MR 13  [Prime]    │ │
│ ┌────────╲ ┌────────╲ ┌[selected]┐ brackets on the selected card ░░ │ MASTERY ────────────────── │ │
│ │        │ │        │ ⌜ card    ⌝ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │ ( – ) Not mastered yet     │ │
│ │        │ │        │ ⌞         ⌟ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │ COMPONENTS ─── ✓ Marked…   │ │
│ └────────┘ └────────┘ └──────────┘ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │ [✓] Blueprint     [✓ Owned]│ │
│                                                                    │ ◆Lith A13 ◆Lith C13 …      │ │
│                                                                    │ [2] Blade ×2  [Mark owned] │ │
│                                                                    │ … MARKET PRICES …          │ │
│                                                                    ├────────────────────────────┤ │
│                                                                    │[✓ Mark all] Clear  wfm ↗   │ │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
                                                                     ↑ drawer 520 px, overlays, grid keeps 6 columns
```

### 10.3 Mastery Helper: 1280×800 (From relics)

```
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│ ⬡ RELIQUARY  ╭ Foundry [▣ Mastery] │ ◇ ◇ ◇╮                     ╭(24) Nyxveil      ↻╮ ⚙ ─ □ ✕ │
│ Mastery Helper   What to build next, and why                                                │
│ ╭─────────────────────────────────────────────────────────────────────────────────────────╲ │
│ │ ⬡24⬡  MASTERY RANK                                      │ MASTERY STILL AVAILABLE        │ │
│ │       MR 24 → 25   58,750 MP to MR 25                   │ 412,800 MP                     │ │
│ │       ███████████████░░░░░░░░░░░░░░░  52%               │ across 168 items you haven't…  │ │
│ │ Warframes 54/62  Primary 131/176  Secondary 98/134  Melee …  Necramechs 1/2  Modular 29/52 │ │
│ ╲─────────────────────────────────────────────────────────────────────────────────────────╯ │
│ ╭[✧ Easy 14][◇ From relics 6][⊙ With platinum 10]╮  Primes you don't have whose missing…   │
│ ┌ Meso D8 · 3 parts ┐┌ Meso K9 · 2 parts ┐┌ Lith V11 · 2 parts ┐┌ Axi C13 ┐┌ Axi P10 ┐ →    │ strip
│ │◆Dual Zoren Handle ││◆Caliban Blueprint ││◆Caliban Blueprint  ││ …       ││ …       │      │
│ └───────────────────┘└───────────────────┘└────────────────────┘└─────────┘└─────────┘      │
│ ┌[art] Caliban Prime     +6,000  ◇ 4 missing parts: Blueprint, …     13 relics   [▤] [↗]  ╲ │
│ │      Warframe · MR 0     MP    ◆Lith V11 ◆Meso K9 ◆Meso V11 +9  in rotation             │ │
│ └───────────────────────────────────────────────────────────────────────────────────────── │
│ ┌[art] Dual Zoren Prime  +3,000  ◇ 2 missing parts: Blade, Handle     6 relics   [▤] [↗]  ╲ │
└─────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 10.4 Mastery Helper: 1920×1080 (From relics, side panel)

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ title bar (labels on soon items, tagline)                                                                                 │
│            Mastery Helper  What to build next, and why                                    ← content capped at 1520 px    │
│            ╭ summary band (seal · MR progress · available · 8 meters) ─────────────────────────────────────────────╲      │
│            ╭[✧ Easy 14][◇ From relics 6][⊙ With platinum 10]╮  Primes you don't have whose missing parts still drop…    │
│            ┌ rows (1fr) ──────────────────────────────────────────────────────────────╲  ┌ Relics worth opening ───╲      │
│            │[art] Caliban Prime +6,000 ◇ 4 missing … ◆◆◆+9   13 relics [▤ Parts 0/4][↗ Open in Foundry] │ Ranked by how many…  │
│            │[art] Dual Zoren    +3,000 ◇ 2 missing … ◆◆◆+2    6 relics [▤ Parts 2/5][↗ Open in Foundry] │┌Meso D8  3 parts ┐ │
│            │[art] Lex Prime     +3,000 ◇ 1 missing: Receiver  3 relics [▤ Parts 2/3][↗ Open in Foundry] ││◆ DZ Handle  Comm │ │
│            │[art] Styanax Prime +6,000 ◇ 1 missing: Neuroptics 1 relic [▤ Parts 3/4][↗ Open in Foundry] │└─────────────────┘ │
│            │ …                                                                         │  (sticky, 320 px)         │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 10.5 First run: any size (centred card)

```
                    ╭──────────────────────────────────────────────╲
                    │                 ◌ ⬡ ◌  (orbit + scan)         │
                    │           Let's find your profile             │
                    │  Reliquary reads your mastery from your public │
                    │  profile… Nothing is uploaded…                 │
                    │ ┌──────────────────────────────────────────┐  │
                    │ │[✓] Find Warframe's log                   │  │
                    │ │    Found it · C:\Users\…\Warframe\EE.log  │  │
                    │ ├──────────────────────────────────────────┤  │
                    │ │[✓] Read your account · 5f1c…e2a9          │  │
                    │ ├──────────────────────────────────────────┤  │
                    │ │[◌] Load your public profile               │  │  ← running
                    │ └──────────────────────────────────────────┘  │
                    │ ┌ ⬡24⬡ Nyxveil · MR 24 · 1,503,750 MP ─────┐  │  ← found card (brass)
                    │        [ ⚒ Open the Foundry ]                 │
                    │   ✓ Read-only. Reliquary never changes game…  │
                    ╰──────────────────────────────────────────────╯
```

At 1280×800, the card scrolls inside the stage if the failure help makes it taller than the window (`margin:auto` in a scrolling flex container, so it's never clipped at the top).

---

## 11. Accessibility checklist

- Every interactive element is a real `<button>`, `<input>` or `<a>`. Cards use the stretched-button pattern, and no element is nested inside another interactive element.
- `aria-pressed` on the part chips, filter chips, star and density buttons. `role="tablist"` / `tab` / `aria-selected` on the category and strategy tabs. `aria-current="page"` on the nav.
- The drawer and modal are `role="dialog"` + `aria-modal` with a focus trap, Esc to close, and focus returned to the trigger.
- A polite live region announces part marks, ready-to-build and sync results (keys `sr.*` in `strings.md`).
- Keyboard:

  | Key | Action |
  |---|---|
  | `/` | focus search |
  | `Esc` | close the menu, then the modal, then the drawer, then clear the search, in that order |
  | `←` / `→` | step through items in the drawer |
  | Arrow keys | move within menus |

- The minimum hit target is 28×28 (part chips are 34 in gallery). There's always a visible focus ring (lumen, 9.7:1).
- Reduced motion is respected and overridable (§9.3). Mastery state is never conveyed by color alone.

---

## 12. Implementation notes for the engineer

### Component breakdown (suggested)

```
src/
  app/        App.tsx (MotionConfig, QueryClient, i18n), routes.ts
  shell/      TitleBar, NavPill, ProfileChip, WindowControls, BrandMark, Backdrop
  ui/         Button, IconButton, Tabs(+Ink), Segmented, FilterChip, SearchField, Menu, Popover,
              Tooltip, Dialog, Skeleton, Seal, Ring, Meter, RelicPill, StatePanel, CountUp, LiveRegion
  foundry/    FoundryPage, FoundryToolbar, ItemGrid (virtualized), ItemCard, CardCompact,
              PartChip, Brackets, ItemDrawer/{Hero, MasteryBox, ComponentRow, Acquisition, MarketPrices}
  mastery/    MasteryPage, MasterySummary, CategoryBreakdown, StrategyTabs, HelperList,
              HelperRow, PartsPopover, RelicsPanel, Celebration
  onboarding/ ProfileSetup, SetupStep, FoundCard
  settings/   SettingsDialog
  data/       items.ts (static item db + normalizers), profile.ts, market.ts, owned.ts (store),
              mastery.ts (MP math, MR table, strategies), search.ts
  lib/        motion.ts (this folder's file), i18n.ts, format.ts
  styles/     tokens.css (this folder's file), app.css
```

### Data gotchas (found while building the prototype)

1. **Image names come from `imageName`, not from slugs.** `cdn.warframestat.us/img/ash-prime.png` returns 404. `cdn.warframestat.us/img/AshPrime.png` (the `imageName` field) works. Some names are surprising (`AkstiletoPrime.png` has one "t"; the Phenmor is `ZarimanSemiAutoRifle.png`). Part images are generic (`GenericWarframePrimeHelmet.png`, `GenericGunPrimeBarrel.png`, `GenericWeaponPrimeBlade.png`, `GenericComponentPrimePlug.png` for Link, `blueprint.png`). Cache images on disk on the Rust side if you want offline art.
2. **Relic drop `rarity` in the API is wrong for intact commons:** 25.33% is labelled "Uncommon". **Derive rarity from the intact chance**: 25.33 → Common, 11 → Uncommon, 2 → Rare.
3. **Drops list every refinement** (Intact / Exceptional / Flawless / Radiant). Keep only the intact rows (`location` ending in "Relic" with no refinement suffix) and dedupe by relic name.
4. **Tradability is per part.** The set item's `tradable` is false. Use each component's flag. Non-Prime items are not tradable (the market section shows the "can't be traded" state).
5. **Relic vaulted status needs relic data,** not the item's `vaulted` flag. An item can be unvaulted while some of its relics are vaulted. The "From relics" tab must check each relic.
6. **Mastery values:** weapons give 100 × max rank (3,000 at 30, 4,000 at 40). Warframes, companions, archwing and necramechs give 200 × max rank (6,000 / 8,000). MR threshold = 2,500 × MR² **up to MR 30 only**. Legendary ranks use their own table. The prototype's "MR 30 → L1" numbers are placeholders.
7. **Search in pt-BR:** normalize with NFD and strip combining marks so "fundicao" finds "Fundição". Sort with `Intl.Collator(locale)`.

### Virtualized grid (TanStack Virtual)

- `cols = max(1, floor((width + 16) / (272 + 16)))` from a ResizeObserver on the scroll container. Use `useVirtualizer({ count: ceil(n / cols), estimateSize: () => cardH + 16, overscan: 3 })`. Each virtual row is a CSS grid of `cols` columns. `cardH` comes from `--card-h` (244 / 264); read it once per breakpoint, because it's fixed.
- **Entrance:** when the dataset key changes (tab, filters, sort, search), compute `visibleCount` from the viewport and call `gridEntranceDelay(index, { columns, visibleCount })` from `motion.ts`. It returns `null` for items outside the first batch; render those with `initial={false}`. Keep a `hasEntered` set so that scrolling back never replays it.
- Key cards by item id, not index, so a part toggle never remounts a card.

### Why the drawer overlays instead of pushing

Pushing would shrink the grid by 440–520 px, which drops a column (4→3 at 1280). Every card then jumps, and the virtualizer recomputes its rows. An overlay with a 55% scrim keeps the grid stable and visible, keeps the selected card in view (the drawer step scrolls it), and costs nothing. **Owner decision:** if they'd rather see the grid live while marking, the alternative is a push layout at ≥1600 only.

### Hero flight (card → drawer)

Don't use `layoutId` for this. The card stays mounted under the overlay, and a shared `layoutId` would *move* the image out of the card. Instead, render a flyer `<img>` in a portal at the card art's contained rect, animate `x / y / scale` to the hero's rect with `spring.sheet`, hide the hero until it lands, and dim the source to 15%. Compute both rects with `object-fit: contain` math (see `openDrawer` in the prototype). Skip the flight when reduced motion is on or the image hasn't loaded yet.

### State and persistence

- **Owned parts:** `Record<itemId, Record<partKey, count>>` in a small store (zustand or `useSyncExternalStore`). Persist with `tauri-plugin-store` (JSON), debounced by 300 ms. Toggles are optimistic and synchronous, and never wait on disk.
- **Profile, items and market:** TanStack Query.

  | Data | staleTime | Notes |
  |---|---|---|
  | Profile | 5 min | refetch on window focus if older than 30 min (per the setting) |
  | Market | 10 min | per item, fetched lazily when the drawer opens or a platinum row scrolls into view; limit concurrency to about 3 for warframe.market's rate limits |
  | Item DB | — | bundled, with a manual or background refresh |

- **Sync diff:** keep the previous ranks. After a sync, compute which items changed and drive the per-card pulse and the `sync.changed` copy from that diff. Feedback stays on the items.

### Stack notes and things I'd do differently

- **Use `@fontsource-variable/*`** for all three fonts. The packages are listed in §4, and `@fontsource-variable/chakra-petch` doesn't exist, so don't reach for it as a display face.
- **Tailwind v4:** use `@theme static` (already in `tokens.css`) so every token is emitted even if no utility references it yet. We read several of them from JS and plain CSS.
- **CSS for hover, motion for choreography.** It's the biggest performance win with about 1,000 cards. The `linear()` spring curves make the two indistinguishable.
- **Native `corner-shape: bevel`** for the chamfers. Don't use clip-path or SVG masks. The fallback is plain rounding.
- **One shared skeleton sweep** via `background-attachment: fixed`. Don't give each skeleton its own animation offset.
- **Unstyled a11y primitives** for Dialog, Popover, DropdownMenu and Tooltip, from Radix UI or Ark. This is a stack addition I'd make: focus traps, dismiss layers and roving focus are easy to get subtly wrong. They style cleanly with these tokens.
- **Windows 11 Snap Layouts:** a frameless window loses the Snap Layouts flyout on the maximize button. If the owner cares, the community `tauri-plugin-decorum` restores it. Otherwise keep the custom 46 px controls as specced.
- **Window minimum:** 1100×700 in `tauri.conf.json`. Use `data-tauri-drag-region` on the brand and the spacer only, never on the nav or buttons.
- **No ads, no telemetry in Phase 1.** Keep the privacy promise in the onboarding copy literally true.

---

## 13. Using the prototype

`prototype.html` needs http, not `file://`: it loads Google Fonts and item images from the CDN. Any static server works, for example `npx serve design` or `python -m http.server`, then open `/prototype.html`.

- **Try:**
  - click part chips (Styanax Neuroptics completes the set and triggers the forge sweep)
  - the star, a card (the drawer with the hero flight), ← → and Esc in the drawer
  - ↻ in the title bar (Orthos Prime ranks up and pulses)
  - tabs, More ▾, filters, sort, density, `/` to search
  - Mastery → the three strategies, "Parts" popovers, "Open in Foundry"
- **The Prototype states dock** (bottom-left, collapsed by default; not part of the app): Normal · Loading · Mastery error · Empty search · All mastered · First run · Log not found · Private profile · Skipped setup · en-US / pt-BR · Full / Reduced motion · Replay entrance.
- **URL parameters** for screenshots:

  | Parameter | Values |
  |---|---|
  | `lang` | `pt` |
  | `page` | `mastery` |
  | `helper` | `relics`, `plat` |
  | `state` | `loading`, `error`, `empty`, `allmastered`, `firstrun`, `nolog`, `private`, `noprofile` |
  | `density` | `compact` |
  | `motion` | `reduced` |
  | `open` | an item id, e.g. `open=styanax-prime` |

- Player data ("Nyxveil", MR 24) is fictional. The item, part, relic and image data is real (warframestat.us, December 2026). Prices are illustrative.
