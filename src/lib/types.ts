// Shapes shared with the Rust backend (src-tauri/src/*.rs). Keep them in sync.

export type Category =
  | "warframe"
  | "primary"
  | "secondary"
  | "melee"
  | "modular"
  | "archwing"
  | "arch-gun"
  | "arch-melee"
  | "companion"
  | "companion-weapon"
  | "amp"
  | "kdrive"
  | "necramech";

export type ComponentKind = "blueprint" | "part" | "item" | "resource";

export interface Source {
  name: string;
  /** Percent, 0-100. For relics: the Intact chance. */
  chance: number;
  rarity: "Common" | "Uncommon" | "Rare" | string | null;
  relic: boolean;
  vaulted: boolean;
}

export interface Component {
  id: string;
  name: string;
  image: string | null;
  count: number;
  kind: ComponentKind;
  tradable: boolean;
  ducats: number | null;
  sources: Source[];
}

export interface Item {
  id: string;
  name: string;
  category: Category;
  kind: string;
  image: string | null;
  masteryReq: number;
  maxRank: number;
  prime: boolean;
  vaulted: boolean;
  bpCredits: number | null;
  marketPlat: number | null;
  buildCredits: number | null;
  buildSecs: number | null;
  released: string | null;
  wiki: string | null;
  components: Component[];
}

export interface Catalog {
  version: number;
  builtAt: number;
  items: Item[];
  /** How to build the parts and resources that are themselves built, by their id. */
  recipes: Record<string, Recipe>;
}

export interface Recipe {
  blueprint: string;
  credits: number;
  secs: number;
  /** How many one build gives. */
  makes: number;
  ingredients: { id: string; name: string; count: number }[];
}

/** The inventory read from the game (inventory.rs): types and amounts, nothing about the player. */
export interface InventorySnapshot {
  readAt: number;
  /** When the game last got it from its servers. */
  syncedAt: number | null;
  credits: number;
  /** Resources, built parts, blueprints and built items, by id. */
  items: Record<string, number>;
  /** Blueprints being built now. */
  building: string[];
}

export interface XpEntry {
  id: string;
  xp: number;
}

export interface ProfileSnapshot {
  accountId: string | null;
  displayName: string;
  masteryRank: number;
  xp: XpEntry[];
  intrinsicRanks: number;
  fetchedAt: number;
  source: "api" | "import";
}

export interface LogHint {
  logFound: boolean;
  displayName: string | null;
  accountId: string | null;
}

export interface MarketEntry {
  slug: string;
  name: string;
  set: boolean;
}

export interface MarketIndex {
  fetchedAt: number;
  entries: MarketEntry[];
}

export interface MarketPrice {
  slug: string;
  sell: number | null;
  buy: number | null;
  fetchedAt: number;
}

export type ErrorCode =
  | "invalid-id"
  | "invalid-platform"
  | "cooldown"
  | "empty"
  | "not-found"
  | "throttled"
  | "http"
  | "network"
  | "bad-profile"
  | "market-unknown"
  | "market-http"
  | "inventory-off"
  | "inventory-missing"
  | "game-closed"
  | "game-denied"
  | "io"
  | "data"
  | "internal";

export interface CmdError {
  code: ErrorCode;
  message: string;
  retryAfterSecs?: number;
}

/** Whether the game's live log can be followed. `taken`: another program holds it, and only one can. */
export type Hearing = "off" | "listening" | "taken" | "failed";

/** What the backend tells while it follows the game (watcher.rs). */
export type InventoryStep =
  | { kind: "hearing"; hearing: Hearing }
  | { kind: "reading" }
  | { kind: "read"; inventory: InventorySnapshot }
  | { kind: "failed"; error: CmdError };

export type Platform = "pc" | "ps" | "xbox" | "switch" | "ios" | "android";
