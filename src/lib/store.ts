// User data: settings, manually tracked parts and favorites. Persisted by the backend to
// user.json in the app data folder (localStorage in the browser preview), debounced.

import { create } from "zustand";
import { backend } from "./backend";
import type { Platform } from "./types";

/** itemId -> componentId -> how many the user has. */
export type OwnedMap = Record<string, Record<string, number>>;

export type Language = "en" | "pt-BR";
export type MotionPref = "system" | "reduce" | "full";
export type Density = "gallery" | "compact";

export interface UserData {
  version: 1;
  accountId: string | null;
  platform: Platform;
  language: Language;
  motion: MotionPref;
  owned: OwnedMap;
  favorites: string[];
  density: Density;
  /** Finished or skipped first-run setup. */
  onboarded: boolean;
  /** Reading the inventory from the game, off until the player turns it on (checked by inventory.rs too). */
  inventoryOn: boolean;
}

const urlLang = typeof location !== "undefined" ? new URLSearchParams(location.search).get("lang") : null;

const defaults: UserData = {
  version: 1,
  accountId: null,
  platform: "pc",
  language: navigator.language?.toLowerCase().startsWith("pt") ? "pt-BR" : "en",
  motion: "system",
  owned: {},
  favorites: [],
  density: "gallery",
  onboarded: false,
  inventoryOn: false,
};

interface UserStore extends UserData {
  loaded: boolean;
  load: () => Promise<void>;
  set: (patch: Partial<UserData>) => void;
  setOwned: (itemId: string, componentId: string, count: number) => void;
  /** Replace every mark for one item (mark all / clear). */
  setItemOwned: (itemId: string, parts: Record<string, number> | null) => void;
  toggleFavorite: (itemId: string) => void;
}

const KEYS: (keyof UserData)[] = [
  "version",
  "accountId",
  "platform",
  "language",
  "motion",
  "owned",
  "favorites",
  "density",
  "onboarded",
  "inventoryOn",
];

let saveTimer: ReturnType<typeof setTimeout> | undefined;
let pendingSave: (() => Promise<void>) | undefined;
function scheduleSave(get: () => UserStore) {
  clearTimeout(saveTimer);
  pendingSave = () => {
    pendingSave = undefined;
    const state = get();
    const data = Object.fromEntries(KEYS.map((k) => [k, state[k]]));
    return backend.userdataSave(data);
  };
  saveTimer = setTimeout(() => void pendingSave?.(), 350);
}

/** Writes any change still waiting for its debounce, now. Before an update ends the app. */
export async function flushSave(): Promise<void> {
  clearTimeout(saveTimer);
  await pendingSave?.();
}

export const useUser = create<UserStore>((set, get) => ({
  ...defaults,
  loaded: false,
  load: async () => {
    const raw = (await backend.userdataLoad().catch(() => null)) as Partial<UserData> | null;
    const merged = { ...defaults, ...(raw ?? {}) };
    // Review screenshots pick the language from the URL (?lang=pt-BR / ?lang=en).
    if (urlLang === "en" || urlLang === "pt-BR") merged.language = urlLang;
    else if (urlLang === "pt") merged.language = "pt-BR";
    set({ ...merged, loaded: true });
  },
  set: (patch) => {
    set(patch);
    scheduleSave(get);
  },
  setOwned: (itemId, componentId, count) => {
    const owned = { ...get().owned };
    const parts = { ...(owned[itemId] ?? {}) };
    if (count <= 0) delete parts[componentId];
    else parts[componentId] = count;
    if (Object.keys(parts).length === 0) delete owned[itemId];
    else owned[itemId] = parts;
    set({ owned });
    scheduleSave(get);
  },
  setItemOwned: (itemId, parts) => {
    const owned = { ...get().owned };
    if (!parts || Object.keys(parts).length === 0) delete owned[itemId];
    else owned[itemId] = parts;
    set({ owned });
    scheduleSave(get);
  },
  toggleFavorite: (itemId) => {
    const favorites = get().favorites.includes(itemId)
      ? get().favorites.filter((id) => id !== itemId)
      : [...get().favorites, itemId];
    set({ favorites });
    scheduleSave(get);
  },
}));
