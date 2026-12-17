#!/usr/bin/env node
// `pnpm release`: builds, signs and publishes the version in src-tauri/tauri.conf.json as a GitHub
// release, which every installed Reliquary picks up (docs/desktop.md, "Making a release").
//
//   pnpm release                     publish, with the commits since the last release as notes
//   pnpm release --notes "..."       publish with these notes (shown nowhere in the app yet)
//   pnpm release --dry-run           every check and the signed build, without publishing
//
// It refuses unless: on main, nothing uncommitted, main is what GitHub has, the three version
// fields agree, and that version is newer than every release. The signing key is read from
// TAURI_SIGNING_PRIVATE_KEY_PATH (or TAURI_SIGNING_PRIVATE_KEY) in the environment or .env.local,
// else from ~/.tauri/reliquary.key. It is never printed.
//
// The installer is Reliquary's own (installer/, built by scripts/build-installer.mjs); the same
// file installs from the release page and updates installed apps, signed here for the updater.

import { execFileSync, spawnSync } from "node:child_process";
import { createHash, createPublicKey, verify } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildInstaller } from "./build-installer.mjs";

const REPO = "ldallacqua/reliquary";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const notesArg = args.includes("--notes") ? args[args.indexOf("--notes") + 1] : undefined;

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}
function step(message) {
  console.log(`• ${message}`);
}
/** Runs git or gh (real executables, so no shell and no quoting) and returns the output. */
function run(cmd, cmdArgs) {
  return execFileSync(cmd, cmdArgs, { cwd: root, encoding: "utf8" }).trim();
}
function tryRun(cmd, cmdArgs) {
  const r = spawnSync(cmd, cmdArgs, { cwd: root, encoding: "utf8" });
  return { ok: r.status === 0, out: (r.stdout ?? "").trim() };
}
/** Runs pnpm, which is a .cmd on Windows and needs the shell; its arguments have no spaces. */
function pnpm(pnpmArgs, env = process.env) {
  return spawnSync(`pnpm ${pnpmArgs.join(" ")}`, { cwd: root, stdio: "inherit", shell: true, env }).status === 0;
}
function newer(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
}

// ---- 1. The version ----
const conf = JSON.parse(readFileSync(join(root, "src-tauri/tauri.conf.json"), "utf8"));
const version = conf.version;
const pkgVersion = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
const cargoVersion = /^version\s*=\s*"([^"]+)"/m.exec(readFileSync(join(root, "src-tauri/Cargo.toml"), "utf8"))?.[1];
if (!/^\d+\.\d+\.\d+$/.test(version)) fail(`tauri.conf.json's version "${version}" is not MAJOR.MINOR.PATCH.`);
if (pkgVersion !== version || cargoVersion !== version) {
  fail(`The versions disagree: tauri.conf.json ${version}, package.json ${pkgVersion}, Cargo.toml ${cargoVersion}.`);
}
const tag = `v${version}`;
step(`Reliquary ${version}`);

// ---- 2. The repository ----
const branch = run("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
if (branch !== "main") fail(`Releases are made from main, and this is ${branch}.`);
if (run("git", ["status", "--porcelain"])) fail("There are uncommitted changes. Commit or put them aside first.");
run("git", ["fetch", "--quiet", "origin", "main", "--tags"]);
const head = run("git", ["rev-parse", "HEAD"]);
const remote = run("git", ["rev-parse", "origin/main"]);
if (head !== remote) fail("main is not what GitHub has. Push or pull first.");
step(`main is clean and matches GitHub (${head.slice(0, 7)})`);

// ---- 3. Not released before, and newer than every release ----
if (tryRun("gh", ["release", "view", tag, "--repo", REPO]).ok) {
  fail(`${tag} is released already. Installed apps may have it: raise the version instead of replacing it.`);
}
const latest = tryRun("gh", ["release", "view", "--repo", REPO, "--json", "tagName", "--jq", ".tagName"]);
const latestVersion = latest.ok && latest.out ? latest.out.replace(/^v/, "") : null;
if (latestVersion && !newer(version, latestVersion)) {
  fail(`${version} is not newer than the latest release (${latestVersion}); installed apps would ignore it.`);
}
step(latestVersion ? `newer than the latest release, ${latestVersion}` : "the first release");

// ---- 4. The signing key ----
function envLocal() {
  const file = join(root, ".env.local");
  if (!existsSync(file)) return {};
  const vars = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) vars[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return vars;
}
const local = envLocal();
const pick = (name) => process.env[name] ?? local[name];
let key = pick("TAURI_SIGNING_PRIVATE_KEY");
if (!key) {
  const keyPath = pick("TAURI_SIGNING_PRIVATE_KEY_PATH") ?? join(homedir(), ".tauri", "reliquary.key");
  if (!existsSync(keyPath)) fail(`No signing key: not in the environment, .env.local, or at ${keyPath}. See docs/desktop.md.`);
  key = readFileSync(keyPath, "utf8").trim();
}
const password = pick("TAURI_SIGNING_PRIVATE_KEY_PASSWORD") ?? "";
step("signing key found");

// ---- 5. Checks, then the signed build ----
step("pnpm check");
if (!pnpm(["check"])) fail("pnpm check failed.");
let built;
try {
  built = buildInstaller({ log: step });
} catch (e) {
  fail(e.message);
}
const { name: installerName, path: installer } = built;
step("signing the installer for the updater");
// The key goes through the environment, never the command line; the CLI binds the version into
// the signature's trusted comment, as `tauri build` does. stdout (the signature) isn't needed.
const signEnv = { ...process.env, TAURI_SIGNING_PRIVATE_KEY: key, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: password };
delete signEnv.TAURI_SIGNING_PRIVATE_KEY_PATH; // the key itself is given; the CLI refuses both
const signed = spawnSync(process.execPath, [join(root, "node_modules", "@tauri-apps", "cli", "tauri.js"), "signer", "sign", "--app-version", version, installer], {
  cwd: root,
  stdio: ["ignore", "ignore", "inherit"],
  env: signEnv,
  timeout: 120_000, // never left waiting on a password prompt
});
const sigFile = `${installer}.sig`;
if (signed.status !== 0 || !existsSync(sigFile)) fail("Signing the installer failed.");

// ---- 6. The signature: made by the key whose public half the app trusts ----
const signature = readFileSync(sigFile, "utf8").trim();
function checkSignature() {
  const pub = Buffer.from(conf.plugins.updater.pubkey, "base64").toString("utf8").split("\n")[1];
  const pubBytes = Buffer.from(pub, "base64");
  const [, sigLine, trusted, globalLine] = Buffer.from(signature, "base64").toString("utf8").split("\n");
  const sigBytes = Buffer.from(sigLine, "base64");
  if (!pubBytes.subarray(2, 10).equals(sigBytes.subarray(2, 10))) {
    fail("The installer was signed with another key than the one in tauri.conf.json.");
  }
  const publicKey = createPublicKey({
    key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), pubBytes.subarray(10, 42)]),
    format: "der",
    type: "spki",
  });
  const algorithm = sigBytes.subarray(0, 2).toString("latin1");
  const file = readFileSync(installer);
  const message = algorithm === "ED" ? createHash("blake2b512").update(file).digest() : file;
  if (!verify(null, message, publicKey, sigBytes.subarray(10, 74))) fail("The installer's signature does not verify.");
  const comment = trusted.replace(/^trusted comment: /, "");
  if (!verify(null, Buffer.concat([sigBytes.subarray(10, 74), Buffer.from(comment)]), publicKey, Buffer.from(globalLine, "base64"))) {
    fail("The signature's trusted comment does not verify.");
  }
  if (!comment.includes(`file:${installerName}`) || !comment.includes(`version:${version}`)) {
    fail(`The signature names another file or version: ${comment}`);
  }
}
checkSignature();
step("signature verified against the app's public key");

// ---- 7. latest.json, which installed apps read ----
const prev = latestVersion ? `v${latestVersion}` : null;
const notes =
  notesArg ??
  (run("git", ["log", "--no-merges", "--pretty=format:- %s", ...(prev && tryRun("git", ["rev-parse", prev]).ok ? [`${prev}..HEAD`] : [])]) ||
    `Reliquary ${version}`);
const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  platforms: {
    "windows-x86_64": {
      signature,
      url: `https://github.com/${REPO}/releases/download/${tag}/${installerName}`,
    },
  },
};
const out = join(root, "release", tag);
mkdirSync(out, { recursive: true });
copyFileSync(installer, join(out, installerName));
copyFileSync(sigFile, join(out, `${installerName}.sig`));
writeFileSync(join(out, "latest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
writeFileSync(join(out, "notes.md"), `${notes}\n`);
step(`release/${tag}/ holds the installer, its signature and latest.json`);

if (dryRun) {
  console.log(`\n✓ Dry run: ${tag} is ready, and nothing was published.\n`);
  process.exit(0);
}

// ---- 8. Publish ----
step(`publishing ${tag} on GitHub`);
const published = spawnSync(
  "gh",
  [
    "release", "create", tag,
    join(out, installerName), join(out, `${installerName}.sig`), join(out, "latest.json"),
    "--repo", REPO, "--target", head, "--title", `Reliquary ${version}`, "--notes-file", join(out, "notes.md"),
  ],
  { cwd: root, stdio: "inherit" },
);
if (published.status !== 0) fail("gh release create failed; nothing was published, or check the release page.");
run("git", ["fetch", "--quiet", "--tags", "origin"]);
console.log(`\n✓ ${tag} is published: https://github.com/${REPO}/releases/tag/${tag}`);
console.log("  Installed apps install it at their next start, or offer it within the hour.\n");
