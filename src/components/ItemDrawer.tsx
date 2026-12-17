// Item details: an overlay drawer on the right. Opens with a card→hero art flight, steps through
// the list it was opened from with ←/→, and is where parts are marked in bulk.

import { useQueries } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Info,
  Layers,
  Store,
  TriangleAlert,
  Vault,
  X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { backend, imgUrl, openExternal, toCmdError } from "@/lib/backend";
import { useAppData } from "@/lib/data";
import type { FoundryRow } from "@/lib/foundry";
import { isBuildPart, isComponentOwned, marketSlugFor, partMarketSlug, relicRarity } from "@/lib/helper";
import { useI18n } from "@/lib/i18n";
import { maxMastery } from "@/lib/mastery";
import { drawerPanel, drawerScrim, drawerSection, drawerStep, ease, heroArt, spring } from "@/lib/motion";
import { useMarketIndex } from "@/lib/queries";
import { useUser } from "@/lib/store";
import type { Component, MarketPrice, Source } from "@/lib/types";
import { useUi, type Rect } from "@/lib/ui";
import { PartChip } from "./ItemCard";
import { Ring } from "./primitives";

export function ItemDrawer() {
  const id = useUi((s) => s.openItemId);
  const { byId, hasProfile } = useAppData();
  const row = id ? byId.get(id) : undefined;
  return createPortal(
    <AnimatePresence>
      {row && (
        <>
          <motion.div
            key="scrim"
            className="scrim on"
            variants={drawerScrim}
            initial="hidden"
            animate="visible"
            exit="hidden"
            onClick={() => useUi.getState().openItem(null)}
          />
          <Drawer key="drawer" row={row} hasProfile={hasProfile} />
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function Drawer({ row, hasProfile }: { row: FoundryRow; hasProfile: boolean }) {
  const { t } = useI18n();
  const list = useUi((s) => s.openList);
  const from = useUi((s) => s.openFrom);
  const ref = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [dir, setDir] = useState(1);
  const reduced = useReducedMotion();
  const [flying, setFlying] = useState<{ from: Rect; to: Rect; src: string } | null>(() => {
    const src = imgUrl(row.item.image);
    if (!from || !src || reduced || document.documentElement.dataset.motion === "reduced") return null;
    const dw = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--drawer-w")) || 440;
    return { from, to: { x: innerWidth - dw + dw * 0.14, y: 52 + 48 + 16, w: dw * 0.72, h: 156 }, src };
  });

  const index = list.indexOf(row.item.id);
  const step = (d: number) => {
    if (index < 0) return;
    const next = list[index + d];
    if (!next) return;
    setDir(d);
    setFlying(null);
    useUi.getState().openItem(next);
  };
  const close = () => useUi.getState().openItem(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    // Focus the dialog itself (not the close button) so no ring or tooltip pops up on open.
    ref.current?.focus({ preventScroll: true });
    return () => prev?.focus?.({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useUi.getState().settingsOpen) return;
      const el = document.activeElement;
      const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (!typing && e.key === "ArrowRight") step(1);
      else if (!typing && e.key === "ArrowLeft") step(-1);
      else if (e.key === "Tab" && ref.current) {
        // Keep focus inside the dialog.
        const f = [...ref.current.querySelectorAll<HTMLElement>("button:not(:disabled),a[href],input,[tabindex='0']")];
        if (!f.length) return;
        const first = f[0]!;
        const last = f[f.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <motion.aside
      ref={ref}
      className="drawer open"
      role="dialog"
      aria-modal="true"
      aria-label={t("d.label")}
      tabIndex={-1}
      style={{ outline: "none" }}
      variants={drawerPanel}
      initial="hidden"
      animate="visible"
      exit="hidden"
    >
      <div className="d-bar">
        <button type="button" className="icon-btn" aria-label={t("d.prev")} data-tip={t("d.prev")} disabled={index <= 0} onClick={() => step(-1)}>
          <ChevronLeft className="i" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={t("d.next")}
          data-tip={t("d.next")}
          disabled={index < 0 || index >= list.length - 1}
          onClick={() => step(1)}
        >
          <ChevronRight className="i" />
        </button>
        {index >= 0 && list.length > 1 && <span className="d-pos nums">{t("d.pos", { i: index + 1, n: list.length })}</span>}
        <span className="sp" />
        <button ref={closeRef} type="button" className="icon-btn" aria-label={t("d.close")} data-tip={t("d.close")} onClick={close}>
          <X className="i" />
        </button>
      </div>
      <div className="d-body">
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          <motion.div
            key={row.item.id}
            className="d-content"
            custom={dir}
            variants={drawerStep}
            initial="enter"
            animate="center"
            exit="exit"
          >
            <DrawerContent row={row} hasProfile={hasProfile} heroHidden={!!flying} />
          </motion.div>
        </AnimatePresence>
      </div>
      <DrawerFoot row={row} />
      {flying &&
        createPortal(
          <motion.img
            className="flyer"
            src={flying.src}
            alt=""
            initial={{ left: flying.from.x, top: flying.from.y, width: flying.from.w, height: flying.from.h, opacity: 1 }}
            animate={{ left: flying.to.x, top: flying.to.y, width: flying.to.w, height: flying.to.h }}
            transition={{ ...spring.sheet }}
            onAnimationComplete={() => setFlying(null)}
          />,
          document.body,
        )}
    </motion.aside>
  );
}

/* ─────────────── Content ─────────────── */

function DrawerContent({ row, hasProfile, heroHidden }: { row: FoundryRow; hasProfile: boolean; heroHidden: boolean }) {
  const { t, num, one, part } = useI18n();
  const { item, progress } = row;
  const owned = useUser((s) => s.owned[item.id]);
  const build = item.components.filter(isBuildPart);
  const extras = item.components.filter((c) => !isBuildPart(c));
  const full = maxMastery(item);
  const st = !hasProfile ? "unmastered" : progress.state === "unranked" ? "unmastered" : progress.state;
  const art = imgUrl(item.image);
  const tradableParts = build.some((c) => c.tradable);

  return (
    <>
      <motion.div className="d-hero" data-state={st} style={{ ["--st" as string]: stVar(st) }} variants={drawerSection}>
        <div className="lat" />
        <div className="glow" />
        <div className="orbit" />
        {art && (
          <motion.img
            className="d-art"
            src={art}
            alt=""
            draggable={false}
            variants={heroArt}
            initial={heroHidden ? false : "hidden"}
            animate="visible"
            style={{ opacity: heroHidden ? 0 : undefined }}
          />
        )}
        <h2 className="d-name">{item.name}</h2>
        <div className="d-tags">
          <span>
            {one(item.category)}
            {item.masteryReq > 0 && ` · ${t("mr.req", { n: item.masteryReq })}`}
          </span>
          {item.prime && <span className="tag tag-prime">{t("tag.prime")}</span>}
          {item.vaulted && (
            <span className="tag tag-vault">
              <Vault className="i i-xs" />
              {t("tag.vaulted")}
            </span>
          )}
          {tradableParts && <span className="tag tag-prime">{t("tag.tradable")}</span>}
        </div>
      </motion.div>

      <motion.section className="d-sec" variants={drawerSection}>
        <h4>{t("d.mastery")}</h4>
        <div className="mastery-box" data-state={st}>
          <Ring size={52} value={hasProfile ? progress.rank / item.maxRank : 0} label={!hasProfile ? "?" : st === "unmastered" ? "–" : progress.rank} />
          <div className="mb-text">
            {!hasProfile ? (
              <>
                <div className="mb-title">{t("d.unknownT")}</div>
                <div className="mb-sub">{t("d.unknownS")}</div>
              </>
            ) : st === "mastered" ? (
              <>
                <div className="mb-title" style={{ color: "var(--gold-300)" }}>
                  {t("st.mastered")}
                </div>
                <div className="mb-sub">{t("d.masteredS", { n: num(full) })}</div>
              </>
            ) : st === "leveling" ? (
              <>
                <div className="mb-title">{t("d.rankOf", { r: progress.rank, m: item.maxRank })}</div>
                <div className="mb-sub nums">{t("d.earned", { a: num(progress.earned), b: num(full), c: num(progress.remaining) })}</div>
                <div className="bar">
                  <motion.i initial={{ scaleX: 0 }} animate={{ scaleX: progress.rank / item.maxRank }} transition={{ duration: 0.9, ease: ease.emerge, delay: 0.15 }} />
                </div>
              </>
            ) : (
              <>
                <div className="mb-title">{t("d.notT")}</div>
                <div className="mb-sub">{t("d.notS", { m: item.maxRank, n: num(full) })}</div>
              </>
            )}
          </div>
        </div>
      </motion.section>

      <motion.section className="d-sec" variants={drawerSection}>
        <h4>
          {t("d.components")}
          {build.length > 0 && (
            <span className="note">
              {t("d.tracked")}
            </span>
          )}
        </h4>
        {build.length === 0 && <div className="acq">{t("d.noParts")}</div>}
        {build.map((c) => (
          <ComponentRow key={c.id} itemId={item.id} itemName={item.name} comp={c} owned={owned?.[c.id] ?? 0} />
        ))}
        {(extras.length > 0 || item.buildCredits) && (
          <div className="res-line">
            <span>{t("d.resources")}:</span>
            {item.buildCredits ? (
              <span>
                <b className="nums">{num(item.buildCredits)}</b> {t("c.credits")}
              </span>
            ) : null}
            {extras.map((c) => (
              <span key={c.id}>
                {part(c.name)} <b className="nums">×{num(c.count)}</b>
              </span>
            ))}
            {item.buildSecs ? <span>{t("d.buildTime", { h: Math.round(item.buildSecs / 3600) })}</span> : null}
          </div>
        )}
      </motion.section>

      <motion.section className="d-sec" variants={drawerSection}>
        <h4>{t("d.acquire")}</h4>
        <Acquire row={row} />
      </motion.section>

      <MarketSection row={row} />
    </>
  );
}

function stVar(st: string) {
  return st === "mastered" ? "221 178 89" : st === "leveling" ? "54 209 238" : "107 115 137";
}

function ComponentRow({ itemId, itemName, comp, owned }: { itemId: string; itemName: string; comp: Component; owned: number }) {
  const { t, part, lang } = useI18n();
  const full = owned >= comp.count;
  const relics = comp.sources.filter((s) => s.relic);
  const others = comp.sources.filter((s) => !s.relic);
  // Unvaulted relics first, then by how easy the drop is.
  const sorted = [...relics].sort((a, b) => Number(a.vaulted) - Number(b.vaulted) || b.chance - a.chance);
  const shown = sorted.slice(0, 6);
  const inRotation = relics.filter((r) => !r.vaulted).length;
  const relicLine = !relics.length
    ? ""
    : inRotation === 0
      ? t("d.allVaulted")
      : relics.length === 1
        ? t("d.oneRelic")
        : t("d.relicsRot", { m: inRotation, n: relics.length });
  return (
    <div className={`comp${full ? " is-own" : ""}`}>
      <PartChip itemId={itemId} itemName={itemName} comp={comp} owned={owned} large />
      <div>
        <div className="comp-name">
          {part(comp.name)}
          {comp.count > 1 && <span className="x nums">×{comp.count}</span>}
        </div>
        <div className="comp-sub">{[comp.count > 1 ? t("d.ownedN", { a: owned, b: comp.count }) : "", relicLine].filter(Boolean).join(" · ") || " "}</div>
      </div>
      <button
        type="button"
        className={`own-toggle${full ? " on" : ""}`}
        aria-pressed={full}
        onClick={() => useUser.getState().setOwned(itemId, comp.id, full ? 0 : comp.count)}
      >
        {full ? t("d.owned") : t("d.markOwned")}
      </button>
      <div className="relics">
        {shown.map((s) => (
          <RelicTag key={s.name} s={s} />
        ))}
        {sorted.length > shown.length && <span className="relic source nums">+{sorted.length - shown.length}</span>}
        {relics.length === 0 &&
          others.slice(0, 3).map((s) => (
            <span key={s.name} className="relic source" data-tip={s.name}>
              <Layers className="i i-xs" />
              <span className="src-name">{s.name}</span>
              <em className="nums" style={{ color: "var(--fg-3)" }}>
                {formatChance(s.chance, lang)}
              </em>
            </span>
          ))}
        {comp.sources.length === 0 && <span style={{ fontSize: 12, color: "var(--fg-3)" }}>{t("d.noDrops")}</span>}
      </div>
    </div>
  );
}

function formatChance(c: number, lang: string) {
  return `${new Intl.NumberFormat(lang, { maximumFractionDigits: c < 1 ? 2 : 1 }).format(c)}%`;
}

export function RelicTag({ s, compact = false }: { s: Source; compact?: boolean }) {
  const { t } = useI18n();
  const rar = relicRarity(s);
  const cls = rar === "Common" ? "r-common" : rar === "Uncommon" ? "r-uncommon" : "r-rare";
  const tip = `${s.name} · ${t(`rar.${rar}`)}${s.vaulted ? ` · ${t("relic.vaulted")}` : ""}`;
  return (
    <span className={`relic ${cls}${s.vaulted ? " vaulted" : ""}`} data-tip={tip}>
      <span className="dia" />
      {s.name}
      {!compact && <em>{t(`rar.${rar}`)}</em>}
      {s.vaulted && (
        <span className="vlt">
          <Vault className="i i-xs" />
        </span>
      )}
    </span>
  );
}

function Acquire({ row }: { row: FoundryRow }) {
  const { t, num } = useI18n();
  const { item } = row;
  if (item.prime) {
    return item.vaulted ? (
      <div className="acq warn">
        <Vault className="i i-sm" />
        <span>{t("acq.vaulted")}</span>
      </div>
    ) : (
      <div className="acq">
        <Info className="i i-sm" />
        <span>{t("acq.relics")}</span>
      </div>
    );
  }
  if (item.bpCredits)
    return (
      <div className="acq">
        <Store className="i i-sm" />
        <span>{t("acq.market", { c: num(item.bpCredits) })}</span>
      </div>
    );
  if (item.marketPlat)
    return (
      <div className="acq">
        <Store className="i i-sm" />
        <span>{t("acq.marketPlat", { p: num(item.marketPlat) })}</span>
      </div>
    );
  const bp = item.components.find((c) => c.kind === "blueprint");
  const drops = bp?.sources.filter((s) => !s.relic).slice(0, 2).map((s) => s.name) ?? [];
  return (
    <div className="acq">
      <Info className="i i-sm" />
      <span>{drops.length ? t("acq.drops", { b: drops.join(", ") }) : t("acq.unknown")}</span>
    </div>
  );
}

/* ─────────────── Market prices ─────────────── */

function MarketSection({ row }: { row: FoundryRow }) {
  const { t, part, ago, num } = useI18n();
  const { item } = row;
  const index = useMarketIndex();
  const owned = useUser((s) => s.owned);
  const setSlug = marketSlugFor(item, index.data);
  const build = item.components.filter(isBuildPart);
  const missing = useMemo(
    () =>
      build
        .filter((c) => !isComponentOwned(owned, item.id, c))
        .map((c) => ({ c, slug: partMarketSlug(item, c, index.data) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [owned[item.id], item, index.data],
  );

  const slugs = [setSlug, ...missing.map((m) => m.slug)].filter((s): s is string => !!s);
  const prices = useQueries({
    queries: slugs.map((slug) => ({
      queryKey: ["price", slug],
      queryFn: () => backend.marketPrice(slug).catch((e) => Promise.reject(toCmdError(e))),
      staleTime: 60 * 60 * 1000,
    })),
  });
  const bySlug = new Map<string, MarketPrice>();
  prices.forEach((p, i) => p.data && bySlug.set(slugs[i]!, p.data));
  const anyError = prices.some((p) => p.isError);

  if (index.isPending) return null;
  const tradable = !!setSlug || missing.some((m) => m.slug);
  if (!tradable && !item.prime) return null;

  const set = setSlug ? bySlug.get(setSlug) : undefined;
  const setLoading = !!setSlug && !set && !anyError;
  const needSum = missing.reduce<{ sum: number; known: boolean; loading: boolean }>(
    (acc, m) => {
      if (!m.slug) return { ...acc, known: false };
      const p = bySlug.get(m.slug);
      if (!p) return { ...acc, loading: true };
      if (p.sell == null) return { ...acc, known: false };
      return { ...acc, sum: acc.sum + p.sell };
    },
    { sum: 0, known: true, loading: false },
  );
  const fetched = Math.max(0, ...[...bySlug.values()].map((p) => p.fetchedAt));

  return (
    <motion.section className="d-sec" variants={drawerSection}>
      <h4>{t("d.market")}</h4>
      {!tradable ? (
        <div className="acq">
          <Info className="i i-sm" />
          <span>{t("m.untradable")}</span>
        </div>
      ) : (
        <div className="market">
          {setSlug && (
            <div className="m-row big">
              <span>{t("m.set")}</span>
              <Price value={set?.sell} loading={setLoading} />
            </div>
          )}
          {missing.length > 0 && missing.length < build.length && (
            <>
              <div className="m-row need">
                <span>{t("m.need")}</span>
                <Price value={needSum.known ? needSum.sum : undefined} loading={needSum.loading} approx={!needSum.known} />
              </div>
              {missing.map(({ c, slug }) => (
                <div className="m-row sub" key={c.id}>
                  <span>
                    {part(c.name)}
                    {c.count > 1 ? ` ×${c.count}` : ""}
                  </span>
                  {slug ? <Price value={bySlug.get(slug)?.sell} loading={!bySlug.get(slug) && !anyError} small /> : <span className="na">—</span>}
                </div>
              ))}
            </>
          )}
          {anyError ? (
            <div className="m-src warn">
              <TriangleAlert className="i i-xs" />
              {t("m.error")}
            </div>
          ) : fetched > 0 ? (
            <div className="m-src">{t("m.src", { t: ago(fetched) })}</div>
          ) : (
            <div className="m-src">{t("m.loading")}…</div>
          )}
          {set && set.sell == null && <div className="m-src">{t("m.unavailable")}</div>}
          {set?.sell != null && row.progress.remaining > 0 && (
            <div className="m-src">
              {t("w.mpp", { n: num(row.progress.remaining / set.sell) })}
            </div>
          )}
        </div>
      )}
    </motion.section>
  );
}

function Price({ value, loading, approx, small }: { value: number | null | undefined; loading: boolean; approx?: boolean; small?: boolean }) {
  const { num, t } = useI18n();
  if (loading) return <span className="skeleton skel-price" />;
  if (value == null) return <span className="na">{t("c.na")}</span>;
  return (
    <motion.span
      className={`pv nums${small ? " sm" : ""}`}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: ease.emerge }}
    >
      {approx ? "≥ " : ""}
      {num(value)}
      <small>p</small>
    </motion.span>
  );
}

/* ─────────────── Footer ─────────────── */

function DrawerFoot({ row }: { row: FoundryRow }) {
  const { t } = useI18n();
  const { item } = row;
  const index = useMarketIndex();
  const build = item.components.filter(isBuildPart);
  const all = row.partsOwned === row.partsTotal && row.partsTotal > 0;
  const slug = marketSlugFor(item, index.data);
  return (
    <div className="d-foot">
      {build.length > 0 && (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() =>
            useUser.getState().setItemOwned(item.id, all ? null : Object.fromEntries(build.map((c) => [c.id, c.count])))
          }
        >
          {all ? t("d.clear") : t("d.markAll")}
        </button>
      )}
      <span className="sp" />
      {item.wiki && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void openExternal(item.wiki!)}>
          {t("d.wiki")}
          <ExternalLink className="i i-xs" />
        </button>
      )}
      {slug && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void openExternal(`https://warframe.market/items/${slug}`)}>
          {t("d.wfm")}
          <ExternalLink className="i i-xs" />
        </button>
      )}
    </div>
  );
}
