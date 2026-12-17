// Typed calls into the Rust backend. Outside Tauri (plain `pnpm dev` in a browser) the same
// API is served by ./mock.ts, so every screen and state can be previewed and screenshotted.

import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import * as mock from "./mock";
import type {
  Catalog,
  CmdError,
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

  marketIndex: (): Promise<MarketIndex> => (isTauri ? call("market_index") : mock.marketIndex()),
  marketPrice: (slug: string): Promise<MarketPrice> =>
    isTauri ? call("market_price", { slug }) : mock.marketPrice(slug),
  marketCached: (): Promise<MarketPrice[]> => (isTauri ? call("market_cached") : mock.marketCached()),

  userdataLoad: (): Promise<unknown> => (isTauri ? call("userdata_load") : mock.userdataLoad()),
  userdataSave: (data: unknown): Promise<void> =>
    isTauri ? call("userdata_save", { data }) : mock.userdataSave(data),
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
