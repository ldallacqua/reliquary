// Small shared pieces: brand mark, mastery ring, MR seal, tooltip layer, menus, live region.

import { AnimatePresence, motion } from "motion/react";
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { popover } from "@/lib/motion";
import { mrLabel } from "@/lib/mastery";

/* ─────────────── Brand mark: a reliquary capsule with a void-light core ─────────────── */

export function BrandMark({ size = 28, className = "brand-mark" }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F4DFA6" />
          <stop offset="1" stopColor="#BF923A" />
        </linearGradient>
        <radialGradient id={`${id}c`} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#DDFAFF" />
          <stop offset=".45" stopColor="#36D1EE" stopOpacity=".9" />
          <stop offset="1" stopColor="#36D1EE" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d="M12 2h8l6 6v16l-6 6h-8l-6-6V8z" stroke={`url(#${id}b)`} strokeWidth="1.5" />
      <path d="M16 6.2l5.6 4.6v10.4L16 25.8l-5.6-4.6V10.8z" fill="#0F121C" stroke={`url(#${id}b)`} strokeOpacity=".5" />
      <ellipse cx="16" cy="16" rx="5.4" ry="7.4" fill={`url(#${id}c)`} />
      <path d="M16 10.4l2.1 5.6-2.1 5.6-2.1-5.6z" fill="#F4FDFF" />
      <path d="M3 12.5v7M29 12.5v7" stroke={`url(#${id}b)`} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/* ─────────────── Mastery ring ─────────────── */

export function Ring({
  size = 36,
  value,
  label,
  ariaLabel,
}: {
  size?: number;
  /** 0..1 */
  value: number;
  label: ReactNode;
  ariaLabel?: string;
}) {
  const r = size / 2 - 3;
  return (
    <div className="mring" style={{ width: size, height: size }} role={ariaLabel ? "img" : undefined} aria-label={ariaLabel} aria-hidden={ariaLabel ? undefined : true}>
      <svg viewBox={`0 0 ${size} ${size}`}>
        <circle className="trk" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="3" />
        <circle
          className="val"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth="3"
          pathLength={100}
          strokeDasharray="100"
          style={{ strokeDashoffset: 100 - Math.max(0, Math.min(1, value)) * 100 }}
        />
      </svg>
      <b className="nums">{label}</b>
    </div>
  );
}

/* ─────────────── MR seal (bevelled octagon) ─────────────── */

export function Seal({ mr, size = "sm" }: { mr: number; size?: "sm" | "md" | "lg" }) {
  const label = mrLabel(mr);
  const fs = size === "lg" ? (label.length > 2 ? 40 : 52) : undefined;
  return (
    <span className={`seal ${size}`}>
      <b style={fs ? { fontSize: fs } : undefined}>{label}</b>
    </span>
  );
}

/* ─────────────── Tooltips: one shared layer for every [data-tip] ─────────────── */

export function TooltipLayer() {
  const tipRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ el: Element; text: string; sub: string | null } | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current: Element | null = null;
    const show = (el: Element) => {
      const text = el.getAttribute("data-tip");
      if (!text) return;
      setState({ el, text, sub: el.getAttribute("data-tip-sub") });
    };
    const over = (e: Event) => {
      const el = (e.target as Element | null)?.closest?.("[data-tip]") ?? null;
      if (el === current) return;
      current = el;
      clearTimeout(timer);
      setState(null);
      if (el) timer = setTimeout(() => show(el), e.type === "focusin" ? 0 : 380);
    };
    const hide = () => {
      clearTimeout(timer);
      current = null;
      setState(null);
    };
    document.addEventListener("pointerover", over);
    document.addEventListener("focusin", over);
    document.addEventListener("pointerdown", hide);
    document.addEventListener("keydown", hide);
    window.addEventListener("blur", hide);
    document.addEventListener("scroll", hide, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerover", over);
      document.removeEventListener("focusin", over);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("keydown", hide);
      window.removeEventListener("blur", hide);
      document.removeEventListener("scroll", hide, true);
    };
  }, []);

  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!tip || !state) return;
    const r = state.el.getBoundingClientRect();
    const tr = tip.getBoundingClientRect();
    let x = r.left + r.width / 2 - tr.width / 2;
    x = Math.max(8, Math.min(innerWidth - tr.width - 8, x));
    let y = r.bottom + 8;
    if (y + tr.height > innerHeight - 8) y = r.top - tr.height - 8;
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
    tip.classList.add("on");
  }, [state]);

  if (!state) return null;
  return createPortal(
    <div className="tip" ref={tipRef} role="tooltip">
      {state.text}
      {state.sub && <small>{state.sub}</small>}
    </div>,
    document.body,
  );
}

/* ─────────────── Popover anchored to a button ─────────────── */

export function Popover({
  anchor,
  open,
  onClose,
  children,
  align = "end",
  className = "",
  label,
}: {
  anchor: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  align?: "start" | "end";
  className?: string;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    const place = () => {
      const r = anchor.current!.getBoundingClientRect();
      const w = ref.current?.offsetWidth ?? 220;
      const h = ref.current?.offsetHeight ?? 200;
      let left = align === "end" ? r.right - w : r.left;
      left = Math.max(8, Math.min(innerWidth - w - 8, left));
      let top = r.bottom + 6;
      if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 6);
      setPos({ left, top });
    };
    place();
    const raf = requestAnimationFrame(place);
    return () => cancelAnimationFrame(raf);
  }, [open, anchor, align]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor.current?.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        anchor.current?.focus();
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const items = [...(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem],[role=menuitemradio]") ?? [])];
        if (!items.length) return;
        e.preventDefault();
        const i = items.indexOf(document.activeElement as HTMLElement);
        const next = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
        items[next]?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    const first = setTimeout(() => {
      ref.current?.querySelector<HTMLElement>("[aria-checked=true],[role=menuitem],[role=menuitemradio],input,button")?.focus();
    }, 20);
    return () => {
      clearTimeout(first);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, onClose, anchor]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          className={`pop ${className}`}
          role="menu"
          aria-label={label}
          style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, transformOrigin: align === "end" ? "top right" : "top left" }}
          variants={popover}
          initial="hidden"
          animate="visible"
          exit="hidden"
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function usePopover() {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen((o) => !o), []);
  return { ref, open, close, toggle, setOpen };
}

/* ─────────────── Screen-reader announcements ─────────────── */

export const useAnnounce = create<{ text: string; say: (text: string) => void }>((set) => ({
  text: "",
  say: (text) => {
    set({ text: "" });
    requestAnimationFrame(() => set({ text }));
  },
}));

export function LiveRegion() {
  const text = useAnnounce((s) => s.text);
  return (
    <div className="sr" aria-live="polite" role="status">
      {text}
    </div>
  );
}

/* ─────────────── Media query hook ─────────────── */

export function useMedia(query: string): boolean {
  const [match, setMatch] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const mq = matchMedia(query);
    const on = () => setMatch(mq.matches);
    mq.addEventListener("change", on);
    on();
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return match;
}

/** Re-render every `ms` (relative times like "4 min ago"). */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
