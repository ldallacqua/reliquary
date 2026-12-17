// One place that joins catalog + profile + user marks into the rows every screen reads.

import { useMemo } from "react";
import { buildRows, type FoundryRow } from "./foundry";
import { xpMap } from "./mastery";
import { useCatalog, useProfile } from "./queries";
import { useUser } from "./store";
import type { Item } from "./types";

export function useAppData() {
  const catalog = useCatalog();
  const profile = useProfile();
  const owned = useUser((s) => s.owned);
  const favorites = useUser((s) => s.favorites);

  const xp = useMemo(() => xpMap(profile.data), [profile.data]);
  const rows = useMemo<FoundryRow[]>(
    () => (catalog.data ? buildRows(catalog.data.items, xp, owned, favorites) : []),
    [catalog.data, xp, owned, favorites],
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
  };
}

export function findByName(items: Item[], name: string): Item | undefined {
  const n = name.trim().toLowerCase();
  return items.find((i) => i.name.toLowerCase() === n) ?? items.find((i) => i.name.toLowerCase().includes(n));
}
