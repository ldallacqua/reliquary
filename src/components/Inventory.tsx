// The inventory read from the game: the button that asks for one reading, and the warning the
// player accepts before it can be turned on. The reading itself is inventory.rs.

import { Check, PackageOpen, PackageSearch, Loader2, TriangleAlert, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useActiveInventory } from "@/lib/data";
import { useI18n, type StringKey } from "@/lib/i18n";
import { useInventoryReader } from "@/lib/inventory";
import { modal } from "@/lib/motion";
import { useUser } from "@/lib/store";
import { useUi } from "@/lib/ui";
import { Popover, useAnnounce, useNow } from "./primitives";

const KNOWN_ERRORS = ["game-closed", "game-denied", "inventory-missing"];

export function inventoryErrorText(t: ReturnType<typeof useI18n>["t"], code: string): string {
  return t(`inv.err.${KNOWN_ERRORS.includes(code) ? code : "other"}` as StringKey);
}

export function InventoryButton() {
  const { t, ago } = useI18n();
  const on = useUser((s) => s.inventoryOn);
  const inventory = useActiveInventory();
  const { status, error, read, dismiss } = useInventoryReader();
  const ref = useRef<HTMLButtonElement>(null);
  useNow(30_000);

  const last = useRef(status);
  useEffect(() => {
    if (last.current === "reading" && status === "ok") useAnnounce.getState().say(t("inv.updated"));
    last.current = status;
  }, [status, t]);

  if (!on)
    return (
      <button type="button" className="inv-btn" data-tip={t("manual")} data-tip-sub={t("manual.tip")} onClick={() => useUi.getState().askInventory(true)}>
        <PackageSearch className="i i-xs" />
        <span>{t("inv.ask")}</span>
      </button>
    );

  const reading = status === "reading";
  const failed = status === "error";
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={`inv-btn is-on${failed ? " is-warn" : ""}`}
        disabled={reading}
        data-tip={failed ? undefined : inventory ? t("inv.tip", { t: ago(inventory.readAt) }) : t("inv.tipNew")}
        data-tip-sub={inventory?.syncedAt ? t("inv.tipSynced", { t: ago(inventory.syncedAt) }) : undefined}
        onClick={() => void read()}
      >
        {reading ? <Loader2 className="i i-xs spin" /> : failed ? <TriangleAlert className="i i-xs" /> : <PackageOpen className="i i-xs" />}
        <span>{reading ? t("inv.reading") : t("inv.update")}</span>
      </button>
      <Popover anchor={ref} open={failed} onClose={dismiss} className="update-pop" label={t("inv.failed")}>
        <div className="up-head">
          <span className="up-title">{t("inv.failed")}</span>
        </div>
        <p className="up-body" role="alert">
          {inventoryErrorText(t, error?.code ?? "")}
        </p>
        <div className="up-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={dismiss}>
            {t("close")}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void read()}>
            {t("err.retry")}
          </button>
        </div>
      </Popover>
    </>
  );
}

export function InventoryDialog() {
  const open = useUi((s) => s.inventoryAsk);
  return createPortal(<AnimatePresence>{open && <Warning key="inventory" />}</AnimatePresence>, document.body);
}

function Warning() {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDivElement>(null);
  const close = () => useUi.getState().askInventory(false);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        useUi.getState().askInventory(false);
      } else if (e.key === "Tab" && dialogRef.current) {
        // Keep focus inside the dialog.
        const f = [...dialogRef.current.querySelectorAll<HTMLElement>("button")];
        const edge = e.shiftKey ? f[0] : f[f.length - 1];
        if (document.activeElement === edge || document.activeElement === dialogRef.current) {
          e.preventDefault();
          (e.shiftKey ? f[f.length - 1] : f[0])?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      prev?.focus?.();
    };
  }, []);

  return (
    <motion.div
      className="modal-layer"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.16 } }}
      transition={{ duration: 0.2 }}
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <motion.div
        ref={dialogRef}
        tabIndex={-1}
        style={{ outline: "none" }}
        className="modal inv-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="inv-title"
        aria-describedby="inv-risk"
        variants={modal}
        initial="hidden"
        animate="visible"
        exit="hidden"
      >
        <div className="modal-h">
          <h2 id="inv-title">{t("inv.t")}</h2>
          <button type="button" className="icon-btn" aria-label={t("close")} onClick={close}>
            <X className="i" />
          </button>
        </div>
        <div className="modal-b">
          <p>{t("inv.b")}</p>
          <ul>
            {(["inv.p1", "inv.p2", "inv.p3"] as const).map((k) => (
              <li key={k}>
                <Check className="i i-sm" />
                <span>{t(k)}</span>
              </li>
            ))}
          </ul>
          <div className="inv-risk" id="inv-risk">
            <TriangleAlert className="i" />
            <div>
              <b>{t("inv.riskT")}</b>
              <p>{t("inv.risk")}</p>
            </div>
          </div>
          <div className="up-actions">
            <button type="button" className="btn btn-primary" onClick={close}>
              {t("inv.no")}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                useInventoryReader.getState().turnOn();
                close();
              }}
            >
              {t("inv.yes")}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
