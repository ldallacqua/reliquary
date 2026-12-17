// Custom title bar (the window is frameless): brand, page nav, profile chip, window controls.

import { Anvil, ArrowDownToLine, Award, Gem, Minus, Orbit, RefreshCw, Settings, Square, Store, X } from "lucide-react";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { backend, isTauri } from "@/lib/backend";
import { useAppData } from "@/lib/data";
import { useI18n, type StringKey } from "@/lib/i18n";
import { spring } from "@/lib/motion";
import { flushSave, useUser } from "@/lib/store";
import { useCooldown, useSync } from "@/lib/sync";
import { useUi, type View } from "@/lib/ui";
import { BrandMark, Popover, Seal, useNow, usePopover } from "./primitives";

const NAV: [View, typeof Anvil][] = [
  ["foundry", Anvil],
  ["mastery", Award],
];
const SOON: [string, typeof Anvil][] = [
  ["relics", Gem],
  ["world", Orbit],
  ["market", Store],
];

async function win() {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  return getCurrentWindow();
}

export function TitleBar({ setup }: { setup: boolean }) {
  const { t } = useI18n();
  const view = useUi((s) => s.view);
  const go = useUi((s) => s.go);
  const setSettings = useUi((s) => s.setSettings);

  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="brand" data-tauri-drag-region>
        <BrandMark />
        <div data-tauri-drag-region>
          <div className="wordmark" data-tauri-drag-region>
            RELIQUARY
          </div>
          <div className="tagline" data-tauri-drag-region>
            {t("app.tagline")}
          </div>
        </div>
      </div>
      {!setup && (
        <nav className="nav" aria-label="Main">
          {NAV.map(([id, Icon]) => (
            <button
              key={id}
              type="button"
              className={`nav-item${view === id ? " is-active" : ""}`}
              aria-current={view === id ? "page" : undefined}
              onClick={() => go(id)}
            >
              {view === id && <motion.span layoutId="nav-ink" className="nav-ink" style={{ top: 0, left: 0, right: 0 }} transition={spring.snap} />}
              <Icon className="i" style={{ position: "relative" }} />
              <span className="lbl" style={{ position: "relative" }}>
                {t(`nav.${id}` as StringKey)}
              </span>
            </button>
          ))}
          <span className="nav-sep" />
          {SOON.map(([id, Icon]) => (
            <button
              key={id}
              type="button"
              className="nav-item is-soon"
              aria-disabled="true"
              aria-label={`${t(`nav.${id}` as StringKey)} (${t("nav.soon")})`}
              data-tip={t(`nav.${id}` as StringKey)}
              data-tip-sub={t("nav.soonTip")}
            >
              <Icon className="i" />
              <span className="lbl">{t(`nav.${id}` as StringKey)}</span>
              <span className="soon">{t("nav.soon")}</span>
            </button>
          ))}
        </nav>
      )}
      <div className="drag" data-tauri-drag-region />
      {!setup && <ProfileChip />}
      <UpdateButton />
      <button type="button" className="icon-btn" aria-label={t("nav.settings")} data-tip={t("nav.settings")} onClick={() => setSettings(true)}>
        <Settings className="i" />
      </button>
      <div className="win">
        <button type="button" aria-label={t("win.min")} onClick={() => isTauri && void win().then((w) => w.minimize())}>
          <Minus className="i i-sm" />
        </button>
        <button type="button" aria-label={t("win.max")} onClick={() => isTauri && void win().then((w) => w.toggleMaximize())}>
          <Square className="i i-xs" />
        </button>
        <button type="button" className="close" aria-label={t("win.close")} onClick={() => isTauri && void win().then((w) => w.close())}>
          <X className="i i-sm" />
        </button>
      </div>
    </header>
  );
}

function ProfileChip() {
  const { t, ago, clock } = useI18n();
  const { profile } = useAppData();
  const accountId = useUser((s) => s.accountId);
  const sync = useSync();
  const cooldown = useCooldown();
  const setOnboarding = useUi((s) => s.setOnboarding);
  useNow(30_000);

  const p = profile.data;
  if (!p) {
    return (
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOnboarding(true)}>
        {t("profile.connect")}
      </button>
    );
  }

  const syncing = sync.status === "syncing";
  const failed = sync.status === "error";
  const wait = cooldown.data ?? 0;
  const line = syncing
    ? t("profile.syncing")
    : failed
      ? t("profile.failed")
      : p.source === "import"
        ? t("profile.imported", { t: ago(p.fetchedAt) })
        : t("profile.synced", { t: ago(p.fetchedAt) });
  const canSync = !!accountId && !syncing && wait <= 0;
  const btnTip = wait > 0 ? t("profile.cooldown", { t: clock(wait) }) : t("profile.refresh");

  return (
    <div className={`profile${failed ? " is-warn" : ""}`} data-tip={t("profile.tip")}>
      <Seal mr={p.masteryRank} />
      <div className="p-text">
        <span className="p-name">{p.displayName}</span>
        <span className="p-sync">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={line}
              initial={{ y: 12, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -12, opacity: 0 }}
              transition={spring.ui}
            >
              {line}
            </motion.span>
          </AnimatePresence>
        </span>
      </div>
      {accountId && (
        <button
          type="button"
          className={`icon-btn sync-btn${syncing ? " is-spinning" : ""}`}
          aria-label={btnTip}
          data-tip={btnTip}
          disabled={!canSync}
          onClick={() => void sync.run()}
        >
          <RefreshCw className="i i-sm" />
        </button>
      )}
    </div>
  );
}

/**
 * An update downloaded while the app ran (docs/desktop.md, "Updates"). Nothing installs until the
 * player says so; installing ends the app and the installer opens the new version.
 */
function UpdateButton() {
  const { t } = useI18n();
  const [version, setVersion] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "installing" | "failed">("idle");
  const pop = usePopover();

  useEffect(() => {
    void backend.updateReady().then((v) => v && setVersion(v));
    return backend.onUpdateReady(setVersion);
  }, []);

  if (!version) return null;

  const install = async () => {
    setState("installing");
    try {
      // Marks still waiting for their debounce are written before the app ends.
      await flushSave();
      await backend.updateInstall();
    } catch {
      setState("failed");
    }
  };

  return (
    <>
      <motion.button
        ref={pop.ref}
        type="button"
        className={`update-btn${pop.open ? " is-open" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={pop.open}
        data-tip={pop.open ? undefined : t("upd.tip", { v: version })}
        onClick={pop.toggle}
        initial={{ opacity: 0, scale: 0.85 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={spring.ui}
      >
        <ArrowDownToLine className="i i-sm" />
        <span>{t("upd.btn")}</span>
      </motion.button>
      <Popover anchor={pop.ref} open={pop.open} onClose={pop.close} className="update-pop" label={t("upd.title")}>
        <div className="up-head">
          <span className="up-gem" aria-hidden="true" />
          <span className="up-title">{t("upd.title")}</span>
          <span className="up-ver">v{version}</span>
        </div>
        <p className="up-body">{t("upd.body", { v: version })}</p>
        {state === "failed" && (
          <p className="up-fail" role="alert">
            {t("upd.failed")}
          </p>
        )}
        <div className="up-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={pop.close}>
            {t("upd.later")}
          </button>
          <button type="button" className="btn btn-primary btn-sm" disabled={state === "installing"} onClick={() => void install()}>
            {state === "installing" ? t("upd.installing") : t("upd.now")}
          </button>
        </div>
      </Popover>
    </>
  );
}
