import { describe, expect, it } from "vitest";
import { maxMastery, mrThreshold, progressOf, rankFromXp, xpForRank } from "./mastery";
import type { Item } from "./types";

const item = (over: Partial<Item>): Item => ({
  id: "/Lotus/Test",
  name: "Test",
  category: "primary",
  kind: "Rifle",
  image: null,
  masteryReq: 0,
  maxRank: 30,
  prime: false,
  vaulted: false,
  bpCredits: null,
  marketPlat: null,
  buildCredits: null,
  buildSecs: null,
  released: null,
  wiki: null,
  components: [],
  ...over,
});

describe("affinity and ranks", () => {
  it("uses 500 x rank² for weapons and 1,000 x rank² for frames", () => {
    expect(xpForRank("primary", 30)).toBe(450_000);
    expect(xpForRank("warframe", 30)).toBe(900_000);
    expect(xpForRank("necramech", 40)).toBe(1_600_000);
  });

  it("caps the rank at the item's max", () => {
    expect(rankFromXp("primary", 10_000_000, 30)).toBe(30);
    expect(rankFromXp("primary", 449_999, 30)).toBe(29);
    expect(rankFromXp("primary", 0, 30)).toBe(0);
  });
});

describe("mastery values", () => {
  it("matches the wiki totals", () => {
    expect(maxMastery(item({ category: "primary" }))).toBe(3000);
    expect(maxMastery(item({ category: "primary", maxRank: 40 }))).toBe(4000);
    expect(maxMastery(item({ category: "warframe" }))).toBe(6000);
    expect(maxMastery(item({ category: "necramech", maxRank: 40 }))).toBe(8000);
  });

  it("reports state and remaining points", () => {
    const frame = item({ category: "warframe" });
    expect(progressOf(frame, 0).state).toBe("unranked");
    expect(progressOf(frame, 1000).state).toBe("leveling");
    expect(progressOf(frame, 1000).remaining).toBe(5800);
    expect(progressOf(frame, 900_000).state).toBe("mastered");
  });
});

describe("mastery rank thresholds", () => {
  it("follows 2,500 x n² then Legendary steps", () => {
    expect(mrThreshold(1)).toBe(2500);
    expect(mrThreshold(30)).toBe(2_250_000);
    expect(mrThreshold(31)).toBe(2_397_500);
    expect(mrThreshold(32)).toBe(2_545_000);
  });
});
