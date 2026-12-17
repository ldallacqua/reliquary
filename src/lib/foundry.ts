// Foundry list logic: tabs, filters, search and sort over the catalog. Pure.

import { isBuildPart, isComponentOwned } from "./helper";
import { type ItemProgress, type MasteryState, progressOf } from "./mastery";
import type { OwnedMap } from "./store";
import type { Category, Item } from "./types";

/** Tabs shown inline; the rest of the categories sit behind "More". */
export const MAIN_TABS = ["all", "warframe", "primary", "secondary", "melee", "modular"] as const;
export const MORE_TABS: Category[] = [
  "companion",
  "companion-weapon",
  "archwing",
  "arch-gun",
  "arch-melee",
  "amp",
  "kdrive",
  "necramech",
];

export type FoundryTab = "all" | Category;
export type SortKey = "name" | "state" | "parts" | "mr";
export const SORT_KEYS: SortKey[] = ["name", "state", "parts", "mr"];

export interface FoundryFilters {
  tab: FoundryTab;
  query: string;
  /** Empty = any state. */
  states: MasteryState[];
  owned: boolean;
  prime: boolean;
  vaulted: boolean;
  favorites: boolean;
  sort: SortKey;
}

export type ToggleFilter = "owned" | "prime" | "vaulted" | "favorites";

export const defaultFilters: FoundryFilters = {
  tab: "all",
  query: "",
  states: [],
  owned: false,
  prime: false,
  vaulted: false,
  favorites: false,
  sort: "name",
};

export interface FoundryRow {
  item: Item;
  progress: ItemProgress;
  favorite: boolean;
  partsOwned: number;
  partsTotal: number;
  /** Not ranked yet and every buildable part is marked owned. */
  ready: boolean;
}

export function normalize(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function rowFor(item: Item, xp: number, owned: OwnedMap, favorite: boolean): FoundryRow {
  const parts = item.components.filter(isBuildPart);
  const partsOwned = parts.filter((c) => isComponentOwned(owned, item.id, c)).length;
  const progress = progressOf(item, xp);
  return {
    item,
    progress,
    favorite,
    partsOwned,
    partsTotal: parts.length,
    ready: parts.length > 0 && partsOwned === parts.length && progress.state === "unranked",
  };
}

export function buildRows(items: Item[], xp: Map<string, number>, owned: OwnedMap, favorites: string[]): FoundryRow[] {
  const fav = new Set(favorites);
  return items.map((item) => rowFor(item, xp.get(item.id) ?? 0, owned, fav.has(item.id)));
}

export function activeFilterCount(f: FoundryFilters): number {
  return f.states.length + Number(f.owned) + Number(f.prime) + Number(f.vaulted) + Number(f.favorites);
}

const STATE_ORDER: Record<MasteryState, number> = { unranked: 0, leveling: 1, mastered: 2 };

export function filterRows(rows: FoundryRow[], f: FoundryFilters, hasProfile = true): FoundryRow[] {
  const q = normalize(f.query.trim());
  const states = hasProfile && f.states.length ? new Set(f.states) : null;
  const out = rows.filter((r) => {
    if (f.tab !== "all" && r.item.category !== f.tab) return false;
    if (q && !normalize(r.item.name).includes(q)) return false;
    if (states && !states.has(r.progress.state)) return false;
    if (f.prime && !r.item.prime) return false;
    if (f.vaulted && !r.item.vaulted) return false;
    if (f.favorites && !r.favorite) return false;
    if (f.owned && r.partsOwned === 0) return false;
    return true;
  });

  const byName = (a: FoundryRow, b: FoundryRow) => a.item.name.localeCompare(b.item.name);
  const ownedFraction = (r: FoundryRow) => (r.partsTotal ? r.partsOwned / r.partsTotal : 0);
  const sorters: Record<SortKey, (a: FoundryRow, b: FoundryRow) => number> = {
    name: byName,
    state: (a, b) => STATE_ORDER[a.progress.state] - STATE_ORDER[b.progress.state] || byName(a, b),
    parts: (a, b) => ownedFraction(b) - ownedFraction(a) || byName(a, b),
    mr: (a, b) => a.item.masteryReq - b.item.masteryReq || byName(a, b),
  };
  return out.sort(sorters[f.sort]);
}

export function tabCounts(rows: FoundryRow[]): Partial<Record<FoundryTab, number>> {
  const counts: Partial<Record<FoundryTab, number>> = { all: rows.length };
  for (const r of rows) counts[r.item.category] = (counts[r.item.category] ?? 0) + 1;
  return counts;
}
