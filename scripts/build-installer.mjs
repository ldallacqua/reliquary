#!/usr/bin/env node
// `pnpm app:build`: the app in release, then Reliquary's own installer around it (installer/,
// docs/desktop.md "The installer"). Leaves release/Reliquary_<version>_x64-setup.exe, unsigned for
// updates: `pnpm release` builds through here and signs the result.
//
// The app is built without Tauri's bundler (`--no-bundle`): the installer is ours, and the
// updater, finding no bundle type in the exe, takes the `windows-x86_64` entry of latest.json.

import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function run(what, cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: root, stdio: "inherit", ...opts });
  if (r.status !== 0) throw new Error(`${what} failed.`);
}

/** Builds the app and the installer. Returns where the installer is. */
export function buildInstaller({ log = (m) => console.log(`• ${m}`) } = {}) {
  const version = JSON.parse(readFileSync(join(root, "src-tauri/tauri.conf.json"), "utf8")).version;
  const target = process.env.CARGO_TARGET_DIR ? resolve(process.env.CARGO_TARGET_DIR) : null;

  log(`the app ${version}, in release`);
  // pnpm is a .cmd on Windows and needs the shell: one command line, with no spaces to quote.
  run("The app's build", "pnpm tauri build --no-bundle", [], { shell: true });
  const app = join(target ?? join(root, "src-tauri", "target"), "release", "reliquary.exe");
  if (!existsSync(app)) throw new Error(`The build left no ${app}.`);

  log("the installer, with the app inside");
  run("The installer's build", "cargo", ["build", "--release", "--locked", "--manifest-path", join(root, "installer", "Cargo.toml")], {
    env: { ...process.env, RELIQUARY_APP_EXE: app },
  });
  const built = join(target ?? join(root, "installer", "target"), "release", "reliquary-setup.exe");
  if (!existsSync(built)) throw new Error(`The build left no ${built}.`);

  const name = `Reliquary_${version}_x64-setup.exe`;
  mkdirSync(join(root, "release"), { recursive: true });
  const path = join(root, "release", name);
  copyFileSync(built, path);
  return { version, name, path };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { name } = buildInstaller();
    console.log(`\n✓ release/${name}\n`);
  } catch (e) {
    console.error(`\n✗ ${e.message}\n`);
    process.exit(1);
  }
}
