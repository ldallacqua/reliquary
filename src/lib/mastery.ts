// Mastery math. Pure functions only, so they are easy to test (mastery.test.ts).
//
// Rules (Warframe wiki, "Mastery Rank"):
// - Warframes, companions, archwings, K-Drives and Necramechs give 200 mastery per rank and need
//   1,000 x rank² affinity; everything else gives 100 per rank and needs 500 x rank².
// - Rank 40 items (Kuva, Tenet, Coda, Necramechs...) keep the same per-rank values up to 40.
// - MR n needs 2,500 x n² mastery up to MR 30; each Legendary rank then adds 147,500.

import type { Catalog, Category, Item, ProfileSnapshot } from "./types";

const FRAME_LIKE: ReadonlySet<Category> = new Set(["warframe", "necramech", "archwing", "companion", "kdrive"]);

export function isFrameLike(category: Category): boolean {
  return FRAME_LIKE.has(category);
}

export function mpPerRank(category: Category): number {
  return isFrameLike(category) ? 200 : 100;
}

export function xpForRank(category: Category, rank: number): number {
  return (isFrameLike(category) ? 1000 : 500) * rank * rank;
}

export function rankFromXp(category: Category, xp: number, maxRank: number): number {
  if (xp <= 0) return 0;
  const k = isFrameLike(category) ? 1000 : 500;
  return Math.min(maxRank, Math.floor(Math.sqrt(xp / k)));
}

export function maxMastery(item: Pick<Item, "category" | "maxRank">): number {
  return mpPerRank(item.category) * item.maxRank;
}

/** Mastery needed to reach rank `mr` (MR 30 = 2,250,000; L1 = 2,397,500). */
export function mrThreshold(mr: number): number {
  if (mr <= 0) return 0;
  if (mr <= 30) return 2500 * mr * mr;
  return 2_250_000 + 147_500 * (mr - 30);
}

export function mrLabel(mr: number): string {
  return mr > 30 ? `L${mr - 30}` : String(mr);
}

export type MasteryState = "mastered" | "leveling" | "unranked";

export interface ItemProgress {
  xp: number;
  rank: number;
  state: MasteryState;
  /** Mastery points earned from this item. */
  earned: number;
  /** Mastery points still available from this item. */
  remaining: number;
  /** 0..1 progress towards max rank, by affinity. */
  fraction: number;
}

export function progressOf(item: Item, xp: number): ItemProgress {
  const rank = rankFromXp(item.category, xp, item.maxRank);
  const max = maxMastery(item);
  const earned = rank * mpPerRank(item.category);
  const state: MasteryState = rank >= item.maxRank ? "mastered" : xp > 0 ? "leveling" : "unranked";
  const fraction = Math.min(1, xp / xpForRank(item.category, item.maxRank));
  return { xp, rank, state, earned, remaining: max - earned, fraction };
}

export interface MasterySummary {
  mr: number;
  itemsTotal: number;
  itemsMastered: number;
  itemsLeveling: number;
  earnedFromItems: number;
  availableFromItems: number;
  intrinsicMastery: number;
  /** Mastery needed for the current and next rank. */
  currentThreshold: number;
  nextThreshold: number;
  byCategory: Record<string, { total: number; mastered: number; remaining: number }>;
}

export function xpMap(profile: ProfileSnapshot | null | undefined): Map<string, number> {
  const map = new Map<string, number>();
  for (const e of profile?.xp ?? []) map.set(e.id, (map.get(e.id) ?? 0) + e.xp);
  return map;
}

export function summarize(catalog: Catalog, profile: ProfileSnapshot | null | undefined): MasterySummary {
  const xp = xpMap(profile);
  const byCategory: MasterySummary["byCategory"] = {};
  let itemsMastered = 0;
  let itemsLeveling = 0;
  let earned = 0;
  let available = 0;

  for (const item of catalog.items) {
    const p = progressOf(item, xp.get(item.id) ?? 0);
    const bucket = (byCategory[item.category] ??= { total: 0, mastered: 0, remaining: 0 });
    bucket.total += 1;
    bucket.remaining += p.remaining;
    if (p.state === "mastered") {
      itemsMastered += 1;
      bucket.mastered += 1;
    } else if (p.state === "leveling") {
      itemsLeveling += 1;
    }
    earned += p.earned;
    available += p.remaining;
  }

  const mr = profile?.masteryRank ?? 0;
  return {
    mr,
    itemsTotal: catalog.items.length,
    itemsMastered,
    itemsLeveling,
    earnedFromItems: earned,
    availableFromItems: available,
    intrinsicMastery: (profile?.intrinsicRanks ?? 0) * 1500,
    currentThreshold: mrThreshold(mr),
    nextThreshold: mrThreshold(mr + 1),
    byCategory,
  };
}
