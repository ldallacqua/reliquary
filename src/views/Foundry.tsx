// Foundry: every masterable item, with the parts you have (read from the game, or marked by you). Virtualised grid (rows of N cards).

import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowDownWideNarrow,
  Check,
  ChevronDown,
  CloudOff,
  FileSearch,
  Info,
  LayoutGrid,
  RotateCcw,
  Rows3,
  Search,
  Star,
  Vault,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { InventoryButton } from "@/components/Inventory";
import { ItemCard, SkeletonCard } from "@/components/ItemCard";
import { Popover, useMedia, usePopover } from "@/components/primitives";
import { useAppData } from "@/lib/data";
import {
  activeFilterCount,
  filterRows,
  MAIN_TABS,
  MORE_TABS,
  noFilters,
  SORT_KEYS,
  tabCounts,
  type FoundryTab,
  type ToggleFilter,
} from "@/lib/foundry";
import { useI18n, type StringKey } from "@/lib/i18n";
import type { MasteryState } from "@/lib/mastery";
import { ease, entrance, spring } from "@/lib/motion";
import { useUser } from "@/lib/store";
import { useUi, type Rect } from "@/lib/ui";

const STATE_CHIPS: [MasteryState, string, string][] = [
  ["mastered", "gold", "var(--gold-400)"],
  ["leveling", "lumen", "var(--lumen-400)"],
  ["unranked", "neutral", "var(--unm)"],
];
const TOGGLE_CHIPS: [ToggleFilter, string][] = [
  ["prime", "lumen"],
  ["vaulted", "vault"],
  ["favorites", "gold"],
];

/** With the inventory the question is what can be built; with the player's marks, where they left some. */
const READ_CHIPS: [ToggleFilter, string][] = [
  ["buildable", "verdant"],
  ["almost", "gold"],
];
const MARKED_CHIPS: [ToggleFilter, string][] = [["owned", "verdant"]];

export function Foundry() {
  const { t, tc } = useI18n();
  const { catalog, rows, hasProfile, owned: ownedMap, inventory } = useAppData();
  const picked = useUi((s) => s.filters);
  // Filters that need the other source of parts wait, off, until it is back.
  const filters = useMemo(
    () => ({ ...picked, ...(inventory ? { owned: false } : { buildable: false, almost: false }) }),
    [picked, inventory],
  );
  const setFilters = useUi((s) => s.setFilters);
  const openItemId = useUi((s) => s.openItemId);
  const setOnboarding = useUi((s) => s.setOnboarding);
  const density = useUser((s) => s.density);

  const list = useMemo(() => filterRows(rows, filters, hasProfile), [rows, filters, hasProfile]);
  const counts = useMemo(() => tabCounts(rows), [rows]);
  const listIds = useRef<string[]>([]);
  listIds.current = list.map((r) => r.item.id);

  const onOpen = useCallback((id: string, from: Rect | null) => {
    useUi.getState().openItem(id, { list: listIds.current, from });
  }, []);

  const loading = catalog.isPending;
  const failed = catalog.isError && !catalog.data;

  return (
    <div className="page">
      <motion.div className="f-head" variants={{ enter: { opacity: 0, y: 10 }, center: { opacity: 1, y: 0 } }}>
        <div className="f-row1">
          <h1 className="page-title">{t("foundry.title")}</h1>
          <Tabs tab={filters.tab} counts={counts} onTab={(tab) => setFilters({ tab })} />
          {!failed && !loading && <InventoryButton />}
          <SearchBox value={filters.query} onChange={(query) => setFilters({ query })} />
        </div>
        <div className="f-row2" role="toolbar" aria-label={t("sort.label")}>
          {hasProfile &&
            STATE_CHIPS.map(([s, tone, dot]) => {
              const on = filters.states.includes(s);
              return (
                <FilterChip
                  key={s}
                  on={on}
                  tone={tone}
                  label={t(`f.${s}` as StringKey)}
                  dot={dot}
                  onClick={() =>
                    setFilters({ states: on ? filters.states.filter((x) => x !== s) : [...filters.states, s] })
                  }
                />
              );
            })}
          {hasProfile && <span className="fsep" />}
          {[...(inventory ? READ_CHIPS : MARKED_CHIPS), ...TOGGLE_CHIPS].map(([k, tone]) => (
            <FilterChip
              key={k}
              on={filters[k]}
              tone={tone}
              label={t(`f.${k}` as StringKey)}
              icon={k === "favorites" ? <Star className="i i-xs" /> : k === "vaulted" ? <Vault className="i i-xs" /> : undefined}
              onClick={() => setFilters({ [k]: !filters[k] })}
            />
          ))}
          <div className="f-right">
            {!loading && !failed && <span className="result-count nums">{tc("results", list.length)}</span>}
            <SortMenu />
            <DensityToggle />
          </div>
        </div>
      </motion.div>
      {!hasProfile && !loading && (
        <div className="banner" style={{ marginTop: 12 }}>
          <Info className="i i-sm" />
          <span>{t("banner.noProfile")}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOnboarding(true)}>
            {t("banner.connect")}
          </button>
        </div>
      )}
      {catalog.data && catalog.refresh.isError && (
        <div className="banner warn" style={{ marginTop: 12 }}>
          <CloudOff className="i i-sm" />
          <span>{t("banner.catalogStale", { date: new Date(catalog.data.builtAt).toLocaleDateString() })}</span>
        </div>
      )}
      {failed ? (
        <CatalogError message={catalog.error?.message ?? ""} onRetry={() => void catalog.refetch()} />
      ) : (
        <Grid
          rows={list}
          loading={loading}
          compact={density === "compact"}
          hasProfile={hasProfile}
          ownedMap={ownedMap}
          openItemId={openItemId}
          onOpen={onOpen}
          waveKey={`${filters.tab}|${filters.states.join()}|${filters.owned}${filters.prime}${filters.vaulted}${filters.favorites}${filters.buildable}${filters.almost}|${filters.sort}|${density}`}
        />
      )}
    </div>
  );
}

/* ─────────────── Tabs with a travelling ink ─────────────── */

/**
 * Active-tab underline. The gem is its own fixed-size element so it slides between tabs without being
 * stretched by the line's layout animation, and sits centered on the line.
 */
function TabInk() {
  return (
    <>
      <motion.span layoutId="tab-ink" className="tab-ink" style={{ left: 8, right: 8 }} transition={spring.snap} />
      <motion.span layoutId="tab-gem" className="tab-gem" style={{ rotate: 45 }} transition={spring.snap} />
    </>
  );
}

function Tabs({ tab, counts, onTab }: { tab: FoundryTab; counts: Partial<Record<FoundryTab, number>>; onTab: (t: FoundryTab) => void }) {
  const { t, cat, num } = useI18n();
  const more = usePopover();
  const inMore = (MORE_TABS as string[]).includes(tab);
  const wide = useMedia("(min-width: 1440px)");
  // At 1280 the Modular tab moves into More so pt-BR still fits on one row.
  const main: readonly FoundryTab[] = wide ? MAIN_TABS : MAIN_TABS.filter((x) => x !== "modular");
  const moreTabs: FoundryTab[] = wide ? MORE_TABS : ["modular", ...MORE_TABS];
  const moreSelected = !main.includes(tab);

  return (
    <div className="tabs" role="tablist" aria-label={t("foundry.title")}>
      {main.map((id) => (
        <button key={id} role="tab" type="button" className="tab" aria-selected={tab === id} onClick={() => onTab(id)}>
          {t(`tab.${id}` as StringKey)}
          {tab === id && <TabInk />}
        </button>
      ))}
      <button
        ref={more.ref}
        role="tab"
        type="button"
        className="tab"
        aria-haspopup="menu"
        aria-expanded={more.open}
        aria-selected={moreSelected}
        onClick={more.toggle}
      >
        {moreSelected || inMore ? cat(tab as never) : t("tab.more")}
        <ChevronDown className="i i-xs" />
        {moreSelected && <TabInk />}
      </button>
      <Popover anchor={more.ref} open={more.open} onClose={more.close} align="start" label={t("tab.more")}>
        {moreTabs.map((id) => (
          <button
            key={id}
            type="button"
            role="menuitemradio"
            aria-checked={tab === id}
            className={`mi${tab === id ? " on" : ""}`}
            onClick={() => {
              onTab(id);
              more.close();
            }}
          >
            {cat(id as never)}
            <span className="cnt nums">{num(counts[id] ?? 0)}</span>
          </button>
        ))}
      </Popover>
    </div>
  );
}

/* ─────────────── Search ─────────────── */

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
      if ((e.key === "/" && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f")) {
        e.preventDefault();
        ref.current?.focus();
        ref.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <label className="search">
      <span className="sr">{t("search.ph")}</span>
      <Search className="i i-sm" />
      <input
        ref={ref}
        type="search"
        placeholder={t("search.ph")}
        value={value}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.stopPropagation();
            onChange("");
          }
        }}
      />
      {value ? (
        <button type="button" className="clear" aria-label={t("search.clear")} onClick={() => onChange("")}>
          <X className="i i-sm" />
        </button>
      ) : (
        <span className="kbd">/</span>
      )}
    </label>
  );
}

/* ─────────────── Filter chip ─────────────── */

function FilterChip({
  on,
  tone,
  label,
  dot,
  icon,
  onClick,
}: {
  on: boolean;
  tone: string;
  label: string;
  dot?: string;
  icon?: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button type="button" className="fchip" data-tone={tone} aria-pressed={on} onClick={onClick}>
      <span className="chk">
        <Check className="i i-xs" />
      </span>
      {dot ? <span className="dot" style={{ background: dot }} /> : icon}
      {label}
    </button>
  );
}

/* ─────────────── Sort + density ─────────────── */

function SortMenu() {
  const { t } = useI18n();
  const sort = useUi((s) => s.filters.sort);
  const setFilters = useUi((s) => s.setFilters);
  const pop = usePopover();
  return (
    <>
      <button ref={pop.ref} type="button" className="dd" aria-haspopup="menu" aria-expanded={pop.open} onClick={pop.toggle}>
        <ArrowDownWideNarrow className="i i-xs" />
        {t("sort.label")}: <b>{t(`sort.${sort}` as StringKey)}</b>
        <ChevronDown className="i i-xs" />
      </button>
      <Popover anchor={pop.ref} open={pop.open} onClose={pop.close} label={t("sort.label")}>
        <div className="mh">{t("sort.label")}</div>
        {SORT_KEYS.map((k) => (
          <button
            key={k}
            type="button"
            role="menuitemradio"
            aria-checked={sort === k}
            className={`mi${sort === k ? " on" : ""}`}
            onClick={() => {
              setFilters({ sort: k });
              pop.close();
            }}
          >
            {t(`sort.${k}` as StringKey)}
            {sort === k && <Check className="i i-sm" />}
          </button>
        ))}
      </Popover>
    </>
  );
}

function DensityToggle() {
  const { t } = useI18n();
  const density = useUser((s) => s.density);
  const set = useUser((s) => s.set);
  return (
    <div className="seg icons" role="group" aria-label={t("density.label")}>
      {(
        [
          ["gallery", LayoutGrid],
          ["compact", Rows3],
        ] as const
      ).map(([d, Icon]) => (
        <button
          key={d}
          type="button"
          aria-pressed={density === d}
          aria-label={t(`density.${d}`)}
          data-tip={t(`density.${d}`)}
          onClick={() => set({ density: d })}
        >
          {density === d && <motion.span layoutId="dens-thumb" className="thumb" style={{ inset: 0, top: 0 }} transition={spring.snap} />}
          <Icon className="i i-sm" style={{ position: "relative" }} />
        </button>
      ))}
    </div>
  );
}

/* ─────────────── Virtualised grid ─────────────── */

interface GridProps {
  rows: ReturnType<typeof filterRows>;
  loading: boolean;
  compact: boolean;
  hasProfile: boolean;
  ownedMap: Record<string, Record<string, number>>;
  openItemId: string | null;
  onOpen: (id: string, from: Rect | null) => void;
  waveKey: string;
}

function Grid({ rows, loading, compact, hasProfile, ownedMap, openItemId, onOpen, waveKey }: GridProps) {
  const { t } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const xl = useMedia("(min-width: 1920px)");
  const filters = useUi((s) => s.filters);
  const setFilters = useUi((s) => s.setFilters);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const cs = getComputedStyle(el);
      setWidth(el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const minW = compact ? 380 : 272;
  const colGap = compact ? 12 : 16;
  const rowGap = compact ? 8 : 16;
  const cardH = compact ? 76 : xl ? 264 : 244;
  const cols = Math.max(1, Math.floor((width + colGap) / (minW + colGap)));
  const rowCount = loading ? 4 : Math.ceil(rows.length / cols);

  const virt = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => cardH + rowGap,
    overscan: 2,
    paddingStart: 14,
    paddingEnd: 40,
  });

  // Re-measure when the row height changes (density or the 1920 breakpoint).
  useEffect(() => virt.measure(), [cardH, rowGap, virt]);

  // Entrance wave: plays for the first visible batch after a tab/filter/sort change, never on scroll.
  const [wave, setWave] = useState({ key: waveKey, live: true });
  if (wave.key !== waveKey) setWave({ key: waveKey, live: true });
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
    const id = setTimeout(() => setWave((w) => ({ ...w, live: false })), 900);
    return () => clearTimeout(id);
  }, [waveKey]);
  const visibleRows = Math.ceil((scrollRef.current?.clientHeight ?? 800) / (cardH + rowGap)) + 1;
  const batch = Math.min(entrance.maxItems, cols * visibleRows);

  const empty = !loading && rows.length === 0;
  const af = activeFilterCount(filters);

  return (
    <div className="scroll f-scroll" ref={scrollRef} style={{ paddingTop: 0, paddingBottom: 0 }}>
      {empty ? (
        <motion.div className="state-panel" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.38, ease: ease.emerge }}>
          <div className="state-icon">
            <FileSearch className="i" />
          </div>
          <h2>{filters.query ? t("empty.title", { q: filters.query }) : t("empty.titleF")}</h2>
          <p>{t("empty.body")}</p>
          <div className="state-actions">
            {filters.query && (
              <button type="button" className="btn btn-secondary" onClick={() => setFilters({ query: "" })}>
                {t("empty.clearSearch")}
              </button>
            )}
            {(af > 0 || filters.tab !== "all") && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setFilters(noFilters)}
              >
                {t("empty.clearFilters")}
              </button>
            )}
          </div>
        </motion.div>
      ) : (
        <div key={wave.key} style={{ height: virt.getTotalSize(), position: "relative" }}>
          {virt.getVirtualItems().map((vr) => (
            <div
              key={vr.key}
              className={`grid${compact ? " compact" : ""}`}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 0,
                transform: `translateY(${vr.start}px)`,
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                gridAutoRows: cardH,
              }}
            >
              {Array.from({ length: cols }, (_, c) => {
                const index = vr.index * cols + c;
                if (loading) return <SkeletonCard key={c} compact={compact} />;
                const row = rows[index];
                if (!row) return null;
                const delay =
                  wave.live && index < batch ? Math.min((vr.index + c) * entrance.step, entrance.maxDelay) : null;
                return (
                  <motion.div
                    key={row.item.id}
                    className="cell"
                    initial={delay == null ? false : { opacity: 0, y: 14, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.46, ease: ease.emerge, delay: delay ?? 0 }}
                  >
                    <ItemCard
                      row={row}
                      owned={ownedMap[row.item.id]}
                      selected={openItemId === row.item.id}
                      hasProfile={hasProfile}
                      onOpen={onOpen}
                    />
                  </motion.div>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function CatalogError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <div className="scroll">
      <div className="state-panel">
        <div className="state-icon danger">
          <CloudOff className="i" />
        </div>
        <h2>{t("err.catalog.t")}</h2>
        <p>{t("err.catalog.b")}</p>
        <div className="state-actions">
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            <RotateCcw className="i i-sm" />
            {t("err.retry")}
          </button>
        </div>
        {message && (
          <details className="details">
            <summary>{t("err.details")}</summary>
            <pre>{message}</pre>
          </details>
        )}
      </div>
    </div>
  );
}
