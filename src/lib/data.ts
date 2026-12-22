// One place that joins catalog + profile + user marks into the rows every screen reads.

import { useMemo } from "react";
import { craftMap, obtainedFromInventory, ownedFromInventory } from "./craft";
import { buildRows, type FoundryRow } from "./foundry";
import { xpMap } from "./mastery";
import { useCatalog, useInventory, useProfile } from "./queries";
import { type OwnedMap, useUser } from "./store";
import type { Item } from "./types";

export function useAppData() {
  const catalog = useCatalog();
  const profile = useProfile();
  const inventory = useActiveInventory();
  const owned = useOwned();
  const favorites = useUser((s) => s.favorites);

  const xp = useMemo(() => xpMap(profile.data), [profile.data]);
  const rank = profile.data?.masteryRank ?? null;
  const crafts = useMemo(
    () => (catalog.data && inventory ? craftMap(catalog.data, inventory, rank) : undefined),
    [catalog.data, inventory, rank],
  );
  const rows = useMemo<FoundryRow[]>(
    () => (catalog.data ? buildRows(catalog.data.items, xp, owned, favorites, crafts) : []),
    [catalog.data, xp, owned, favorites, crafts],
  );
  const byId = useMemo(() => {
    const m = new Map<string, FoundryRow>();
    for (const r of rows) m.set(r.item.id, r);
    return m;
  }, [rows]);

  return {
    catalog,
    profile,
    hasProfile: !!profile.data,
    rows,
    byId,
    xp,
    owned,
    /** The inventory read from the game, while that is on. Without it, parts are the player's marks. */
    inventory,
  };
}

/** The parts the player no longer has to find, for relics and prices: having a blueprint counts. */
export function useObtained(): OwnedMap {
  const { data: catalog } = useCatalog();
  const inventory = useActiveInventory();
  const marked = useUser((s) => s.owned);
  const read = useMemo(() => (catalog && inventory ? obtainedFromInventory(catalog, inventory) : null), [catalog, inventory]);
  return read ?? marked;
}

export function useActiveInventory() {
  const on = useUser((s) => s.inventoryOn);
  const { data } = useInventory();
  return on && data ? data : null;
}

/** The parts the player has: from the inventory when it is read, otherwise their own marks. */
export function useOwned(): OwnedMap {
  const { data: catalog } = useCatalog();
  const inventory = useActiveInventory();
  const marked = useUser((s) => s.owned);
  const read = useMemo(() => (catalog && inventory ? ownedFromInventory(catalog, inventory) : null), [catalog, inventory]);
  return read ?? marked;
}

export function findByName(items: Item[], name: string): Item | undefined {
  const n = name.trim().toLowerCase();
  return items.find((i) => i.name.toLowerCase() === n) ?? items.find((i) => i.name.toLowerCase().includes(n));
}
