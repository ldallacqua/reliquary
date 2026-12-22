// Reading the inventory from the game: one reading at a time, only when the player asks, and only
// once they turned it on (inventory.rs checks that as well).

import { create } from "zustand";
import { backend, toCmdError } from "./backend";
import { queryClient } from "./queries";
import { flushSave, useUser } from "./store";
import type { CmdError } from "./types";

interface InventoryStore {
  status: "idle" | "reading" | "ok" | "error";
  error: CmdError | null;
  read: () => Promise<void>;
  dismiss: () => void;
  turnOn: () => void;
  /** Turns it off and deletes the inventory saved on this PC. The player's own marks come back. */
  turnOff: () => Promise<void>;
}

export const useInventoryReader = create<InventoryStore>((set, get) => ({
  status: "idle",
  error: null,
  read: async () => {
    if (get().status === "reading" || !useUser.getState().inventoryOn) return;
    set({ status: "reading", error: null });
    try {
      // The backend looks for the switch in the saved data.
      await flushSave();
      const snapshot = await backend.inventoryRead();
      // Turned off meanwhile: nothing is kept.
      if (!useUser.getState().inventoryOn) {
        await backend.inventoryClear();
        set({ status: "idle" });
        return;
      }
      queryClient.setQueryData(["inventory"], snapshot);
      set({ status: "ok" });
    } catch (e) {
      set({ status: "error", error: toCmdError(e) });
    }
  },
  dismiss: () => set({ status: "idle", error: null }),
  turnOn: () => useUser.getState().set({ inventoryOn: true }),
  turnOff: async () => {
    useUser.getState().set({ inventoryOn: false });
    queryClient.setQueryData(["inventory"], null);
    if (get().status !== "reading") set({ status: "idle", error: null });
    await backend.inventoryClear().catch(() => {});
  },
}));
