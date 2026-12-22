// The inventory read from the game: the button that turns it on, then says how it is going, and the
// warning the player accepts first. The backend reads by itself (watcher.rs): nothing here asks it to.

import { Check, Hourglass, Loader2, PackageOpen, PackageSearch, TriangleAlert, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useActiveInventory } from "@/lib/data";
import { useI18n } from "@/lib/i18n";
import { inventoryNote, useInventoryReader } from "@/lib/inventory";
import { modal } from "@/lib/motion";
import { useUser } from "@/lib/store";
import { useUi } from "@/lib/ui";
import { Popover, useAnnounce, useNow, usePopover } from "./primitives";

export function InventoryButton() {
  const { t, ago } = useI18n();
  const on = useUser((s) => s.inventoryOn);
  const inventory = useActiveInventory();
  const reader = useInventoryReader();
  const { ref, open, close, toggle } = usePopover();
  useNow(30_000);

  const last = useRef(reader.status);
  useEffect(() => {
    if (last.current === "reading" && reader.status === "ok") useAnnounce.getState().say(t("inv.updated"));
    last.current = reader.status;
  }, [reader.status, t]);

  if (!on)
    return (
      <button type="button" className="inv-btn" data-tip={t("manual")} data-tip-sub={t("manual.tip")} onClick={() => useUi.getState().askInventory(true)}>
        <PackageSearch className="i i-xs" />
        <span>{t("inv.ask")}</span>
      </button>
    );

  const note = inventoryNote(reader, !!inventory);
  const title = t(note.title, { t: inventory ? ago(inventory.readAt) : "" });
  const Icon = { reading: Loader2, warn: TriangleAlert, read: PackageOpen, waiting: Hourglass }[note.kind];
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={`inv-btn${note.kind === "warn" ? " is-warn" : note.kind === "waiting" ? "" : " is-on"}`}
        aria-expanded={open}
        onClick={toggle}
      >
        <Icon className={`i i-xs${note.kind === "reading" ? " spin" : ""}`} />
        <span>{title}</span>
      </button>
      <Popover anchor={ref} open={open} onClose={close} className="update-pop" label={title}>
        <div className="up-head">
          <span className="up-title">{title}</span>
        </div>
        <p className="up-body">{t(note.body)}</p>
        {note.kind === "warn" && inventory && <p className="up-body">{t("inv.kept", { t: ago(inventory.readAt) })}</p>}
        <div className="up-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={close}>
            {t("close")}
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
                void useInventoryReader.getState().turnOn();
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
