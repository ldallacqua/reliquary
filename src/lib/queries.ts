// Server state (catalog, profile, prices) through TanStack Query; user state lives in store.ts.

import { QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { backend, toCmdError } from "./backend";
import type { Catalog, CmdError, InventorySnapshot, MarketPrice, Platform, ProfileSnapshot } from "./types";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false, staleTime: Infinity },
  },
});

const CATALOG_STALE_MS = 12 * 60 * 60 * 1000;

/** Cached catalog right away; downloads when there is none, refreshes quietly when stale. */
export function useCatalog() {
  const qc = useQueryClient();
  const query = useQuery<Catalog, CmdError>({
    queryKey: ["catalog"],
    queryFn: async () => {
      try {
        return (await backend.catalogCached()) ?? (await backend.catalogRefresh());
      } catch (e) {
        throw toCmdError(e);
      }
    },
  });

  const refresh = useMutation<Catalog, CmdError>({
    mutationFn: () => backend.catalogRefresh(),
    onSuccess: (catalog) => qc.setQueryData(["catalog"], catalog),
  });

  const builtAt = query.data?.builtAt;
  const { mutate, isPending } = refresh;
  useEffect(() => {
    if (builtAt && Date.now() - builtAt > CATALOG_STALE_MS && !isPending) mutate();
    // Only when a (new) catalog arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [builtAt]);

  return { ...query, refresh };
}

export function useProfile() {
  return useQuery<ProfileSnapshot | null, CmdError>({
    queryKey: ["profile"],
    queryFn: () => backend.profileCached(),
  });
}

/** The last inventory read from the game, if any. */
export function useInventory() {
  return useQuery<InventorySnapshot | null, CmdError>({
    queryKey: ["inventory"],
    queryFn: () => backend.inventoryCached(),
  });
}

export function useProfileSync() {
  const qc = useQueryClient();
  return useMutation<ProfileSnapshot, CmdError, { accountId: string; platform: Platform }>({
    mutationFn: ({ accountId, platform }) => backend.profileSync(accountId, platform).catch((e) => Promise.reject(toCmdError(e))),
    onSuccess: (p) => qc.setQueryData(["profile"], p),
  });
}

export function useProfileImport() {
  const qc = useQueryClient();
  return useMutation<ProfileSnapshot, CmdError, string>({
    mutationFn: (raw) => backend.profileImport(raw).catch((e) => Promise.reject(toCmdError(e))),
    onSuccess: (p) => qc.setQueryData(["profile"], p),
  });
}

export function useLogHint() {
  return useQuery({ queryKey: ["log-hint"], queryFn: () => backend.profileDetect() });
}

export function useMarketIndex(enabled = true) {
  return useQuery({
    queryKey: ["market-index"],
    queryFn: () => backend.marketIndex(),
    enabled,
    staleTime: 6 * 60 * 60 * 1000,
  });
}

const PRICE_STALE_MS = 60 * 60 * 1000;

export function useMarketPrice(slug: string | undefined, enabled = true) {
  return useQuery<MarketPrice, CmdError>({
    queryKey: ["price", slug],
    queryFn: () => backend.marketPrice(slug!).catch((e) => Promise.reject(toCmdError(e))),
    enabled: enabled && !!slug,
    staleTime: PRICE_STALE_MS,
  });
}

/** Paints prices from the disk cache before any request goes out. */
export async function seedPriceCache() {
  const prices = await backend.marketCached().catch(() => []);
  for (const p of prices) queryClient.setQueryData(["price", p.slug], p, { updatedAt: p.fetchedAt });
}
