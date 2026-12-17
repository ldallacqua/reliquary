// Browser-preview backend. Real catalog (mock/catalog.json, built by `pnpm mock:catalog`), a
// public sample profile (mock/profile.json) and deterministic fake prices.
//
// Pick a state with ?scenario=… in the URL:
//   synced (default) | fresh (first run, no profile) | sync-error | catalog-error | loading
//   | all-mastered | empty-log | skipped (setup skipped, no profile) | midgame (an MR 18 player, so every strategy has a long list)

import type {
  Catalog,
  CmdError,
  LogHint,
  MarketIndex,
  MarketPrice,
  Platform,
  ProfileSnapshot,
} from "./types";

type Scenario =
  | "synced"
  | "midgame"
  | "fresh"
  | "sync-error"
  | "catalog-error"
  | "loading"
  | "all-mastered"
  | "empty-log"
  | "skipped";

export const scenario: Scenario = (() => {
  if (typeof location === "undefined") return "synced";
  const s = new URLSearchParams(location.search).get("scenario");
  return (s as Scenario) || "synced";
})();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const never = () => new Promise<never>(() => {});
const fail = (code: CmdError["code"], message: string, retryAfterSecs?: number): never => {
  throw { code, message, retryAfterSecs } satisfies CmdError;
};

let catalogPromise: Promise<Catalog> | null = null;
function loadCatalog(): Promise<Catalog> {
  catalogPromise ??= fetch("/mock/catalog.json").then((r) => {
    if (!r.ok) throw { code: "data", message: "mock/catalog.json missing: run pnpm mock:catalog" };
    return r.json() as Promise<Catalog>;
  });
  return catalogPromise;
}

export async function catalogCached(): Promise<Catalog | null> {
  if (scenario === "loading") return never();
  if (scenario === "catalog-error") return null;
  return loadCatalog();
}

export async function catalogRefresh(): Promise<Catalog> {
  if (scenario === "loading") return never();
  if (scenario === "catalog-error") {
    await sleep(600);
    return fail("network", "raw.githubusercontent.com: connection timed out");
  }
  await sleep(300);
  return loadCatalog();
}

async function sampleProfile(): Promise<ProfileSnapshot> {
  const p = (await fetch("/mock/profile.json").then((r) => r.json())) as ProfileSnapshot;
  if (scenario === "all-mastered") {
    const catalog = await loadCatalog();
    p.xp = catalog.items.map((i) => ({ id: i.id, xp: 10_000_000 }));
  }
  if (scenario === "midgame") {
    // Deterministically keep about half the items, a fifth of them part-way leveled.
    p.xp = p.xp
      .filter((e) => hash(e.id) % 10 < 6)
      .map((e) => (hash(e.id) % 10 === 5 ? { ...e, xp: Math.round(e.xp * 0.3) } : e));
    p.displayName = "Nyxveil";
    p.masteryRank = 18;
    p.intrinsicRanks = 22;
  }
  return { ...p, fetchedAt: Date.now() - 4 * 60_000 };
}

export async function profileCached(): Promise<ProfileSnapshot | null> {
  if (scenario === "fresh" || scenario === "empty-log" || scenario === "loading" || scenario === "skipped") return null;
  if (scenario === "sync-error") return { ...(await sampleProfile()), fetchedAt: Date.now() - 3 * 86_400_000 };
  return sampleProfile();
}

export async function profileSync(accountId: string, _platform: Platform): Promise<ProfileSnapshot> {
  await sleep(1400);
  if (!/^[0-9a-f]{24}$/i.test(accountId)) return fail("invalid-id", "bad id");
  if (scenario === "sync-error") return fail("empty", "DE returned an empty profile", 900);
  return { ...(await sampleProfile()), fetchedAt: Date.now() };
}

export async function profileImport(raw: string): Promise<ProfileSnapshot> {
  await sleep(500);
  if (!raw.includes("Results")) return fail("bad-profile", "this is not the profile JSON");
  return { ...(await sampleProfile()), fetchedAt: Date.now(), source: "import" };
}

export async function profileCooldown(): Promise<number | null> {
  return null;
}

export async function profileDetect(): Promise<LogHint> {
  if (scenario === "empty-log") return { logFound: false, displayName: null, accountId: null };
  return { logFound: true, displayName: "Orvane", accountId: null };
}

export async function marketIndex(): Promise<MarketIndex> {
  const catalog = await loadCatalog();
  const slug = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const entries = catalog.items
    .filter((i) => i.prime)
    .flatMap((i) => [
      { slug: `${slug(i.name)}_set`, name: `${i.name} Set`, set: true },
      ...i.components
        .filter((c) => c.tradable && (c.kind === "blueprint" || c.kind === "part"))
        .map((c) => {
          const name = c.kind === "blueprint" ? `${i.name} Blueprint` : `${i.name} ${c.name}`;
          return { slug: slug(name), name, set: false };
        }),
    ]);
  return { fetchedAt: Date.now(), entries };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Math.abs(h);
}

export async function marketPrice(slug: string): Promise<MarketPrice> {
  await sleep(250 + (hash(slug) % 500));
  const sell = 12 + (hash(slug) % 180);
  return { slug, sell, buy: Math.max(5, sell - 8), fetchedAt: Date.now() };
}

export async function marketCached(): Promise<MarketPrice[]> {
  return [];
}

const USER_KEY = "reliquary.user";

export async function userdataLoad(): Promise<unknown> {
  if (scenario === "fresh" || scenario === "empty-log") return null;
  if (scenario === "skipped") return { version: 1, accountId: null, platform: "pc", onboarded: true };
  const raw = localStorage.getItem(USER_KEY);
  if (raw) return JSON.parse(raw);
  // A believable returning user for screenshots: a few parts marked, one item ready to build.
  const catalog = await loadCatalog();
  const owned: Record<string, Record<string, number>> = {};
  const favorites: string[] = [];
  const mark = (name: string, parts: number) => {
    const item = catalog.items.find((i) => i.name === name);
    if (!item) return;
    const build = item.components.filter((c) => c.kind === "blueprint" || c.kind === "part");
    owned[item.id] = Object.fromEntries(build.slice(0, parts).map((c) => [c.id, c.count]));
  };
  mark("Afentis Prime", 4);
  mark("Acceltra Prime", 2);
  mark("Akarius Prime", 1);
  mark("Caliban Prime", 3);
  mark("Dual Zoren Prime", 2);
  for (const n of ["Acceltra Prime", "Caliban Prime"]) {
    const id = catalog.items.find((i) => i.name === n)?.id;
    if (id) favorites.push(id);
  }
  return {
    version: 1,
    accountId: "5a1b2c3d4e5f60718293a4b5",
    platform: "pc",
    owned,
    favorites,
    onboarded: true,
  };
}

export async function userdataSave(data: unknown): Promise<void> {
  if (scenario === "fresh" || scenario === "empty-log") return;
  localStorage.setItem(USER_KEY, JSON.stringify(data));
}

/** `?update=0.9.0` previews an update waiting in the title bar. */
export async function updateReady(): Promise<string | null> {
  return new URLSearchParams(location.search).get("update");
}

export async function updateInstall(): Promise<void> {
  await sleep(900);
  return fail("internal", "The browser preview installs nothing.");
}
