// What the player can build, from the inventory read from the game. Pure.

import { isBuildPart } from "./helper";
import type { OwnedMap } from "./store";
import type { Catalog, Component, InventorySnapshot, Item, Recipe } from "./types";

/** Something an item still needs. */
export interface Shortfall {
  kind: "component" | "credits" | "rank";
  /** Only for a component. */
  component?: Component;
  have: number;
  need: number;
}

/**
 * - `building`: in the game's Foundry now.
 * - `ready`: everything is there.
 * - `almost`: the blueprint is there and one thing is short.
 * - `blueprint`: everything is there but the blueprint. Kept apart from `almost`, because it is true
 *   of any simple weapon once the resources pile up, and would bury the ones really close.
 * - `missing`: more than that.
 * - `none`: the item isn't built, it is bought or earned whole.
 */
export type CraftState = "building" | "ready" | "almost" | "blueprint" | "missing" | "none";

/** How close a missing part is: being built, buildable now, or with only its blueprint there. */
export type PartState = "building" | "buildable" | "blueprint" | "none";

export interface CraftInfo {
  state: CraftState;
  missing: Shortfall[];
  /** The missing parts that are themselves built, by id. `none` ones are left out. */
  parts: Record<string, PartState>;
  /** Already built and in the player's arsenal. */
  inArsenal: boolean;
}

export function amount(inventory: InventorySnapshot, id: string): number {
  return inventory.items[id] ?? 0;
}

export function partState(recipe: Recipe | undefined, inventory: InventorySnapshot): PartState {
  if (!recipe) return "none";
  if (inventory.building.includes(recipe.blueprint)) return "building";
  if (amount(inventory, recipe.blueprint) === 0) return "none";
  const enough =
    inventory.credits >= recipe.credits && recipe.ingredients.every((i) => amount(inventory, i.id) >= i.count);
  return enough ? "buildable" : "blueprint";
}

/** Whether an item can be built now, and what it still needs. An unknown rank is not held against it. */
export function craftInfo(
  item: Item,
  inventory: InventorySnapshot,
  recipes: Catalog["recipes"],
  masteryRank: number | null,
): CraftInfo {
  const inArsenal = amount(inventory, item.id) > 0;
  if (item.components.length === 0) return { state: "none", missing: [], parts: {}, inArsenal };

  const blueprint = item.components.find((c) => c.kind === "blueprint");
  const missing: Shortfall[] = [];
  const parts: Record<string, PartState> = {};
  for (const component of item.components) {
    const have = amount(inventory, component.id);
    if (have >= component.count) continue;
    missing.push({ kind: "component", component, have, need: component.count });
    const state = partState(recipes[component.id], inventory);
    if (state !== "none") parts[component.id] = state;
  }
  if (item.buildCredits && inventory.credits < item.buildCredits)
    missing.push({ kind: "credits", have: inventory.credits, need: item.buildCredits });
  if (masteryRank != null && masteryRank < item.masteryReq)
    missing.push({ kind: "rank", have: masteryRank, need: item.masteryReq });

  const only = missing.length === 1 ? missing[0]! : null;
  let state: CraftState = "missing";
  if (blueprint && inventory.building.includes(blueprint.id)) state = "building";
  else if (missing.length === 0) state = "ready";
  else if (only) state = blueprint && only.component === blueprint ? "blueprint" : "almost";
  return { state, missing, parts, inArsenal };
}

export function craftMap(catalog: Catalog, inventory: InventorySnapshot, masteryRank: number | null): Map<string, CraftInfo> {
  return new Map(catalog.items.map((item) => [item.id, craftInfo(item, inventory, catalog.recipes ?? {}, masteryRank)]));
}

/** The parts of every item that are in the inventory, in the shape of the player's own marks. */
export function ownedFromInventory(catalog: Catalog, inventory: InventorySnapshot): OwnedMap {
  return partsMap(catalog, (c) => amount(inventory, c.id));
}

/**
 * The parts nobody has to look for any more: the ones in the inventory, being built, or with their
 * blueprint there. A relic drops a prime Warframe part as a blueprint, so having it is enough to
 * stop opening relics or buying it.
 */
export function obtainedFromInventory(catalog: Catalog, inventory: InventorySnapshot): OwnedMap {
  return partsMap(catalog, (c) => {
    const recipe = catalog.recipes?.[c.id];
    const pending = recipe
      ? amount(inventory, recipe.blueprint) + inventory.building.filter((b) => b === recipe.blueprint).length
      : 0;
    return amount(inventory, c.id) + pending * (recipe?.makes ?? 1);
  });
}

function partsMap(catalog: Catalog, count: (c: Component) => number): OwnedMap {
  const map: OwnedMap = {};
  for (const item of catalog.items) {
    for (const c of item.components) {
      const have = isBuildPart(c) ? Math.min(c.count, count(c)) : 0;
      if (have > 0) (map[item.id] ??= {})[c.id] = have;
    }
  }
  return map;
}
