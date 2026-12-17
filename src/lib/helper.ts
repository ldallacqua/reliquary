// Mastery Helper strategies. Pure: catalog + profile + user data in, ranked suggestions out.

import { progressOf, type ItemProgress, xpMap } from "./mastery";
import type { Catalog, Component, Item, MarketIndex, ProfileSnapshot, Source } from "./types";
import type { OwnedMap } from "./store";

export type Reason = "finish-leveling" | "market-blueprint" | "relics" | "platinum";

export interface Suggestion {
  item: Item;
  progress: ItemProgress;
  /** Mastery points this item would add. */
  gain: number;
  reason: Reason;
  credits?: number;
  /** For relic suggestions: what is still missing and which unvaulted relics drop it. */
  parts?: PartPlan[];
  /** warframe.market slug for platinum suggestions. */
  marketSlug?: string;
}

export interface PartPlan {
  component: Component;
  owned: boolean;
  relics: Source[];
}

export function isBuildPart(c: Component): boolean {
  return c.kind === "blueprint" || c.kind === "part";
}

export function ownedCount(owned: OwnedMap, itemId: string, componentId: string): number {
  return owned[itemId]?.[componentId] ?? 0;
}

export function isComponentOwned(owned: OwnedMap, itemId: string, c: Component): boolean {
  return ownedCount(owned, itemId, c.id) >= c.count;
}

interface Ctx {
  catalog: Catalog;
  profile: ProfileSnapshot | null | undefined;
  owned: OwnedMap;
}

function eligible({ catalog, profile }: Ctx) {
  const xp = xpMap(profile);
  const mr = profile?.masteryRank ?? 0;
  return catalog.items
    .map((item) => ({ item, progress: progressOf(item, xp.get(item.id) ?? 0) }))
    .filter(({ item, progress }) => progress.state !== "mastered" && item.masteryReq <= Math.max(mr, 0));
}

/** Items already ranked but not maxed: the cheapest mastery there is. */
export function startedItems(ctx: Ctx): Suggestion[] {
  return eligible(ctx)
    .filter(({ progress }) => progress.state === "leveling")
    .map(({ item, progress }) => ({ item, progress, gain: progress.remaining, reason: "finish-leveling" as const }))
    .sort((a, b) => b.progress.fraction - a.progress.fraction || b.gain - a.gain);
}

/** Never-ranked items whose blueprint the in-game market sells for credits. */
export function marketItems(ctx: Ctx): Suggestion[] {
  return eligible(ctx)
    .filter(({ item, progress }) => progress.state === "unranked" && !item.prime && item.bpCredits != null)
    .map(({ item, progress }) => ({
      item,
      progress,
      gain: progress.remaining,
      reason: "market-blueprint" as const,
      credits: (item.bpCredits ?? 0) + (item.buildCredits ?? 0),
    }))
    .sort((a, b) => b.gain - a.gain || (a.credits ?? 0) - (b.credits ?? 0) || a.item.name.localeCompare(b.item.name));
}

const RARITY_ORDER: Record<string, number> = { Common: 0, Uncommon: 1, Rare: 2 };

/** Primes you have not ranked whose every missing part drops from an unvaulted relic. */
export function relicItems(ctx: Ctx): Suggestion[] {
  const out: Suggestion[] = [];
  for (const { item, progress } of eligible(ctx)) {
    if (!item.prime || progress.state !== "unranked") continue;
    const parts: PartPlan[] = item.components.filter(isBuildPart).map((component) => ({
      component,
      owned: isComponentOwned(ctx.owned, item.id, component),
      relics: component.sources.filter((s) => s.relic && !s.vaulted),
    }));
    const missing = parts.filter((p) => !p.owned);
    if (missing.length === 0 || missing.some((p) => p.relics.length === 0)) continue;
    out.push({ item, progress, gain: progress.remaining, reason: "relics", parts });
  }
  const hardest = (s: Suggestion) =>
    Math.max(
      ...(s.parts ?? [])
        .filter((p) => !p.owned)
        .map((p) => Math.min(...p.relics.map((r) => RARITY_ORDER[r.rarity ?? ""] ?? 3))),
    );
  const missingCount = (s: Suggestion) => (s.parts ?? []).filter((p) => !p.owned).length;
  return out.sort(
    (a, b) => missingCount(a) - missingCount(b) || hardest(a) - hardest(b) || b.gain - a.gain || a.item.name.localeCompare(b.item.name),
  );
}

export function marketSlugFor(item: Item, index: MarketIndex | undefined): string | undefined {
  if (!index) return undefined;
  const byName = marketNameMap(index);
  return byName.get(`${item.name} set`.toLowerCase()) ?? byName.get(item.name.toLowerCase());
}

const nameMaps = new WeakMap<MarketIndex, Map<string, string>>();
function marketNameMap(index: MarketIndex): Map<string, string> {
  let map = nameMaps.get(index);
  if (!map) {
    map = new Map(index.entries.map((e) => [e.name.toLowerCase(), e.slug]));
    nameMaps.set(index, map);
  }
  return map;
}

/** Never-ranked items that players sell on warframe.market (prime sets and tradable weapons). */
export function platinumItems(ctx: Ctx, index: MarketIndex | undefined): Suggestion[] {
  if (!index) return [];
  return eligible(ctx)
    .filter(({ progress }) => progress.state === "unranked")
    .map(({ item, progress }) => ({
      item,
      progress,
      gain: progress.remaining,
      reason: "platinum" as const,
      marketSlug: marketSlugFor(item, index),
    }))
    .filter((s) => s.marketSlug != null);
}

/** warframe.market slug for an exact item name ("Ash Prime Set", "Ash Prime Neuroptics Blueprint"). */
export function marketSlugByName(index: MarketIndex | undefined, name: string): string | undefined {
  if (!index) return undefined;
  return marketNameMap(index).get(name.toLowerCase());
}

/** Slug for one component of an item on warframe.market, when players trade it. */
export function partMarketSlug(item: Item, c: Component, index: MarketIndex | undefined): string | undefined {
  if (!index || !c.tradable) return undefined;
  const names =
    c.kind === "blueprint"
      ? [`${item.name} Blueprint`]
      : [`${item.name} ${c.name}`, `${item.name} ${c.name} Blueprint`, c.name];
  for (const n of names) {
    const slug = marketSlugByName(index, n);
    if (slug) return slug;
  }
  return undefined;
}

/**
 * Relic rarity from the Intact drop chance. The dataset's own rarity labels are unreliable for
 * relics (intact commons show up as "Uncommon"); the chances are not: 25.33 / 11 / 2.
 */
export function relicRarity(s: Source): "Common" | "Uncommon" | "Rare" {
  if (s.chance >= 20) return "Common";
  if (s.chance >= 6) return "Uncommon";
  return "Rare";
}
