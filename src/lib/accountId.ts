// The player's account ID: 24 hexadecimal characters. Warframe shows it nowhere on screen; the
// player copies it from the `user-info` cookie on warframe.com, whose value is URL-encoded JSON
// holding "user_id" (and other fields, such as an email address). The field takes whatever is
// pasted and keeps only the ID: the rest is never stored.

const ID = /^[0-9a-f]{24}$/i;
/** The ID next to a key that names it, quoted or not: "user_id":"…", accountId=…, user_id: … */
const KEYED = /(?:user_?id|account_?id)["']?\s*[:=]\s*["']?([0-9a-f]{24})(?![0-9a-f])/i;
/** Any 24-hexadecimal run that isn't part of a longer one. */
const LOOSE = /(?<![0-9a-f])[0-9a-f]{24}(?![0-9a-f])/gi;

export const isAccountId = (s: string): boolean => ID.test(s.trim());

/** Undoes URL encoding, as often as it was applied (a cookie value may be encoded twice). */
function decoded(text: string): string {
  let out = text;
  for (let i = 0; i < 3 && /%[0-9a-f]{2}/i.test(out); i++) {
    try {
      out = decodeURIComponent(out.replace(/\+/g, " "));
    } catch {
      // A broken sequence somewhere: decode the plain ASCII escapes (quotes, colons) one by one.
      const next = out.replace(/%([0-7][0-9a-f])/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
      if (next === out) break;
      out = next;
    }
  }
  return out;
}

/**
 * The account ID in a pasted text, lowercased: the text itself, the ID named by a key (user_id,
 * accountId), or the only 24-hexadecimal run in it. Null when there is none, or when several are
 * there and no key says which.
 */
export function pickAccountId(text: string): string | null {
  const trimmed = text.trim();
  if (ID.test(trimmed)) return trimmed.toLowerCase();
  const plain = decoded(trimmed);
  const keyed = KEYED.exec(plain);
  if (keyed?.[1]) return keyed[1].toLowerCase();
  const found = [...new Set((plain.match(LOOSE) ?? []).map((s) => s.toLowerCase()))];
  return found.length === 1 ? (found[0] ?? null) : null;
}

/**
 * What an account ID field shows after a change: the ID alone when the text holds one, or else the
 * text without spaces, kept short, so the field can say it isn't an ID.
 */
export const accountIdInput = (text: string): string => pickAccountId(text) ?? text.replace(/\s/g, "").slice(0, 64);
