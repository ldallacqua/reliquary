// Navigation and transient UI state. The URL can seed it (?view=, ?open=, ?strategy=, ?search=,
// ?settings=1, ?onboarding=1, ?filter=buildable,almost, ?inventory=ask) so review screenshots can open any screen directly.

import { create } from "zustand";
import type { FoundryFilters, ToggleFilter } from "./foundry";
import { defaultFilters } from "./foundry";

export type View = "foundry" | "mastery";
export type Strategy = "easy" | "relics" | "platinum";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface UiStore {
  view: View;
  /** +1 / -1: direction of the last page change, for the slide. */
  viewDir: number;
  strategy: Strategy;
  filters: FoundryFilters;
  /** Item open in the detail drawer, and the list it steps through with ←/→. */
  openItemId: string | null;
  openList: string[];
  /** Where the card art sat when the drawer opened (for the hero flight). */
  openFrom: Rect | null;
  /** Name from ?open=, resolved to an id once the catalog loads. */
  pendingOpenName: string | null;
  settingsOpen: boolean;
  /** The warning shown before reading the inventory is turned on. */
  inventoryAsk: boolean;
  /** Onboarding opened again from a "Connect profile" button. */
  onboarding: boolean;
  go: (view: View) => void;
  setStrategy: (s: Strategy) => void;
  setFilters: (patch: Partial<FoundryFilters>) => void;
  openItem: (id: string | null, opts?: { list?: string[]; from?: Rect | null }) => void;
  setSettings: (open: boolean) => void;
  askInventory: (open: boolean) => void;
  setOnboarding: (open: boolean) => void;
}

const params = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
const ORDER: View[] = ["foundry", "mastery"];

export const useUi = create<UiStore>((set, get) => ({
  view: (params.get("view") as View | null) === "mastery" ? "mastery" : "foundry",
  viewDir: 1,
  strategy: (params.get("strategy") as Strategy | null) ?? "easy",
  filters: {
    ...defaultFilters,
    query: params.get("search") ?? "",
    ...Object.fromEntries((params.get("filter")?.split(",") as ToggleFilter[] | undefined)?.map((k) => [k, true]) ?? []),
  },
  openItemId: null,
  openList: [],
  openFrom: null,
  pendingOpenName: params.get("open"),
  settingsOpen: params.get("settings") === "1",
  inventoryAsk: params.get("inventory") === "ask",
  onboarding: params.get("onboarding") === "1",
  go: (view) => {
    if (view === get().view) return;
    set({ view, viewDir: ORDER.indexOf(view) >= ORDER.indexOf(get().view) ? 1 : -1, openItemId: null });
  },
  setStrategy: (strategy) => set({ strategy }),
  setFilters: (patch) => set({ filters: { ...get().filters, ...patch } }),
  openItem: (openItemId, opts) =>
    set({
      openItemId,
      pendingOpenName: null,
      openFrom: opts?.from ?? null,
      ...(opts?.list ? { openList: opts.list } : {}),
    }),
  setSettings: (settingsOpen) => set({ settingsOpen }),
  // One dialog at a time: it may be opened from Settings.
  askInventory: (inventoryAsk) => set(inventoryAsk ? { inventoryAsk, settingsOpen: false } : { inventoryAsk }),
  setOnboarding: (onboarding) => set({ onboarding }),
}));
