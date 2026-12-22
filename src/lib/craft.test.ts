import { describe, expect, it } from "vitest";
import { craftInfo, craftMap, obtainedFromInventory, ownedFromInventory, partState } from "./craft";
import { buildRows, defaultFilters, filterRows, noFilters } from "./foundry";
import { relicItems } from "./helper";
import type { Catalog, Component, InventorySnapshot, Item, Recipe } from "./types";

const component = (id: string, kind: Component["kind"], count = 1, over: Partial<Component> = {}): Component => ({
  id,
  name: id,
  image: null,
  count,
  kind,
  tradable: false,
  ducats: null,
  sources: [],
  ...over,
});
const item = (id: string, components: Component[], over: Partial<Item> = {}): Item =>
  ({
    id,
    name: id,
    category: "warframe",
    kind: "",
    masteryReq: 0,
    maxRank: 30,
    prime: false,
    vaulted: false,
    buildCredits: 25000,
    components,
    ...over,
  }) as Item;
const inventory = (items: Record<string, number>, over: Partial<InventorySnapshot> = {}): InventorySnapshot => ({
  readAt: 1,
  syncedAt: null,
  credits: 100_000,
  items,
  building: [],
  ...over,
});

const chassis: Recipe = {
  blueprint: "chassis-bp",
  credits: 15_000,
  secs: 43_200,
  makes: 1,
  ingredients: [{ id: "ferrite", name: "Ferrite", count: 1000 }],
};
const recipes = { chassis };
const frame = item("frame", [component("frame-bp", "blueprint"), component("chassis", "part"), component("argon", "resource", 2)]);
const all = { "frame-bp": 1, chassis: 1, argon: 2 };
const state = (inv: InventorySnapshot, it = frame, rank: number | null = null) => craftInfo(it, inv, recipes, rank).state;

describe("what an item needs", () => {
  it("is ready only with every part, resource and credit", () => {
    expect(state(inventory(all))).toBe("ready");
    expect(state(inventory(all, { credits: 24_999 }))).toBe("almost");
    expect(state(inventory({ ...all, argon: 1 }))).toBe("almost");
    expect(state(inventory({ ...all, argon: 1, chassis: 0 }))).toBe("missing");
  });

  it("keeps a missing blueprint apart from one thing short", () => {
    expect(state(inventory({ ...all, "frame-bp": 0 }))).toBe("blueprint");
    expect(state(inventory({}))).toBe("missing");
  });

  it("counts how many are short", () => {
    const { missing } = craftInfo(frame, inventory({ ...all, argon: 1 }), recipes, null);
    expect(missing).toMatchObject([{ kind: "component", have: 1, need: 2 }]);
  });

  it("holds a rank against the item only when the rank is known", () => {
    const high = { ...frame, masteryReq: 8 };
    expect(state(inventory(all), high)).toBe("ready");
    expect(state(inventory(all), high, 8)).toBe("ready");
    expect(craftInfo(high, inventory(all), recipes, 7)).toMatchObject({ state: "almost", missing: [{ kind: "rank", have: 7, need: 8 }] });
  });

  it("sees what is being built, what is built, and what never is", () => {
    expect(state(inventory({}, { building: ["frame-bp"] }))).toBe("building");
    expect(craftInfo(frame, inventory({ frame: 1 }), recipes, null).inArsenal).toBe(true);
    expect(craftInfo(item("bought", []), inventory({ bought: 1 }), recipes, null)).toMatchObject({ state: "none", inArsenal: true });
  });
});

describe("parts that are built", () => {
  it("tells how close a part is", () => {
    expect(partState(undefined, inventory({}))).toBe("none");
    expect(partState(chassis, inventory({ ferrite: 5000 }))).toBe("none");
    expect(partState(chassis, inventory({ "chassis-bp": 1, ferrite: 999 }))).toBe("blueprint");
    expect(partState(chassis, inventory({ "chassis-bp": 1, ferrite: 1000 }, { credits: 14_999 }))).toBe("blueprint");
    expect(partState(chassis, inventory({ "chassis-bp": 1, ferrite: 1000 }))).toBe("buildable");
    expect(partState(chassis, inventory({}, { building: ["chassis-bp"] }))).toBe("building");
  });

  it("counts a part as had only once built, and as found with its blueprint", () => {
    const catalog: Catalog = { version: 2, builtAt: 0, items: [frame], recipes };
    const inv = inventory({ "frame-bp": 3, "chassis-bp": 1, argon: 9 });
    expect(ownedFromInventory(catalog, inv)).toEqual({ frame: { "frame-bp": 1 } });
    expect(obtainedFromInventory(catalog, inv)).toEqual({ frame: { "frame-bp": 1, chassis: 1 } });
    expect(obtainedFromInventory(catalog, inventory({}, { building: ["chassis-bp"] }))).toEqual({ frame: { chassis: 1 } });
  });

  it("stops suggesting relics for a part whose blueprint is there", () => {
    const relic = [{ name: "Axi A1", chance: 11, rarity: "Uncommon", relic: true, vaulted: false }] as Component["sources"];
    const prime = item("prime", [component("frame-bp", "blueprint", 1, { sources: relic }), component("chassis", "part", 1, { sources: relic })], { prime: true });
    const catalog: Catalog = { version: 2, builtAt: 0, items: [prime], recipes };
    const missing = (items: Record<string, number>) =>
      relicItems({ catalog, profile: null, owned: obtainedFromInventory(catalog, inventory(items)) }).flatMap((s) =>
        (s.parts ?? []).filter((p) => !p.owned).map((p) => p.component.id),
      );
    expect(missing({})).toEqual(["frame-bp", "chassis"]);
    expect(missing({ "chassis-bp": 1 })).toEqual(["frame-bp"]);
  });
});

describe("the Foundry with an inventory", () => {
  const short = item("short", [component("short-bp", "blueprint"), component("argon", "resource", 5)]);
  const far = item("far", [component("far-bp", "blueprint"), component("x", "part"), component("y", "part")]);
  const catalog: Catalog = { version: 2, builtAt: 0, items: [frame, short, far], recipes };
  const rows = (items: Record<string, number>, xp = new Map<string, number>()) => {
    const inv = inventory(items);
    return buildRows(catalog.items, xp, ownedFromInventory(catalog, inv), [], craftMap(catalog, inv, null));
  };
  const names = (r: ReturnType<typeof rows>, f: object) =>
    filterRows(r, { ...defaultFilters, ...f }, true).map((x) => x.item.id);

  it("filters what can be built, what is one thing short, or both", () => {
    const r = rows({ ...all, "short-bp": 1 });
    expect(names(r, { buildable: true })).toEqual(["frame"]);
    expect(names(r, { almost: true })).toEqual(["short"]);
    expect(names(r, { buildable: true, almost: true })).toEqual(["frame", "short"]);
    expect(names(r, { buildable: true, almost: true, ...noFilters })).toHaveLength(3);
  });

  it("calls an item ready only if it isn't built or ranked yet", () => {
    const ready = (items: Record<string, number>, xp?: Map<string, number>) => rows(items, xp).find((r) => r.item.id === "frame")!.ready;
    expect(ready(all)).toBe(true);
    expect(ready({ ...all, frame: 1 })).toBe(false);
    expect(ready(all, new Map([["frame", 900_000]]))).toBe(false);
    // Every part, but not the resource: the marks alone would have called it ready.
    expect(ready({ ...all, argon: 0 })).toBe(false);
  });
});
