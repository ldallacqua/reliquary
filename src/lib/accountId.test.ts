import { describe, expect, it } from "vitest";
import { accountIdInput, isAccountId, pickAccountId } from "./accountId";

// Made-up values only (AGENTS.md, rule 3).
const ID = "0123456789abcdef01234567";
const OTHER = "fedcba9876543210fedcba98";
const cookie = JSON.stringify({ user_id: ID, email: "orvane@example.com", name: "Orvane", other_id: OTHER });

describe("isAccountId", () => {
  it("takes 24 hexadecimal characters, in any case, with spaces around", () => {
    expect(isAccountId(ID)).toBe(true);
    expect(isAccountId(` ${ID.toUpperCase()} `)).toBe(true);
  });
  it("refuses anything else", () => {
    expect(isAccountId(ID.slice(1))).toBe(false);
    expect(isAccountId(`${ID}0`)).toBe(false);
    expect(isAccountId("0123456789abcdef0123456g")).toBe(false);
  });
});

describe("pickAccountId", () => {
  it("keeps an ID typed alone, lowercased", () => {
    expect(pickAccountId(ID.toUpperCase())).toBe(ID);
  });
  it("finds user_id in the user-info cookie, URL-encoded once or twice", () => {
    expect(pickAccountId(encodeURIComponent(cookie))).toBe(ID);
    expect(pickAccountId(encodeURIComponent(encodeURIComponent(cookie)))).toBe(ID);
  });
  it("finds it in the cookie as JSON, or in a whole copied cookie row", () => {
    expect(pickAccountId(cookie)).toBe(ID);
    expect(pickAccountId(`user-info\t${encodeURIComponent(cookie)}\t.warframe.com\t/`)).toBe(ID);
  });
  it("reads other spellings of the key", () => {
    expect(pickAccountId(`{"accountId":"${ID}"}`)).toBe(ID);
    expect(pickAccountId(`account_id=${ID}&x=${OTHER}`)).toBe(ID);
  });
  it("takes the only ID in a text without keys", () => {
    expect(pickAccountId(`my id is ${ID}.`)).toBe(ID);
  });
  it("gives up on several IDs that no key names, and on none", () => {
    expect(pickAccountId(`${OTHER} ${ID}`)).toBeNull();
    expect(pickAccountId("no id here")).toBeNull();
    expect(pickAccountId(`${ID}0`)).toBeNull();
  });
  it("survives broken URL encoding", () => {
    expect(pickAccountId(`%E0%A4%A user_id%3A${ID}`)).toBe(ID);
  });
});

describe("accountIdInput", () => {
  it("shows the ID alone when the paste holds one", () => {
    expect(accountIdInput(encodeURIComponent(cookie))).toBe(ID);
  });
  it("shows anything else without spaces, cut short", () => {
    expect(accountIdInput("abc 123")).toBe("abc123");
    expect(accountIdInput("x".repeat(500))).toHaveLength(64);
  });
});
