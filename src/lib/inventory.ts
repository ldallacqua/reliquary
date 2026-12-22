// The inventory, as the backend reads it: by itself, when the game's log says it just arrived, and
// only once the player turned it on (watcher.rs). Here is what the screens say about it.

import { create } from "zustand";
import { backend, toCmdError } from "./backend";
import type { StringKey } from "./i18n";
import { queryClient } from "./queries";
import { flushSave, useUser } from "./store";
import type { CmdError, Hearing } from "./types";

interface InventoryStore {
  /** Whether the game's live log can be followed: without it, no reading ever starts. */
  hearing: Hearing;
  status: "idle" | "reading" | "ok" | "error";
  error: CmdError | null;
  turnOn: () => Promise<void>;
  /** Turns it off and deletes the inventory saved on this PC. The player's own marks come back. */
  turnOff: () => Promise<void>;
}

export const useInventoryReader = create<InventoryStore>((set) => ({
  hearing: "off",
  status: "idle",
  error: null,
  turnOn: async () => {
    useUser.getState().set({ inventoryOn: true });
    // The backend starts to listen when the switch is saved.
    await flushSave().catch(() => {});
  },
  turnOff: async () => {
    useUser.getState().set({ inventoryOn: false });
    queryClient.setQueryData(["inventory"], null);
    set({ status: "idle", error: null });
    // Saved first: a reading under way checks the switch before it saves anything.
    await flushSave().catch(() => {});
    await backend.inventoryClear().catch(() => {});
  },
}));

/** Follows the backend's readings for as long as the app is open. Returns how to stop. */
export function followInventory(): () => void {
  const { setState: set } = useInventoryReader;
  let heard = false;
  const stop = backend.onInventory(
    (step) => {
      if (step.kind === "hearing") {
        heard = true;
        set({ hearing: step.hearing });
        return;
      }
      // Turned off meanwhile: nothing is kept, here or on disk.
      const user = useUser.getState();
      if (user.loaded && !user.inventoryOn) return;
      if (step.kind === "reading") set({ status: "reading", error: null });
      else if (step.kind === "failed") set({ status: "error", error: step.error });
      else {
        queryClient.setQueryData(["inventory"], step.inventory);
        set({ status: "ok", error: null });
      }
    },
    // It may have started to listen before anyone was here to be told.
    () =>
      void backend
        .inventoryHearing()
        .then((hearing) => !heard && set({ hearing }))
        .catch((e) => console.warn("inventory_hearing", toCmdError(e).code)),
  );
  return stop;
}

export interface InventoryNote {
  kind: "reading" | "warn" | "read" | "waiting";
  title: StringKey;
  body: StringKey;
}

const KNOWN_ERRORS = ["game-closed", "game-denied", "inventory-missing"];

/** What to tell the player, the thing that stops the readings first. */
export function inventoryNote(s: Pick<InventoryStore, "hearing" | "status" | "error">, read: boolean): InventoryNote {
  if (s.status === "reading") return { kind: "reading", title: "inv.reading", body: "inv.readingB" };
  const code = s.status === "error" ? (s.error?.code ?? "") : null;
  // The game refused: it doesn't listen anymore, and that is why.
  if (code === "game-denied") return { kind: "warn", title: "inv.failed", body: "inv.err.game-denied" };
  if (s.hearing === "taken") return { kind: "warn", title: "inv.deaf", body: "inv.taken" };
  if (s.hearing === "failed") return { kind: "warn", title: "inv.deaf", body: "inv.deafB" };
  if (code != null)
    return { kind: "warn", title: "inv.failed", body: `inv.err.${KNOWN_ERRORS.includes(code) ? code : "other"}` as StringKey };
  return read ? { kind: "read", title: "inv.readAt", body: "inv.readB" } : { kind: "waiting", title: "inv.wait", body: "inv.waitB" };
}
