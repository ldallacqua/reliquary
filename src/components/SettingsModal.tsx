// Settings: language, profile (account ID, platform, sync), data, motion, about.

import { Check, Loader2, RefreshCw, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { inventoryErrorText } from "@/components/Inventory";
import { AccountIdHowTo } from "@/components/AccountIdHowTo";
import { accountIdInput, isAccountId } from "@/lib/accountId";
import { useAppData } from "@/lib/data";
import { useI18n, type StringKey } from "@/lib/i18n";
import { useInventoryReader } from "@/lib/inventory";
import { mrLabel } from "@/lib/mastery";
import { modal } from "@/lib/motion";
import { useUser, type Language, type MotionPref } from "@/lib/store";
import { useCooldown, useSync } from "@/lib/sync";
import type { Platform } from "@/lib/types";
import { useUi } from "@/lib/ui";
import { errorText } from "@/views/Mastery";

const PLATFORMS: [Platform, string][] = [
  ["pc", "PC"],
  ["ps", "PlayStation"],
  ["xbox", "Xbox"],
  ["switch", "Switch"],
];

export function SettingsModal() {
  const open = useUi((s) => s.settingsOpen);
  return createPortal(<AnimatePresence>{open && <Modal key="settings" />}</AnimatePresence>, document.body);
}

function Modal() {
  const { t, ago, num, clock } = useI18n();
  const user = useUser();
  const { catalog, profile, inventory } = useAppData();
  const reader = useInventoryReader();
  const sync = useSync();
  const cooldown = useCooldown();
  const close = () => useUi.getState().setSettings(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [id, setId] = useState(user.accountId ?? "");
  // The saved ID can arrive after the dialog mounts (settings opened at launch, or set by onboarding).
  useEffect(() => setId(user.accountId ?? ""), [user.accountId]);
  const [confirm, setConfirm] = useState<"idle" | "armed" | "done">("idle");
  const valid = isAccountId(id);
  const wait = cooldown.data ?? 0;

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      prev?.focus?.();
    };
  }, []);

  useEffect(() => {
    if (confirm !== "armed") return;
    const id = setTimeout(() => setConfirm("idle"), 4000);
    return () => clearTimeout(id);
  }, [confirm]);

  const syncNow = () => {
    const clean = id.trim().toLowerCase();
    if (clean !== user.accountId) user.set({ accountId: clean });
    void sync.run(clean);
  };

  const p = profile.data;
  return (
    <motion.div
      className="modal-layer"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.16 } }}
      transition={{ duration: 0.2 }}
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <motion.div ref={dialogRef} tabIndex={-1} style={{ outline: "none" }} className="modal" role="dialog" aria-modal="true" aria-labelledby="set-title" variants={modal} initial="hidden" animate="visible" exit="hidden">
        <div className="modal-h">
          <h2 id="set-title">{t("set.title")}</h2>
          <button ref={closeRef} type="button" className="icon-btn" aria-label={t("close")} onClick={close}>
            <X className="i" />
          </button>
        </div>
        <div className="modal-b">
          <section className="set-sec">
            <h3>{t("set.lang")}</h3>
            <div className="seg" role="group" aria-label={t("set.lang")}>
              {(
                [
                  ["en", "English"],
                  ["pt-BR", "Português (Brasil)"],
                ] as [Language, string][]
              ).map(([l, label]) => (
                <button key={l} type="button" className="seg-txt" aria-pressed={user.language === l} onClick={() => user.set({ language: l })}>
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section className="set-sec">
            <h3>{t("set.profile")}</h3>
            <div className="set-row" style={{ alignItems: "flex-start" }}>
              <div className="t" style={{ flex: 1 }}>
                <b>{t("set.manual")}</b>
                <span>{t("set.manualD")}</span>
                <input
                  className={`field${id && !valid ? " bad" : ""}`}
                  value={id}
                  placeholder={t("onb.idPh")}
                  spellCheck={false}
                  autoComplete="off"
                  aria-label={t("set.manual")}
                  aria-invalid={!!id && !valid}
                  onChange={(e) => setId(accountIdInput(e.target.value))}
                />
                {id && !valid && <div className="field-err">{t("err.code.invalid-id")}</div>}
                <AccountIdHowTo />
              </div>
            </div>
            <div className="set-row">
              <div className="t">
                <b>{t("set.platform")}</b>
              </div>
              <div className="seg" role="group" aria-label={t("set.platform")}>
                {PLATFORMS.map(([pl, label]) => (
                  <button key={pl} type="button" className="seg-txt" aria-pressed={user.platform === pl} onClick={() => user.set({ platform: pl })}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="set-row">
              <div className="t">
                <span>
                  {sync.status === "error"
                    ? errorText(t, sync.error)
                    : p
                      ? t("set.lastSync", { t: ago(p.fetchedAt), name: p.displayName, mr: mrLabel(p.masteryRank) })
                      : t("set.neverSync")}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!valid || sync.status === "syncing" || wait > 0}
                data-tip={wait > 0 ? t("profile.cooldown", { t: clock(wait) }) : undefined}
                onClick={syncNow}
              >
                {sync.status === "syncing" ? <Loader2 className="i i-sm spin" /> : <RefreshCw className="i i-sm" />}
                {t("set.sync")}
              </button>
            </div>
          </section>

          <section className="set-sec">
            <h3>{t("set.inv")}</h3>
            <div className="set-row">
              <div className="t">
                <b>{t("set.invT")}</b>
                <span>
                  {!user.inventoryOn
                    ? t("set.invOff")
                    : reader.status === "error"
                      ? inventoryErrorText(t, reader.error?.code ?? "")
                      : inventory
                        ? t("set.invOn", { t: ago(inventory.readAt) })
                        : t("set.invNew")}
                </span>
                {user.inventoryOn && <span>{t("set.invOffD")}</span>}
              </div>
              {user.inventoryOn ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void reader.turnOff()}>
                  {t("set.invBtnOff")}
                </button>
              ) : (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => useUi.getState().askInventory(true)}>
                  {t("set.invBtnOn")}
                </button>
              )}
            </div>
          </section>

          <section className="set-sec">
            <h3>{t("set.data")}</h3>
            <div className="set-row">
              <div className="t">
                <b>{t("set.items")}</b>
                <span>{catalog.data ? t("set.itemsD", { n: num(catalog.data.items.length), t: ago(catalog.data.builtAt) }) : "—"}</span>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" disabled={catalog.refresh.isPending} onClick={() => catalog.refresh.mutate()}>
                {catalog.refresh.isPending ? <Loader2 className="i i-sm spin" /> : <RefreshCw className="i i-sm" />}
                {t("set.itemsBtn")}
              </button>
            </div>
            <div className="set-row">
              <div className="t">
                <b>{t("set.clear")}</b>
                <span>{t("set.clearD")}</span>
              </div>
              <button
                type="button"
                className={`btn btn-sm ${confirm === "armed" ? "btn-danger" : "btn-secondary"}`}
                disabled={confirm === "done" || Object.keys(user.owned).length === 0}
                onClick={() => {
                  if (confirm === "armed") {
                    user.set({ owned: {} });
                    setConfirm("done");
                  } else setConfirm("armed");
                }}
              >
                {confirm === "done" ? (
                  <>
                    <Check className="i i-sm" />
                    {t("set.cleared")}
                  </>
                ) : confirm === "armed" ? (
                  t("set.clearConfirm")
                ) : (
                  t("set.clearBtn")
                )}
              </button>
            </div>
          </section>

          <section className="set-sec">
            <h3>{t("set.motion")}</h3>
            <div className="seg" role="group" aria-label={t("set.motion")}>
              {(["system", "reduce", "full"] as MotionPref[]).map((m) => (
                <button key={m} type="button" className="seg-txt" aria-pressed={user.motion === m} onClick={() => user.set({ motion: m })}>
                  {t(`set.m.${m}` as StringKey)}
                </button>
              ))}
            </div>
          </section>

          <section className="set-sec">
            <h3>{t("set.about")}</h3>
            <p className="about">{t("set.aboutT", { v: __APP_VERSION__ })}</p>
          </section>
        </div>
      </motion.div>
    </motion.div>
  );
}
