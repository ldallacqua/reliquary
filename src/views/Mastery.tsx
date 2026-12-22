// Mastery Helper: where you stand, and what to build next under three strategies.

import { useQueries } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Check,
  Coins,
  Gem,
  Hammer,
  HandCoins,
  Hourglass,
  Package,
  RotateCcw,
  Sparkles,
  Store,
  TriangleAlert,
  UserRoundSearch,
} from "lucide-react";
import { animate, AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { missingText, PartChip } from "@/components/ItemCard";
import { RelicTag } from "@/components/ItemDrawer";
import { Popover, Seal, usePopover } from "@/components/primitives";
import { backend, imgUrl } from "@/lib/backend";
import { useAppData, useObtained, useOwned } from "@/lib/data";
import type { FoundryRow } from "@/lib/foundry";
import {
  isBuildPart,
  marketItems,
  platinumItems,
  relicItems,
  relicRarity,
  startedItems,
  type Suggestion,
} from "@/lib/helper";
import { useI18n, type StringKey } from "@/lib/i18n";
import { maxMastery, summarize } from "@/lib/mastery";
import { burstMotes, celebrateText, countUp, ease, mote, rays, sealStamp, spring } from "@/lib/motion";
import { useMarketIndex } from "@/lib/queries";
import { useUser } from "@/lib/store";
import { useSync } from "@/lib/sync";
import type { Catalog, Category, MarketPrice, Source } from "@/lib/types";
import { useUi, type Strategy } from "@/lib/ui";
import { usePriceQueue } from "@/lib/usePriceQueue";

const BUCKETS: [string, Category[]][] = [
  ["warframe", ["warframe"]],
  ["primary", ["primary"]],
  ["secondary", ["secondary"]],
  ["melee", ["melee"]],
  ["companion", ["companion", "companion-weapon"]],
  ["vehicles", ["archwing", "arch-gun", "arch-melee", "kdrive"]],
  ["necramech", ["necramech"]],
  ["modular", ["modular", "amp"]],
];

const GROUP_CAP = 40;

export function Mastery() {
  const { t } = useI18n();
  const { catalog, profile, rows, byId, hasProfile } = useAppData();
  const sync = useSync();
  const setOnboarding = useUi((s) => s.setOnboarding);

  if (catalog.isPending || (profile.isPending && !profile.data)) return <MasterySkeleton />;
  if (!catalog.data) return null;

  if (!hasProfile) {
    const failed = sync.status === "error";
    return (
      <div className="page">
        <div className="scroll">
          <motion.div className="state-panel" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.38, ease: ease.emerge }}>
            <div className={`state-icon${failed ? " danger" : ""}`}>
              {failed ? <TriangleAlert className="i" /> : <UserRoundSearch className="i" />}
            </div>
            <h2>{failed ? t("err.title") : t("noprofile.t")}</h2>
            <p>{failed ? errorText(t, sync.error) : t("noprofile.b")}</p>
            <div className="state-actions">
              {failed && useUser.getState().accountId ? (
                <button type="button" className="btn btn-primary" onClick={() => void sync.run()}>
                  <RotateCcw className="i i-sm" />
                  {t("err.retry")}
                </button>
              ) : null}
              <button type="button" className={`btn ${failed ? "btn-secondary" : "btn-primary"}`} onClick={() => setOnboarding(true)}>
                {t("profile.connect")}
              </button>
            </div>
            {failed && sync.error && (
              <details className="details">
                <summary>{t("err.details")}</summary>
                <pre>{`${sync.error.code}: ${sync.error.message}`}</pre>
              </details>
            )}
          </motion.div>
        </div>
      </div>
    );
  }

  return <Helper catalog={catalog.data} rows={rows} byId={byId} />;
}

export function errorText(t: ReturnType<typeof useI18n>["t"], e: { code: string; retryAfterSecs?: number } | null): string {
  if (!e) return t("err.body");
  const known = ["cooldown", "empty", "not-found", "throttled", "invalid-id", "network", "bad-profile"];
  if (e.code === "cooldown") {
    const s = e.retryAfterSecs ?? 60;
    return t("err.code.cooldown", { t: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` });
  }
  return known.includes(e.code) ? t(`err.code.${e.code}` as StringKey) : t("err.code.other");
}

/* ─────────────── Helper body ─────────────── */

function Helper({ catalog, rows, byId }: { catalog: Catalog; rows: FoundryRow[]; byId: Map<string, FoundryRow> }) {
  const { t } = useI18n();
  const { profile } = useAppData();
  const owned = useObtained();
  const strategy = useUi((s) => s.strategy);
  const setStrategy = useUi((s) => s.setStrategy);
  const index = useMarketIndex();

  const summary = useMemo(() => summarize(catalog, profile.data), [catalog, profile.data]);
  const ctx = useMemo(() => ({ catalog, profile: profile.data, owned }), [catalog, profile.data, owned]);
  const lists = useMemo(() => {
    const pick = (reason: Suggestion["reason"], test: (r: FoundryRow) => boolean) =>
      rows
        .filter((r) => r.progress.state === "unranked" && r.item.masteryReq <= summary.mr && test(r))
        .map<Suggestion>((r) => ({ item: r.item, progress: r.progress, gain: r.progress.remaining, reason }));
    // Built and never used: as good as started.
    const unused = pick("finish-leveling", (r) => !!r.craft?.inArsenal);
    const ready = pick("market-blueprint", (r) => r.ready);
    const building = pick("market-blueprint", (r) => !r.craft?.inArsenal && r.craft?.state === "building");
    const short = pick("market-blueprint", (r) => !r.craft?.inArsenal && r.craft?.state === "almost");
    const almost = [...building, ...short];
    // Nothing left to buy or find for these.
    const have = new Set([...unused, ...ready, ...building].map((s) => s.item.id));
    const listed = new Set([...have, ...short.map((s) => s.item.id)]);
    const finish = [...startedItems(ctx), ...unused];
    const buy = marketItems(ctx).filter((s) => !listed.has(s.item.id));
    const relics = relicItems(ctx).filter((s) => !have.has(s.item.id));
    const plat = platinumItems(ctx, index.data).filter((s) => !have.has(s.item.id));
    return { finish, ready, almost, buy, relics, plat };
  }, [ctx, rows, summary.mr, index.data]);

  const counts: Record<Strategy, number> = {
    easy: lists.finish.length + lists.ready.length + lists.almost.length + lists.buy.length,
    relics: lists.relics.length,
    platinum: lists.plat.length,
  };

  if (summary.availableFromItems === 0) return <Celebration mr={summary.mr} items={summary.itemsMastered} mp={summary.earnedFromItems} />;

  return (
    <div className="page">
      <motion.div className="m-wrap" variants={{ enter: { opacity: 0, y: 10 }, center: { opacity: 1, y: 0 } }}>
        <div className="m-title-row">
          <h1 className="page-title">{t("mh.title")}</h1>
          <span className="sub">{t("mh.sub")}</span>
        </div>
        <Summary summary={summary} name={profile.data?.displayName ?? ""} rows={rows} />
        <div className="m-tabs-row">
          <div className="strat" role="tablist" aria-label={t("mh.title")}>
            {(
              [
                ["easy", Sparkles],
                ["relics", Gem],
                ["platinum", Coins],
              ] as const
            ).map(([s, Icon]) => (
              <button key={s} type="button" role="tab" aria-selected={strategy === s} onClick={() => setStrategy(s)}>
                {strategy === s && <motion.span layoutId="strat-thumb" className="thumb" style={{ inset: 0, top: 0 }} transition={spring.snap} />}
                <Icon className="i i-sm" style={{ position: "relative" }} />
                <span style={{ position: "relative" }}>{t(`s.${s}` as StringKey)}</span>
                <span className="cnt nums" style={{ position: "relative" }}>
                  {counts[s]}
                </span>
              </button>
            ))}
          </div>
          <AnimatePresence mode="wait">
            <motion.span
              key={strategy}
              className="strat-desc"
              initial={{ opacity: 0, x: 6 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.24, ease: ease.emerge }}
              data-tip={t(`s.${strategy}.d` as StringKey)}
            >
              {t(`s.${strategy}.d` as StringKey)}
            </motion.span>
          </AnimatePresence>
        </div>
      </motion.div>
      <div className="scroll m-scroll">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={strategy}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.3, ease: ease.emerge }}
          >
            {strategy === "easy" && <EasyList lists={lists} byId={byId} />}
            {strategy === "relics" && <RelicList list={lists.relics} byId={byId} />}
            {strategy === "platinum" && <PlatList list={lists.plat} byId={byId} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ─────────────── Summary band ─────────────── */

function Summary({ summary, name, rows }: { summary: ReturnType<typeof summarize>; name: string; rows: FoundryRow[] }) {
  const { t, num, cat } = useI18n();
  const left = summary.itemsTotal - summary.itemsMastered;
  const frac = summary.itemsTotal ? summary.itemsMastered / summary.itemsTotal : 0;
  const buckets = useMemo(
    () =>
      BUCKETS.map(([key, cats]) => {
        const set = new Set(cats);
        let total = 0;
        let mastered = 0;
        let leveling = 0;
        for (const r of rows) {
          if (!set.has(r.item.category)) continue;
          total += 1;
          if (r.progress.state === "mastered") mastered += 1;
          else if (r.progress.state === "leveling") leveling += 1;
        }
        return { key, cats, total, mastered, leveling };
      }),
    [rows],
  );
  return (
    <div className="summary">
      <Seal mr={summary.mr} size="md" />
      <div className="sum-mr">
        <div className="big">
          <b>
            {t("mh.rank")} {summary.mr > 30 ? `L${summary.mr - 30}` : summary.mr}
          </b>
          <span>{name}</span>
        </div>
        <div className="mr-bar" aria-hidden="true">
          <motion.i initial={{ scaleX: 0 }} animate={{ scaleX: frac }} transition={{ duration: 1, ease: ease.emerge, delay: 0.15 }} />
          {[0.25, 0.5, 0.75].map((x) => (
            <span key={x} className="tick" style={{ left: `${x * 100}%` }} />
          ))}
        </div>
        <div className="mr-nums nums">
          <span>{t("mh.items", { a: num(summary.itemsMastered), b: num(summary.itemsTotal) })}</span>
          <span>{t("mh.itemsMp", { n: num(summary.earnedFromItems) })}</span>
        </div>
      </div>
      <div className="sum-avail">
        <div className="num nums">
          <CountUp to={summary.availableFromItems} />
          <small>{t("mh.unit")}</small>
        </div>
        <div className="lbl">{t("mh.avail")}</div>
        <div className="lbl2">{t("mh.availSub", { n: num(left) })}</div>
      </div>
      <div className="breakdown">
        {buckets.map((b, i) => {
          const label = t(`bd.${b.key}` as StringKey);
          return (
            <div
              key={b.key}
              className="bd-item"
              data-tip={t("bd.tip", { c: b.key === "vehicles" ? b.cats.map((c) => cat(c)).join(", ") : label, a: b.mastered, b: b.total, l: b.leveling })}
            >
              <div className="bd-top">
                <span>{label}</span>
                <b className="nums">
                  {b.mastered}/{b.total}
                </b>
              </div>
              <div className="bd-bar">
                <motion.i
                  className="m"
                  style={{ width: `${b.total ? (b.mastered / b.total) * 100 : 0}%` }}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.8, ease: ease.emerge, delay: 0.2 + i * 0.04 }}
                />
                <motion.i
                  className="l"
                  style={{ width: `${b.total ? (b.leveling / b.total) * 100 : 0}%` }}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.4, delay: 0.7 + i * 0.04 }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CountUp({ to }: { to: number }) {
  const { num } = useI18n();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || isReducedMotion()) return;
    const from = Math.round(to * 0.82);
    const controls = animate(from, to, { ...countUp(from, to), onUpdate: (v) => (el.textContent = num(v)) });
    return () => controls.stop();
  }, [to, num]);
  return <span ref={ref}>{num(to)}</span>;
}

export function isReducedMotion(): boolean {
  const pref = document.documentElement.dataset.motion;
  if (pref === "reduced") return true;
  if (pref === "full") return false;
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/* ─────────────── Rows ─────────────── */

interface RowProps {
  s: Suggestion;
  row: FoundryRow | undefined;
  why: React.ReactNode;
  cost: React.ReactNode;
  state?: "leveling" | "ready";
  list: string[];
  index: number;
}

function HelperRow({ s, row, why, cost, state, list, index }: RowProps) {
  const { t, num, one } = useI18n();
  const art = imgUrl(s.item.image);
  const pop = usePopover();
  const owned = useOwned()[s.item.id];
  const craft = row?.craft ?? null;
  const partsTitle = t(craft ? "r.partsInv" : "r.partsTitle");
  const parts = s.item.components.filter(isBuildPart);
  const open = () => useUi.getState().openItem(s.item.id, { list });
  return (
    <motion.div
      className={`row${state === "ready" ? " ready" : ""}`}
      data-state={state === "leveling" ? "leveling" : undefined}
      initial={index < 14 ? { opacity: 0, y: 8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.38, ease: ease.emerge, delay: Math.min(index * 0.028, 0.32) }}
    >
      <div className="row-art">{art && <img src={art} alt="" loading="lazy" draggable={false} />}</div>
      <div className="row-name">
        <b>{s.item.name}</b>
        <span>
          {one(s.item.category)}
          {s.item.masteryReq > 0 && ` · ${t("mr.req", { n: s.item.masteryReq })}`}
        </span>
      </div>
      <div className="row-mp nums">
        +{num(s.gain)}
        <small>
          {t("mh.ofMax", { n: num(maxMastery(s.item)) })}
        </small>
      </div>
      <div className="row-why">{why}</div>
      <div className="row-cost">{cost}</div>
      <div className="row-act">
        {parts.length > 0 && s.reason !== "finish-leveling" && (
          <>
            <button
              ref={pop.ref}
              type="button"
              className="btn btn-secondary btn-sm"
              aria-haspopup="dialog"
              aria-expanded={pop.open}
              data-tip={partsTitle}
              onClick={pop.toggle}
            >
              <Package className="i i-sm" />
              <span className="nums">
                {row?.partsOwned ?? 0}/{row?.partsTotal ?? parts.length}
              </span>
            </button>
            <Popover anchor={pop.ref} open={pop.open} onClose={pop.close} className="parts" label={partsTitle}>
              <div className="mh" style={{ padding: 0 }}>
                {partsTitle}
              </div>
              <div className="parts-grid">
                {parts.map((c) => (
                  <div key={c.id} className="pg-item">
                    <PartChip itemId={s.item.id} itemName={s.item.name} comp={c} owned={owned?.[c.id] ?? 0} craft={craft} />
                    <PartLabel name={c.name} count={c.count} />
                  </div>
                ))}
              </div>
            </Popover>
          </>
        )}
        <button type="button" className="btn btn-ghost btn-sm" onClick={open} aria-label={t("r.open")} data-tip={t("r.open")}>
          <ArrowUpRight className="i i-sm" />
          <span className="lbl">{t("r.open")}</span>
        </button>
      </div>
    </motion.div>
  );
}

function PartLabel({ name, count }: { name: string; count: number }) {
  const { part } = useI18n();
  return (
    <span className="pg-name">
      {part(name)}
      {count > 1 ? ` ×${count}` : ""}
    </span>
  );
}

function Group({ title, icon, children, count }: { title: string; icon: React.ReactNode; children: React.ReactNode; count: number }) {
  if (count === 0) return null;
  return (
    <section>
      <h3 className="group-h">
        {icon}
        {title}
        <span className="group-n nums">{count}</span>
      </h3>
      {children}
    </section>
  );
}

function Capped<T>({ items, render }: { items: T[]; render: (item: T, i: number) => React.ReactNode }) {
  const { t, num } = useI18n();
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, GROUP_CAP);
  return (
    <>
      {shown.map(render)}
      {items.length > shown.length && (
        <button type="button" className="btn btn-ghost btn-sm show-all" onClick={() => setAll(true)}>
          {t("r.showAll", { n: num(items.length) })}
        </button>
      )}
    </>
  );
}

function EmptyStrategy({ text }: { text: string }) {
  const { t } = useI18n();
  return (
    <div className="state-panel" style={{ marginTop: 24 }}>
      <div className="state-icon">
        <Check className="i" />
      </div>
      <h2>{t("mh.empty.t")}</h2>
      <p>{text}</p>
    </div>
  );
}

/* ─────────────── Easy ─────────────── */

function EasyList({ lists, byId }: { lists: Record<"finish" | "ready" | "almost" | "buy", Suggestion[]>; byId: Map<string, FoundryRow> }) {
  const i18n = useI18n();
  const { t, num } = i18n;
  const ids = [...lists.finish, ...lists.ready, ...lists.almost, ...lists.buy].map((s) => s.item.id);
  if (!ids.length) return <EmptyStrategy text={t("mh.empty.easy")} />;
  let i = 0;
  return (
    <div className="m-body">
      <div>
        <Group title={t("g.finish")} icon={<Sparkles className="i i-xs" />} count={lists.finish.length}>
          <Capped
            items={lists.finish}
            render={(s) => (
              <HelperRow
                key={s.item.id}
                s={s}
                row={byId.get(s.item.id)}
                list={ids}
                index={i++}
                state="leveling"
                why={
                  s.progress.state === "unranked" ? (
                    <span className="w1">{t("w.arsenal")}</span>
                  ) : (
                    <span className="w1">
                      <span className="mini-mbar">
                        <i style={{ width: `${(s.progress.rank / s.item.maxRank) * 100}%` }} />
                      </span>
                      {t("w.level", { r: s.progress.rank, m: s.item.maxRank })}
                    </span>
                  )
                }
                cost={<span className="cr free">{t("c.free")}</span>}
              />
            )}
          />
        </Group>
        <Group title={t("g.ready")} icon={<Hammer className="i i-xs" />} count={lists.ready.length}>
          {lists.ready.map((s) => (
            <HelperRow
              key={s.item.id}
              s={s}
              row={byId.get(s.item.id)}
              list={ids}
              index={i++}
              state="ready"
              why={
                <span className="w1 st-ready">
                  <Hammer className="i" />
                  {t(byId.get(s.item.id)?.craft ? "w.readyInv" : "w.ready")}
                </span>
              }
              cost={
                s.item.buildCredits ? (
                  <>
                    <span className="cr nums">{num(s.item.buildCredits)}</span>
                    <small>{t("c.credits")}</small>
                  </>
                ) : (
                  <span className="cr free">{t("c.free")}</span>
                )
              }
            />
          ))}
        </Group>
        <Group title={t("g.almost")} icon={<Package className="i i-xs" />} count={lists.almost.length}>
          <Capped
            items={lists.almost}
            render={(s) => {
              const craft = byId.get(s.item.id)!.craft!;
              return (
                <HelperRow
                  key={s.item.id}
                  s={s}
                  row={byId.get(s.item.id)}
                  list={ids}
                  index={i++}
                  why={
                    craft.state === "building" ? (
                      <span className="w1 st-building">
                        <Hourglass className="i" />
                        {t("st.building")}
                      </span>
                    ) : (
                      <span className="w1 st-almost">{missingText(i18n, craft)}</span>
                    )
                  }
                  cost={
                    craft.state === "building" ? (
                      <span className="cr free">{t("c.free")}</span>
                    ) : (
                      <>
                        <span className="cr nums">{num(s.item.buildCredits ?? 0)}</span>
                        <small>{t("c.credits")}</small>
                      </>
                    )
                  }
                />
              );
            }}
          />
        </Group>
        <Group title={t("g.buy")} icon={<Store className="i i-xs" />} count={lists.buy.length}>
          <Capped
            items={lists.buy}
            render={(s) => (
              <HelperRow
                key={s.item.id}
                s={s}
                row={byId.get(s.item.id)}
                list={ids}
                index={i++}
                why={
                  <span className="w1">
                    <Store className="i" />
                    {t("w.market")}
                  </span>
                }
                cost={
                  <>
                    <span className="cr nums">{num(s.credits ?? 0)}</span>
                    <small>{t("c.credits")}</small>
                  </>
                }
              />
            )}
          />
        </Group>
      </div>
    </div>
  );
}

/* ─────────────── Relics ─────────────── */

interface RelicAgg {
  name: string;
  vaulted: boolean;
  parts: { item: string; part: string; rarity: "Common" | "Uncommon" | "Rare" }[];
}

function aggregateRelics(list: Suggestion[]): RelicAgg[] {
  const map = new Map<string, RelicAgg>();
  for (const s of list) {
    for (const p of s.parts ?? []) {
      if (p.owned) continue;
      for (const r of p.relics) {
        const agg = map.get(r.name) ?? { name: r.name, vaulted: r.vaulted, parts: [] };
        agg.parts.push({ item: s.item.name, part: p.component.name, rarity: relicRarity(r) });
        map.set(r.name, agg);
      }
    }
  }
  return [...map.values()].sort((a, b) => b.parts.length - a.parts.length || a.name.localeCompare(b.name));
}

function RelicList({ list, byId }: { list: Suggestion[]; byId: Map<string, FoundryRow> }) {
  const { t } = useI18n();
  const relics = useMemo(() => aggregateRelics(list).slice(0, 8), [list]);
  if (!list.length) return <EmptyStrategy text={t("mh.empty.relics")} />;
  const ids = list.map((s) => s.item.id);
  return (
    <div className="m-body with-side">
      <div>
        <div className="rel-strip">
          {relics.map((r) => (
            <RelicCard key={r.name} r={r} />
          ))}
        </div>
        <Capped
          items={list}
          render={(s, i) => {
            const missing = (s.parts ?? []).filter((p) => !p.owned);
            const uniq = new Map<string, Source>();
            for (const p of missing) for (const r of p.relics) if (!uniq.has(r.name)) uniq.set(r.name, r);
            const tags = [...uniq.values()].sort((a, b) => b.chance - a.chance);
            return (
              <HelperRow
                key={s.item.id}
                s={s}
                row={byId.get(s.item.id)}
                list={ids}
                index={i}
                why={
                  <>
                    <span className="w1">
                      <Gem className="i" />
                      {missing.length === 1 ? t("w.relicNeed") : t("w.relicsNeed", { n: missing.length })}
                    </span>
                    <span className="relics compact">
                      {tags.slice(0, 4).map((r) => (
                        <RelicTag key={r.name} s={r} compact />
                      ))}
                      {tags.length > 4 && <span className="more nums">+{tags.length - 4}</span>}
                    </span>
                  </>
                }
                cost={
                  <>
                    <span className="cr nums">{uniq.size === 1 ? t("c.relic") : t("c.relics", { n: uniq.size })}</span>
                    <small>{t("c.inRotation")}</small>
                  </>
                }
              />
            );
          }}
        />
      </div>
      <aside className="side">
        <h3>{t("rel.title")}</h3>
        <p>{t("rel.sub")}</p>
        {relics.length ? relics.map((r) => <RelicCard key={r.name} r={r} />) : <p>{t("rel.none")}</p>}
      </aside>
    </div>
  );
}

function RelicCard({ r }: { r: RelicAgg }) {
  const { t, part } = useI18n();
  const color = { Common: "var(--bronze-400)", Uncommon: "var(--silver-400)", Rare: "var(--gold-400)" } as const;
  return (
    <div className="rel-card">
      <div className="rh">
        <b>{r.name}</b>
        <span>{r.parts.length === 1 ? t("rel.part") : t("rel.parts", { n: r.parts.length })}</span>
      </div>
      <ul>
        {r.parts.slice(0, 4).map((p, i) => (
          <li key={i}>
            <span className="dia" style={{ background: color[p.rarity] }} />
            <span className="li-name">
              {p.item} {part(p.part)}
            </span>
            <em>{t(`rar.${p.rarity}`)}</em>
          </li>
        ))}
        {r.parts.length > 4 && <li className="li-more nums">+{r.parts.length - 4}</li>}
      </ul>
    </div>
  );
}

/* ─────────────── Platinum ─────────────── */

function PlatList({ list, byId }: { list: Suggestion[]; byId: Map<string, FoundryRow> }) {
  const { t, num } = useI18n();
  const ordered = useMemo(() => [...list].sort((a, b) => b.gain - a.gain), [list]);
  const slugs = useMemo(() => ordered.map((s) => s.marketSlug!).filter(Boolean), [ordered]);
  const queue = usePriceQueue(slugs, true);
  const prices = useQueries({
    queries: slugs.map((slug) => ({
      queryKey: ["price", slug],
      queryFn: () => backend.marketPrice(slug),
      enabled: false,
    })),
  });
  const bySlug = new Map<string, MarketPrice | undefined>();
  prices.forEach((p, i) => bySlug.set(slugs[i]!, p.data));

  const sorted = useMemo(() => {
    const mpp = (s: Suggestion) => {
      const p = bySlug.get(s.marketSlug!);
      return p?.sell ? s.gain / p.sell : -1;
    };
    return [...ordered].sort((a, b) => {
      const pa = bySlug.get(a.marketSlug!);
      const pb = bySlug.get(b.marketSlug!);
      // Priced with sellers first (best value on top), then no sellers, then still loading.
      const ra = pa ? (pa.sell ? 0 : 1) : 2;
      const rb = pb ? (pb.sell ? 0 : 1) : 2;
      return ra - rb || mpp(b) - mpp(a) || b.gain - a.gain;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordered, prices.map((p) => p.dataUpdatedAt).join()]);

  if (!list.length) return <EmptyStrategy text={t("mh.empty.plat")} />;
  const ids = sorted.map((s) => s.item.id);
  return (
    <div className="m-body">
      <div>
        {queue.running && (
          <div className="pricing nums">
            <HandCoins className="i i-xs" />
            {t("c.pricing", { a: num(queue.done), b: num(queue.total) })}
            <span className="pricing-bar">
              <i style={{ transform: `scaleX(${queue.total ? queue.done / queue.total : 0})` }} />
            </span>
          </div>
        )}
        <Capped
          items={sorted}
          render={(s, i) => {
            const p = bySlug.get(s.marketSlug!);
            return (
              <motion.div key={s.item.id} layout="position" transition={spring.ui}>
                <HelperRow
                  s={s}
                  row={byId.get(s.item.id)}
                  list={ids}
                  index={i}
                  why={
                    <span className="w1">
                      <Coins className="i" />
                      {p?.sell ? t("w.mpp", { n: num(s.gain / p.sell) }) : "—"}
                    </span>
                  }
                  cost={
                    !p ? (
                      <span className="skeleton skel-price" />
                    ) : p.sell == null ? (
                      <span className="na">{t("c.na")}</span>
                    ) : (
                      <>
                        <span className="pv nums">
                          {num(p.sell)}
                          <small>p</small>
                        </span>
                        <small>{t("c.set")}</small>
                      </>
                    )
                  }
                />
              </motion.div>
            );
          }}
        />
      </div>
    </div>
  );
}

/* ─────────────── Celebration ─────────────── */

function Celebration({ mr, items, mp }: { mr: number; items: number; mp: number }) {
  const { t, num } = useI18n();
  const motes = useMemo(() => burstMotes(18, 130), []);
  return (
    <div className="page">
      <div className="scroll">
        <div className="celebrate">
          <div className="cel-stage">
            <motion.div className="rays" variants={rays} initial="hidden" animate="visible" />
            <div className="halo" />
            {motes.map((m, i) => (
              <motion.span key={i} className="mote" custom={m} variants={mote} initial="hidden" animate="visible" />
            ))}
            <motion.div variants={sealStamp} initial="hidden" animate="visible">
              <Seal mr={mr} size="lg" />
            </motion.div>
          </div>
          <motion.h2 custom={0} variants={celebrateText} initial="hidden" animate="visible">
            {t("cel.title")}
          </motion.h2>
          <motion.p custom={1} variants={celebrateText} initial="hidden" animate="visible">
            {t("cel.body")}
          </motion.p>
          <motion.div className="cel-stats" custom={2} variants={celebrateText} initial="hidden" animate="visible">
            <div>
              <b className="nums">{num(items)}</b>
              <span>{t("cel.items")}</span>
            </div>
            <div>
              <b className="nums">{num(mp)}</b>
              <span>{t("cel.mp")}</span>
            </div>
            <div>
              <b className="nums">{mr > 30 ? `L${mr - 30}` : mr}</b>
              <span>{t("cel.mr")}</span>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

/* ─────────────── Skeleton ─────────────── */

function MasterySkeleton() {
  return (
    <div className="page">
      <div className="m-wrap">
        <div className="skeleton" style={{ width: 260, height: 26 }} />
        <div className="sk-card" style={{ height: 168, borderRadius: "10px 22px 10px 22px" }} />
        <div className="skeleton" style={{ width: 420, height: 38 }} />
      </div>
      <div className="m-scroll" style={{ paddingTop: 16 }}>
        <div className="m-body">
          <div>
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="sk-card" style={{ height: 72, marginBottom: 6, flexDirection: "row", alignItems: "center", gap: 14 }}>
                <div className="skeleton" style={{ width: 48, height: 48, borderRadius: "50%" }} />
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 7 }}>
                  <div className="skeleton" style={{ width: "30%", height: 13 }} />
                  <div className="skeleton" style={{ width: "18%", height: 10 }} />
                </div>
                <div className="skeleton" style={{ width: 80, height: 16 }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

