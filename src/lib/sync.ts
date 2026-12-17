// Profile sync, shared by the title bar, Settings, onboarding and the Mastery error panel.
// One request at a time; the backend's guard enforces the cooldown between requests to DE.

import { useQuery } from "@tanstack/react-query";
import { create } from "zustand";
import { backend, toCmdError } from "./backend";
import { queryClient } from "./queries";
import { useUser } from "./store";
import type { CmdError, ProfileSnapshot } from "./types";

interface SyncStore {
  status: "idle" | "syncing" | "ok" | "error";
  error: CmdError | null;
  /** Fetches the profile for the saved account ID. Resolves to the snapshot, or null on failure. */
  run: (accountId?: string) => Promise<ProfileSnapshot | null>;
  importRaw: (raw: string) => Promise<ProfileSnapshot | null>;
}

export const useSync = create<SyncStore>((set, get) => ({
  status: "idle",
  error: null,
  run: async (override) => {
    if (get().status === "syncing") return null;
    const { accountId, platform } = useUser.getState();
    const id = (override ?? accountId ?? "").trim();
    if (!id) return null;
    set({ status: "syncing", error: null });
    try {
      const p = await backend.profileSync(id, platform);
      queryClient.setQueryData(["profile"], p);
      set({ status: "ok" });
      return p;
    } catch (e) {
      set({ status: "error", error: toCmdError(e) });
      return null;
    } finally {
      void queryClient.invalidateQueries({ queryKey: ["cooldown"] });
    }
  },
  importRaw: async (raw) => {
    set({ status: "syncing", error: null });
    try {
      const p = await backend.profileImport(raw);
      queryClient.setQueryData(["profile"], p);
      set({ status: "ok" });
      return p;
    } catch (e) {
      set({ status: "error", error: toCmdError(e) });
      return null;
    }
  },
}));

/** Seconds until the next profile request is allowed (null = now). */
export function useCooldown() {
  return useQuery({
    queryKey: ["cooldown"],
    queryFn: () => backend.profileCooldown().catch(() => null),
    staleTime: 0,
    refetchInterval: (q) => (q.state.data ? 5000 : false),
  });
}
