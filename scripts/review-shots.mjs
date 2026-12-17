// Screenshots every screen state at three window sizes in both languages, for UI review.
// Usage: start `pnpm dev`, then `node scripts/review-shots.mjs [outDir] [filter]`.
// Scenarios come from src/lib/mock.ts (?scenario=) and the app's ?view= / ?lang= / ?open= params.
// The installer's window (installer/ui/index.html) has its own screens, at its own sizes and at
// 150% scale: `node scripts/review-shots.mjs review/shots installer`.

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const BASE = process.env.REVIEW_URL ?? "http://localhost:1430/";
const out = process.argv[2] ?? "review/shots";
const filter = process.argv[3] ?? "";

const sizes = [
  [1280, 800],
  [1600, 900],
  [1920, 1080],
];
const langs = ["en", "pt-BR"];

/** Opens "Where do I find it?" under the account ID field and brings it into view. */
async function openHowTo(page) {
  await page.locator(".howto summary").first().click();
  await page.locator(".howto .btn").first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
}
const scenarios = [
  { name: "foundry", q: "view=foundry" },
  { name: "foundry-midgame", q: "view=foundry&scenario=midgame" },
  { name: "foundry-compact", q: "view=foundry&scenario=midgame", density: "compact" },
  { name: "foundry-drawer", q: "view=foundry&open=Caliban%20Prime" },
  { name: "foundry-drawer-mastered", q: "view=foundry&open=Ash%20Prime" },
  { name: "foundry-empty-search", q: "view=foundry&search=zzzz" },
  { name: "foundry-no-profile", q: "scenario=skipped" },
  { name: "mastery-easy", q: "view=mastery&strategy=easy&scenario=midgame" },
  { name: "mastery-relics", q: "view=mastery&strategy=relics&scenario=midgame" },
  { name: "mastery-platinum", q: "view=mastery&strategy=platinum&scenario=midgame", wait: 6000 },
  { name: "mastery-no-profile", q: "view=mastery&scenario=skipped" },
  { name: "onboarding", q: "scenario=fresh" },
  { name: "onboarding-no-log", q: "scenario=empty-log" },
  { name: "onboarding-howto", q: "scenario=fresh", before: openHowTo },
  { name: "sync-error", q: "scenario=sync-error&view=mastery", wait: 3500 },
  { name: "catalog-error", q: "scenario=catalog-error" },
  { name: "loading", q: "scenario=loading" },
  { name: "all-mastered", q: "scenario=all-mastered&view=mastery", wait: 2600 },
  { name: "settings", q: "settings=1" },
  { name: "settings-howto", q: "settings=1", before: openHowTo },
  ...[
    ["installer-new", "state=new"],
    ["installer-new-bad-folder", "state=new&bad=1"],
    ["installer-update", "state=update"],
    ["installer-same", "state=same"],
    ["installer-newer", "state=newer"],
    ["installer-progress", "state=new&view=progress&p=0.47"],
    ["installer-progress-update-held", "state=update&view=progress&p=0.8&busy=1"],
    ["installer-done", "state=new&view=done"],
    ["installer-done-reopened", "state=update&view=done&reopened=1"],
    ["installer-error", "state=new&view=error"],
    ["installer-uninstall", "mode=uninstall"],
    ["installer-uninstalling", "mode=uninstall&view=progress"],
    ["installer-removed", "mode=uninstall&view=removed"],
    ["installer-removed-deleted-leftover", "mode=uninstall&view=removed&kept=0&leftover=1"],
    ["installer-auto", "mode=auto&view=progress&p=0.62", [320, 360]],
    ["installer-auto-failed", "mode=auto&view=error", [320, 360]],
  ].map(([name, q, size]) => ({ name, q, page: "installer/ui/index.html", sizes: [size ?? [560, 640]], scale: 1.5, wait: 1500 })),
];

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.REVIEW_BROWSER ?? "msedge" });
let n = 0;
for (const s of scenarios.filter((s) => s.name.includes(filter))) {
  for (const lang of langs) {
    for (const [w, h] of s.sizes ?? sizes) {
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: s.scale ?? 1 });
      if (s.density) {
        await page.addInitScript((d) => {
          const raw = localStorage.getItem("reliquary.user");
          if (!raw) localStorage.setItem("reliquary.user", JSON.stringify({ version: 1, accountId: "5a1b2c3d4e5f60718293a4b5", onboarded: true, density: d }));
        }, s.density);
      }
      await page.goto(`${BASE}${s.page ?? ""}?${s.q}&lang=${lang}`, { waitUntil: "networkidle" }).catch(() => {});
      await page.waitForTimeout(s.wait ?? (s.name === "loading" ? 600 : 1800));
      if (s.before) await s.before(page);
      const file = join(out, `${s.name}.${lang}.${w}x${h}.png`);
      await page.screenshot({ path: file });
      await page.close();
      n++;
    }
  }
}
await browser.close();
console.log(`${n} screenshots -> ${out}`);
