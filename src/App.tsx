// App shell: backdrop, title bar, the page stage, and the overlays (drawer, settings, tooltips).

import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useEffect, useRef } from "react";
import { InventoryDialog } from "@/components/Inventory";
import { ItemDrawer } from "@/components/ItemDrawer";
import { LiveRegion, TooltipLayer } from "@/components/primitives";
import { SettingsModal } from "@/components/SettingsModal";
import { TitleBar } from "@/components/TitleBar";
import { backend } from "@/lib/backend";
import { findByName, useAppData } from "@/lib/data";
import { followInventory } from "@/lib/inventory";
import { page } from "@/lib/motion";
import { useUser } from "@/lib/store";
import { useSync } from "@/lib/sync";
import { useUi } from "@/lib/ui";
import { Foundry } from "@/views/Foundry";
import { Mastery } from "@/views/Mastery";
import { Onboarding } from "@/views/Onboarding";

/** Profiles older than this are refreshed once at launch (the backend still enforces its cooldown). */
const AUTO_SYNC_AFTER_MS = 30 * 60 * 1000;

export function App() {
  const loaded = useUser((s) => s.loaded);
  const motionPref = useUser((s) => s.motion);
  const language = useUser((s) => s.language);
  const onboarded = useUser((s) => s.onboarded);
  const view = useUi((s) => s.view);
  const dir = useUi((s) => s.viewDir);
  const onboarding = useUi((s) => s.onboarding);
  const { catalog, profile } = useAppData();

  useEffect(() => {
    const root = document.documentElement;
    if (motionPref === "reduce") root.dataset.motion = "reduced";
    else if (motionPref === "full") root.dataset.motion = "full";
    else delete root.dataset.motion;
  }, [motionPref]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  // The window starts unseen behind the splash; once the player's data is here and the first real
  // screen has painted, it comes forward and the splash closes (docs/desktop.md, "Starting").
  useEffect(() => {
    if (!loaded) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => void backend.appReady().catch(() => {}));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [loaded]);

  useEffect(followInventory, []);

  // One quiet refresh at launch when the saved profile is old.
  const autoSynced = useRef(false);
  useEffect(() => {
    if (autoSynced.current || !loaded || profile.isPending) return;
    autoSynced.current = true;
    const { accountId } = useUser.getState();
    const p = profile.data;
    if (accountId && (!p || (p.source === "api" && Date.now() - p.fetchedAt > AUTO_SYNC_AFTER_MS))) {
      void useSync.getState().run();
    }
  }, [loaded, profile.isPending, profile.data]);

  // ?open=<name> (review screenshots) once the catalog is here.
  const pending = useUi((s) => s.pendingOpenName);
  useEffect(() => {
    if (!pending || !catalog.data) return;
    const item = findByName(catalog.data.items, pending);
    useUi.getState().openItem(item?.id ?? null, { list: item ? [item.id] : [] });
  }, [pending, catalog.data]);

  // First run shows setup; it then stays up (even after the profile loads) until the user leaves it.
  const needsSetup = loaded && !profile.isPending && !onboarded && !profile.data;
  useEffect(() => {
    if (needsSetup) useUi.getState().setOnboarding(true);
  }, [needsSetup]);
  const setup = loaded && (onboarding || needsSetup);
  const key = !loaded ? "boot" : setup ? "onboarding" : view;

  return (
    <MotionConfig reducedMotion={motionPref === "reduce" ? "always" : motionPref === "full" ? "never" : "user"}>
      <Backdrop />
      <div className="app">
        <TitleBar setup={!!setup} />
        <main className="stage">
          <AnimatePresence mode="popLayout" custom={dir} initial={false}>
            <motion.section
              key={key}
              className="page"
              custom={dir}
              variants={page}
              initial="enter"
              animate="center"
              exit="exit"
            >
              {key === "onboarding" ? <Onboarding /> : key === "foundry" ? <Foundry /> : key === "mastery" ? <Mastery /> : null}
            </motion.section>
          </AnimatePresence>
        </main>
      </div>
      <ItemDrawer />
      <SettingsModal />
      <InventoryDialog />
      <TooltipLayer />
      <LiveRegion />
    </MotionConfig>
  );
}

function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <div className="bloom b1" />
      <div className="bloom b2" />
      <div className="bloom b3" />
      <div className="lattice" />
      <div className="grain" />
    </div>
  );
}
