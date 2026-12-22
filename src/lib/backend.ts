// Typed calls into the Rust backend. Outside Tauri (plain `pnpm dev` in a browser) the same
// API is served by ./mock.ts, so every screen and state can be previewed and screenshotted.

import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import * as mock from "./mock";
import type {
  Catalog,
  CmdError,
  Hearing,
  InventorySnapshot,
  InventoryStep,
  LogHint,
  MarketIndex,
  MarketPrice,
  Platform,
  ProfileSnapshot,
} from "./types";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (err) {
    throw toCmdError(err);
  }
}

export function toCmdError(err: unknown): CmdError {
  if (err && typeof err === "object" && "code" in err) return err as CmdError;
  return { code: "internal", message: String(err) };
}

/** Listens to an event of the backend. `ready` runs once it is listening. Returns how to stop. */
function onEvent<T>(event: string, cb: (payload: T) => void, ready?: () => void): () => void {
  let stop: (() => void) | undefined;
  let stopped = false;
  void import("@tauri-apps/api/event").then(({ listen }) =>
    listen<T>(event, (e) => !stopped && cb(e.payload)).then((un) => {
      if (stopped) return un();
      stop = un;
      ready?.();
    }),
  );
  return () => {
    stopped = true;
    stop?.();
  };
}

export const backend = {
  catalogCached: (): Promise<Catalog | null> => (isTauri ? call("catalog_cached") : mock.catalogCached()),
  catalogRefresh: (): Promise<Catalog> => (isTauri ? call("catalog_refresh") : mock.catalogRefresh()),

  profileCached: (): Promise<ProfileSnapshot | null> => (isTauri ? call("profile_cached") : mock.profileCached()),
  profileSync: (accountId: string, platform: Platform): Promise<ProfileSnapshot> =>
    isTauri ? call("profile_sync", { accountId, platform }) : mock.profileSync(accountId, platform),
  profileImport: (raw: string): Promise<ProfileSnapshot> =>
    isTauri ? call("profile_import", { raw }) : mock.profileImport(raw),
  profileCooldown: (): Promise<number | null> => (isTauri ? call("profile_cooldown") : mock.profileCooldown()),
  profileDetect: (): Promise<LogHint> => (isTauri ? call("profile_detect") : mock.profileDetect()),

  inventoryCached: (): Promise<InventorySnapshot | null> => (isTauri ? call("inventory_cached") : mock.inventoryCached()),
  /** Whether the game's live log can be followed now. */
  inventoryHearing: (): Promise<Hearing> => (isTauri ? call("inventory_hearing") : mock.inventoryHearing()),
  /** The backend reads by itself, when the inventory arrives in the game, and tells each step here. */
  onInventory: (cb: (step: InventoryStep) => void, ready: () => void): (() => void) =>
    isTauri ? onEvent("inventory", cb, ready) : mock.onInventory(cb, ready),
  inventoryClear: (): Promise<void> => (isTauri ? call("inventory_clear") : mock.inventoryClear()),

  marketIndex: (): Promise<MarketIndex> => (isTauri ? call("market_index") : mock.marketIndex()),
  marketPrice: (slug: string): Promise<MarketPrice> =>
    isTauri ? call("market_price", { slug }) : mock.marketPrice(slug),
  marketCached: (): Promise<MarketPrice[]> => (isTauri ? call("market_cached") : mock.marketCached()),

  userdataLoad: (): Promise<unknown> => (isTauri ? call("userdata_load") : mock.userdataLoad()),
  userdataSave: (data: unknown): Promise<void> =>
    isTauri ? call("userdata_save", { data }) : mock.userdataSave(data),

  /** The main window's first screen is drawn: it comes forward and the splash closes. */
  appReady: (): Promise<void> => (isTauri ? call("app_ready") : Promise.resolve()),
  /** The version downloaded while the app ran and waiting to be installed, if any. */
  updateReady: (): Promise<string | null> => (isTauri ? call("update_ready") : mock.updateReady()),
  /** Installs the waiting update: the app ends and the installer opens the new version. */
  updateInstall: (): Promise<void> => (isTauri ? call("update_install") : mock.updateInstall()),
  /** Called with the version when one is downloaded while the app runs. Returns how to stop. */
  onUpdateReady: (cb: (version: string) => void): (() => void) => (isTauri ? onEvent("update-ready", cb) : () => {}),
};

const IMG_REMOTE = "https://raw.githubusercontent.com/wfcd/warframe-items/master/data/img/";

/** Item art: served from the app's disk cache in Tauri, straight from the dataset in a browser. */
export function imgUrl(name: string | null | undefined): string | undefined {
  if (!name) return undefined;
  return isTauri ? convertFileSrc(name, "wfimg") : `${IMG_REMOTE}${encodeURIComponent(name)}`;
}

export async function openExternal(url: string): Promise<void> {
  if (isTauri) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  } else {
    window.open(url, "_blank", "noopener");
  }
}
