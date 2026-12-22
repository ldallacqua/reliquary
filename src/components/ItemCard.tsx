// Foundry card and the owned-part chip. Hover, lock-on brackets and art lift are CSS (app.css),
// so hundreds of cards cost nothing at rest; React only re-renders the card whose marks changed.

import { CircleCheck, Hammer, Hourglass, Star, Vault } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import { imgUrl } from "@/lib/backend";
import type { CraftInfo, PartState } from "@/lib/craft";
import type { FoundryRow } from "@/lib/foundry";
import { isBuildPart } from "@/lib/helper";
import { useI18n, type I18n, type StringKey } from "@/lib/i18n";
import { maxMastery } from "@/lib/mastery";
import { useUser } from "@/lib/store";
import type { Component } from "@/lib/types";
import type { Rect } from "@/lib/ui";
import { Ring, useAnnounce } from "./primitives";

const MAX_CHIPS = 5;

/* ─────────────── Part chip: click cycles 0 → count, unless the inventory is read from the game ─────────────── */

export const PartChip = memo(function PartChip({
  itemId,
  itemName,
  comp,
  owned,
  large = false,
  craft = null,
  onOpen,
}: {
  itemId: string;
  itemName: string;
  comp: Component;
  owned: number;
  large?: boolean;
  /** Set when the amounts come from the inventory: the chip then shows them and marks nothing. */
  craft?: CraftInfo | null;
  /** What a click does on such a chip. */
  onOpen?: () => void;
}) {
  const { t, part } = useI18n();
  const [ping, setPing] = useState(0);
  const full = owned >= comp.count;
  const name = part(comp.name);
  const state: PartState = (!full && craft?.parts[comp.id]) || "none";
  const tip = craft
    ? readTip(t, name, comp.count, owned, state)
    : full
    ? t("chip.full", { p: name })
    : owned > 0
      ? t("chip.partial", { p: name, a: owned, b: comp.count })
      : t("chip.missing", { p: name });

  const onClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = owned >= comp.count ? 0 : owned + 1;
    useUser.getState().setOwned(itemId, comp.id, next);
    if (next > owned) setPing((p) => p + 1);
    useAnnounce.getState().say(t(next >= comp.count ? "sr.marked" : "sr.unmarked", { part: `${itemName} ${name}` }));
  };

  const src = imgUrl(comp.image);
  const face = (
    <>
      {src ? (
        <img src={src} alt="" loading="lazy" draggable={false} onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
      ) : null}
      {comp.count > 1 && (
        <>
          <span className="mult nums">×{comp.count}</span>
          <span className="pips">
            {Array.from({ length: Math.min(comp.count, 4) }, (_, i) => (
              <i key={i} className={i < owned ? "on" : ""} />
            ))}
          </span>
        </>
      )}
      <span className="badge">
        <svg viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path pathLength={1} d="M2.6 6.3 5 8.6l4.4-5" stroke="#06070c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      {ping > 0 && (
        <span
          key={ping}
          className="ping"
          style={full ? undefined : { borderColor: "rgb(70 217 144 / .6)" }}
          onAnimationEnd={() => setPing(0)}
        />
      )}
    </>
  );
  const attrs = { "data-own": owned, "data-full": full ? 1 : 0, "aria-label": tip, "data-tip": tip };
  // Not a button: on a card the whole card opens the details, for the keyboard too.
  if (craft)
    return (
      <span className={`chip is-read${large ? " lg" : ""}`} role="img" data-part={state} onClick={onOpen} {...attrs}>
        {face}
      </span>
    );
  return (
    <button type="button" className={`chip${large ? " lg" : ""}`} aria-pressed={full} onClick={onClick} {...attrs}>
      {face}
    </button>
  );
});

function readTip(t: I18n["t"], p: string, count: number, have: number, state: PartState): string {
  if (state !== "none") return t(`chip.${state}` as StringKey, { p });
  if (count > 1) return t("chip.hasN", { p, a: have, b: count });
  return t(have >= count ? "chip.has" : "chip.lacks", { p });
}

/* ─────────────── Card ─────────────── */

export type CardState = "mastered" | "leveling" | "unmastered";

export function cardState(row: FoundryRow, hasProfile: boolean): CardState {
  if (!hasProfile) return "unmastered";
  return row.progress.state === "unranked" ? "unmastered" : row.progress.state;
}

function rectOf(el: Element | null | undefined): Rect | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

interface CardProps {
  row: FoundryRow;
  owned: Record<string, number> | undefined;
  selected: boolean;
  hasProfile: boolean;
  onOpen: (id: string, from: Rect | null) => void;
}

function ItemCardImpl({ row, owned, selected, hasProfile, onOpen }: CardProps) {
  const { t, num, one } = useI18n();
  const { item, progress } = row;
  const st = cardState(row, hasProfile);
  const ready = row.ready && (hasProfile || row.craft != null);
  const artRef = useRef<HTMLImageElement>(null);
  const [sweep, setSweep] = useState(0);
  const wasReady = useRef(ready);

  useEffect(() => {
    if (ready && !wasReady.current) {
      setSweep((s) => s + 1);
      useAnnounce.getState().say(t("sr.ready", { item: item.name }));
    }
    wasReady.current = ready;
  }, [ready, item.name, t]);

  const parts = item.components.filter(isBuildPart);
  const shown = parts.length > MAX_CHIPS ? parts.slice(0, MAX_CHIPS - 1) : parts;
  const hidden = parts.length - shown.length;
  const full = maxMastery(item);
  const fav = row.favorite;
  const favLabel = fav ? t("fav.remove") : t("fav.add");

  const star = (
    <button
      type="button"
      className="star"
      aria-pressed={fav}
      aria-label={favLabel}
      data-tip={favLabel}
      onClick={(e) => {
        e.stopPropagation();
        useUser.getState().toggleFavorite(item.id);
      }}
    >
      <Star className="i i-sm" />
    </button>
  );

  const ringLabel = !hasProfile ? "?" : st === "unmastered" ? "–" : progress.rank;
  const ringValue = hasProfile ? progress.rank / item.maxRank : 0;
  const ringAria = hasProfile ? t("a11y.ring", { r: progress.rank, m: item.maxRank }) : undefined;
  const open = () => onOpen(item.id, rectOf(artRef.current));
  const art = imgUrl(item.image);

  return (
    <article
      className={`card${ready ? " is-ready" : ""}${selected ? " is-selected" : ""}`}
      data-state={st}
      data-id={item.id}
    >
      <span className="br tl" />
      <span className="br tr" />
      <span className="br brr" />
      <span className="br bl" />
      <div className="c-top">
        {star}
        {item.vaulted && (
          <span className="tag tag-vault">
            <Vault className="i i-xs" />
            {t("tag.vaulted")}
          </span>
        )}
        <Ring value={ringValue} label={ringLabel} ariaLabel={ringAria} />
      </div>
      <div className="art-wrap">
        <div className="art-glow" />
        {art ? (
          <img ref={artRef} className="art" src={art} alt="" loading="lazy" draggable={false} decoding="async" />
        ) : (
          <div className="art-fallback" />
        )}
      </div>
      <div className="c-body">
        <div className="c-name">
          <button type="button" className="c-open" onClick={open}>
            {item.name}
          </button>
        </div>
        <div className="c-meta">
          {one(item.category)}
          {item.masteryReq > 0 && ` · ${t("mr.req", { n: item.masteryReq })}`}
        </div>
        {parts.length > 0 && (
          <div className="c-parts" aria-label={t("a11y.parts", { a: row.partsOwned, b: row.partsTotal })}>
            {shown.map((c) => (
              <PartChip key={c.id} itemId={item.id} itemName={item.name} comp={c} owned={owned?.[c.id] ?? 0} craft={row.craft} onOpen={open} />
            ))}
            {hidden > 0 && (
              <button type="button" className="chip chip-more nums" data-tip={t("chip.more", { n: hidden })} onClick={open}>
                +{hidden}
              </button>
            )}
            <span className={`c-count nums${row.partsOwned === row.partsTotal ? " full" : ""}`}>
              <b key={row.partsOwned} className="bump">
                {row.partsOwned}
              </b>
              /{row.partsTotal}
            </span>
          </div>
        )}
        <div className="c-foot">
          <StateLine row={row} hasProfile={hasProfile} ready={ready} />
          {!hasProfile ? (
            <span className="c-mp done nums">{t("mp.total", { n: num(full) })}</span>
          ) : st === "mastered" ? (
            <span className="c-mp done nums">{t("mp.total", { n: num(full) })}</span>
          ) : st === "leveling" ? (
            <span className="c-mp nums">{t("mp.left", { n: num(progress.remaining) })}</span>
          ) : (
            <span className="c-mp gain nums">{t("mp.gain", { n: num(full) })}</span>
          )}
        </div>
      </div>
      <div className="c-side">
        <Ring size={32} value={ringValue} label={ringLabel} ariaLabel={ringAria} />
        {star}
      </div>
      {sweep > 0 && <span key={sweep} className="sweep" onAnimationEnd={() => setSweep(0)} />}
    </article>
  );
}

function StateLine({ row, hasProfile, ready }: { row: FoundryRow; hasProfile: boolean; ready: boolean }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { progress, item, craft } = row;
  if (ready)
    return (
      <span className="c-state st-ready swap-in" key="ready">
        <Hammer className="i hammer-in" />
        {t("st.ready")}
      </span>
    );
  if (progress.state === "mastered")
    return (
      <span className="c-state st-mastered">
        <CircleCheck className="i" />
        {t("st.mastered")}
      </span>
    );
  if (progress.state === "leveling")
    return (
      <span className="c-state st-leveling">
        <span className="minibar">
          <i style={{ transform: `scaleX(${progress.rank / item.maxRank})` }} />
        </span>
        {t("st.rank", { r: progress.rank, m: item.maxRank })}
      </span>
    );
  if (craft?.state === "building")
    return (
      <span className="c-state st-building swap-in" key="building">
        <Hourglass className="i" />
        {t("st.building")}
      </span>
    );
  if (craft?.inArsenal)
    return (
      <span className="c-state swap-in" key="arsenal">
        {t("st.arsenal")}
      </span>
    );
  if (craft?.state === "almost" || craft?.state === "blueprint") {
    const text = missingText(i18n, craft);
    return (
      <span className={`c-state swap-in${craft.state === "almost" ? " st-almost" : ""}`} key={craft.state} data-tip={text}>
        <span className="st-txt">{text}</span>
      </span>
    );
  }
  if (!hasProfile) return <span className="c-state">—</span>;
  return (
    <span className="c-state swap-in" key="unranked">
      {t("st.unranked")}
    </span>
  );
}

/** The one thing an item is short of, in a few words. */
export function missingText({ t, num, part }: I18n, craft: CraftInfo): string {
  const m = craft.missing[0];
  if (!m) return "";
  if (m.kind === "credits") return t("st.missingCredits", { n: num(m.need - m.have) });
  if (m.kind === "rank") return t("st.missingRank", { n: m.need });
  const p = part(m.component!.name);
  if (craft.parts[m.component!.id] === "buildable") return t("st.buildFirst", { p });
  return m.need > 1 ? t("st.missingN", { p, a: num(m.have), b: num(m.need) }) : t("st.missing", { p });
}

export const ItemCard = memo(
  ItemCardImpl,
  (a, b) =>
    a.row.item === b.row.item &&
    a.row.progress.xp === b.row.progress.xp &&
    a.row.partsOwned === b.row.partsOwned &&
    a.row.ready === b.row.ready &&
    a.row.craft === b.row.craft &&
    a.row.favorite === b.row.favorite &&
    a.owned === b.owned &&
    a.selected === b.selected &&
    a.hasProfile === b.hasProfile &&
    a.onOpen === b.onOpen,
);

/* ─────────────── Skeleton card ─────────────── */

export function SkeletonCard({ compact }: { compact: boolean }) {
  if (compact)
    return (
      <div className="sk-card" style={{ flexDirection: "row", alignItems: "center" }}>
        <div className="skeleton" style={{ width: 56, height: 56, borderRadius: 12 }} />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 7 }}>
          <div className="skeleton" style={{ width: "55%", height: 13 }} />
          <div className="skeleton" style={{ width: "35%", height: 10 }} />
        </div>
      </div>
    );
  return (
    <div className="sk-card">
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <div className="skeleton" style={{ width: 22, height: 22 }} />
        <div className="skeleton" style={{ width: 34, height: 34, borderRadius: "50%" }} />
      </div>
      <div className="skeleton" style={{ alignSelf: "center", width: "46%", height: "calc(var(--art-h) - 44px)", borderRadius: "40%" }} />
      <div className="skeleton" style={{ width: "62%", height: 14, marginTop: 4 }} />
      <div className="skeleton" style={{ width: "40%", height: 10 }} />
      <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton" style={{ width: 34, height: 34 }} />
        ))}
      </div>
      <div className="skeleton" style={{ width: "50%", height: 10, marginTop: "auto" }} />
    </div>
  );
}
