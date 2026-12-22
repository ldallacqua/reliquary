import { describe, expect, it } from "vitest";
import { inventoryNote } from "./inventory";
import type { ErrorCode } from "./types";

const failed = (code: ErrorCode) => ({ status: "error" as const, error: { code, message: "" } });
const fine = { status: "idle" as const, error: null };

describe("inventoryNote", () => {
  it("waits for the game until there is a reading", () => {
    expect(inventoryNote({ hearing: "listening", ...fine }, false).kind).toBe("waiting");
    expect(inventoryNote({ hearing: "listening", ...fine }, true).kind).toBe("read");
  });
  it("says another program holds the log, even with an inventory saved", () => {
    expect(inventoryNote({ hearing: "taken", ...fine }, true).body).toBe("inv.taken");
    expect(inventoryNote({ hearing: "taken", ...failed("inventory-missing") }, true).body).toBe("inv.taken");
  });
  it("puts a refusal before everything else", () => {
    expect(inventoryNote({ hearing: "taken", ...failed("game-denied") }, true).body).toBe("inv.err.game-denied");
    expect(inventoryNote({ hearing: "off", ...failed("game-denied") }, true).body).toBe("inv.err.game-denied");
  });
  it("has words for an error it doesn't know", () => {
    expect(inventoryNote({ hearing: "listening", ...failed("io") }, true).body).toBe("inv.err.other");
  });
});
