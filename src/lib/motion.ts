// Reliquary motion language.
//
// One rhythm for the whole app: things *emerge* (expo-out), *glide* away (in-out),
// and anything the user touches answers with a spring. Ambient motion is slow and
// rare; foreground motion is quick and physical. Every preset has a reduced-motion
// twin (opacity only, no travel, no stagger), so use `useMotionPresets()` in components
// instead of importing the raw presets when a reduced alternative matters.
//
// Only dependency: `motion` (import from "motion/react").
// CSS mirror: tokens.css (--ease-*, --duration-*, --ease-spring-* as linear()).

import { useReducedMotion } from "motion/react";
import type { TargetAndTransition, Transition, Variant, Variants } from "motion/react";

/* ───────────────────────────── Primitives ───────────────────────────── */

export type Bezier = readonly [number, number, number, number];

export const ease = {
  /** Entrances, reveals, count-ups. Expo out: fast start, long soft landing. */
  emerge: [0.16, 1, 0.3, 1] as Bezier,
  /** Exits and crossfades. Symmetric, never draws attention. */
  glide: [0.65, 0, 0.35, 1] as Bezier,
  /** Colour, glow and opacity micro-changes on hover/focus. */
  sharp: [0.2, 0, 0, 1] as Bezier,
  /** Things leaving for good (dismissed sheet, removed filter chip). */
  depart: [0.5, 0, 0.75, 0] as Bezier,
} as const;

/** Seconds. Mirrors --duration-* in tokens.css. */
export const duration = {
  instant: 0.09,
  fast: 0.16,
  base: 0.24,
  slow: 0.38,
  slower: 0.6,
  /** Count-ups and the celebration. */
  epic: 1.1,
} as const;

/**
 * Springs. Values are mirrored as CSS `linear()` curves in tokens.css
 * (--ease-spring-<name> with --duration-spring-<name>), so CSS-only hovers feel identical.
 */
export const spring = {
  /** Indicators that travel (tab underline, nav pill, segmented thumb). No overshoot. ~214ms. */
  snap: { type: "spring", stiffness: 560, damping: 34, mass: 0.6 },
  /** Buttons, cards, popovers, general UI. Critically damped. ~307ms. */
  ui: { type: "spring", stiffness: 400, damping: 32, mass: 0.7 },
  /** Confirmations: chip check, favourite star, owned pip. ~22% overshoot. ~393ms. */
  pop: { type: "spring", stiffness: 700, damping: 16, mass: 0.5 },
  /** The item drawer and the settings sheet. Weighty, no bounce. ~519ms. */
  sheet: { type: "spring", stiffness: 320, damping: 36, mass: 0.9 },
  /** Large panels settling, the celebration seal. Tiny overshoot. ~620ms. */
  soft: { type: "spring", stiffness: 170, damping: 22, mass: 1 },
} as const satisfies Record<string, Transition>;

/** Short tween helpers. */
export const tween = {
  fade: { duration: duration.base, ease: ease.sharp },
  enter: { duration: duration.slow, ease: ease.emerge },
  exit: { duration: duration.fast, ease: ease.glide },
} as const satisfies Record<string, Transition>;

/* ───────────────────────────── Pages ───────────────────────────── */

/**
 * Page transition between top-level views. `custom` = direction of travel in the nav order
 * (+1 moving right, -1 moving left). Use with <AnimatePresence mode="popLayout" custom={dir}>.
 */
export const page: Variants = {
  enter: (dir: number = 1) => ({ opacity: 0, x: 28 * dir, filter: "blur(6px)" }),
  center: {
    opacity: 1,
    x: 0,
    filter: "blur(0px)",
    transition: { duration: 0.42, ease: ease.emerge, when: "beforeChildren", staggerChildren: 0.04 },
  },
  exit: (dir: number = 1) => ({
    opacity: 0,
    x: -16 * dir,
    filter: "blur(4px)",
    transition: { duration: duration.fast, ease: ease.glide },
  }),
};

/** Header blocks inside a page (toolbar, summary band). Inherits the page stagger. */
export const pageChild: Variants = {
  enter: { opacity: 0, y: 10 },
  center: { opacity: 1, y: 0, transition: { duration: duration.slow, ease: ease.emerge } },
  exit: { opacity: 0 },
};

/* ───────────────────────── Virtualised grid entrance ───────────────────────── */

/**
 * Rules: only the first visible batch animates, as a diagonal wave from the top-left;
 * anything mounted later by scrolling appears instantly. The wave is capped so even a
 * 6-column 1920 grid finishes within ~0.5s.
 */
export const entrance = {
  /** Never animate more than this many items in one wave. */
  maxItems: 24,
  /** Seconds between diagonals (row + column). */
  step: 0.032,
  /** Upper bound for any single delay. */
  maxDelay: 0.36,
} as const;

/**
 * Delay (seconds) for the item at `index` in a grid with `columns`, or `null` when the item
 * should mount without animation (outside the first batch, or the wave already played).
 *
 * `visibleCount` = columns × (visible rows + 1), from the virtualiser's first range.
 */
export function gridEntranceDelay(
  index: number,
  { columns, visibleCount }: { columns: number; visibleCount: number },
): number | null {
  if (index >= Math.min(visibleCount, entrance.maxItems)) return null;
  const row = Math.floor(index / columns);
  const col = index % columns;
  return Math.min((row + col) * entrance.step, entrance.maxDelay);
}

/**
 * Grid item. `custom` = the delay from gridEntranceDelay. Pass `initial={false}` when the
 * delay is null so late-mounted rows never animate.
 */
export const gridItem: Variants = {
  hidden: { opacity: 0, y: 14, scale: 0.98 },
  show: (delay: number = 0) => ({
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.46, ease: ease.emerge, delay },
  }),
};

/** List rows (Mastery Helper). Same idea, single column. */
export const listItem: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: (delay: number = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: duration.slow, ease: ease.emerge, delay },
  }),
};

export function listEntranceDelay(index: number, visibleCount: number): number | null {
  if (index >= Math.min(visibleCount, 14)) return null;
  return Math.min(index * 0.028, 0.32);
}

/* ───────────────────────────── Cards ───────────────────────────── */

/**
 * Card hover is done in CSS for cost reasons (hundreds of cards, no React re-render):
 *   .card            transition: transform var(--duration-spring-ui) var(--ease-spring-ui),
 *                               box-shadow/border-color var(--duration-fast) var(--ease-sharp)
 *   .card:hover      translateY(-2px), surface-4, line-2 border, shadow-raised
 *   .card:hover .art translateY(-4px) scale(1.04), drop-shadow-art-lift
 *   .card .bracket   the 4 lock-on corner brackets: from 6px outside + opacity 0 to in place
 * These variants exist for places where the card is a motion component (drawer hero, etc.).
 */
export const cardArt: Variants = {
  rest: { y: 0, scale: 1, transition: spring.ui },
  hover: { y: -4, scale: 1.04, transition: spring.ui },
};

/** Lock-on corner brackets (selection / hover). `custom` = corner index 0..3 (TL, TR, BR, BL). */
export const bracket: Variants = {
  rest: (i: number = 0) => {
    const dx = i === 0 || i === 3 ? -6 : 6;
    const dy = i < 2 ? -6 : 6;
    return { opacity: 0, x: dx, y: dy, transition: { duration: duration.fast, ease: ease.glide } };
  },
  hover: { opacity: 1, x: 0, y: 0, transition: spring.snap },
};

/* ─────────────────────── Component chip (owned toggle) ─────────────────────── */

/** The chip button itself. Spread as whileTap / animate. */
export const chipPress: TargetAndTransition = { scale: 0.88, transition: { duration: duration.instant, ease: ease.sharp } };

export const chip: Variants = {
  missing: { scale: 1, transition: spring.ui },
  owned: { scale: [0.9, 1.08, 1], transition: { duration: 0.34, ease: ease.emerge, times: [0, 0.45, 1] } },
};

/** Check mark drawn with pathLength (SVG <motion.path>). */
export const chipCheck: Variants = {
  missing: { pathLength: 0, opacity: 0, transition: { duration: duration.fast, ease: ease.glide } },
  owned: { pathLength: 1, opacity: 1, transition: { pathLength: { duration: 0.22, ease: ease.emerge, delay: 0.05 }, opacity: { duration: 0.05 } } },
};

/** Check badge container in the chip corner. */
export const chipBadge: Variants = {
  missing: { scale: 0, opacity: 0, transition: { duration: duration.fast, ease: ease.glide } },
  owned: { scale: 1, opacity: 1, transition: spring.pop },
};

/** One-shot ring that expands from the chip when it becomes owned. Mount it keyed by toggle count. */
export const chipPing: Variants = {
  start: { scale: 0.85, opacity: 0.9 },
  end: { scale: 1.75, opacity: 0, transition: { duration: 0.52, ease: ease.emerge } },
};

/** Part art inside the chip: desaturated when missing, lit when owned. */
export const chipArt: Variants = {
  missing: { opacity: 0.6, filter: "grayscale(0.8) brightness(1)", transition: tween.fade },
  owned: { opacity: 1, filter: "grayscale(0) brightness(1.05)", transition: tween.fade },
};

/** Favourite star. */
export const star: Variants = {
  off: { scale: 1, rotate: 0, transition: spring.ui },
  on: { scale: [1, 1.35, 1], rotate: [0, -12, 0], transition: { duration: 0.42, ease: ease.emerge } },
};

/** Status line swap on a card ("2 of 4 parts" → "Ready to build"). Use AnimatePresence mode="popLayout". */
export const swap: Variants = {
  enter: { opacity: 0, y: 8 },
  center: { opacity: 1, y: 0, transition: spring.ui },
  exit: { opacity: 0, y: -8, transition: { duration: duration.fast, ease: ease.glide } },
};

/* ───────────────────────────── Drawer ───────────────────────────── */

export const drawerScrim: Variants = {
  hidden: { opacity: 0, transition: { duration: duration.base, ease: ease.glide } },
  visible: { opacity: 1, transition: { duration: duration.base, ease: ease.sharp } },
};

export const drawerPanel: Variants = {
  hidden: { x: 48, opacity: 0, transition: { duration: 0.2, ease: ease.depart } },
  visible: {
    x: 0,
    opacity: 1,
    transition: { ...spring.sheet, opacity: { duration: duration.fast }, when: "beforeChildren", staggerChildren: 0.045 },
  },
};

/** Sections inside the drawer (hero, mastery, components, market). */
export const drawerSection: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: duration.slow, ease: ease.emerge } },
};

/**
 * Hero art: settles from slightly large and soft. Used when the card→hero flight is skipped
 * (reduced motion, image not loaded, opened from the Mastery Helper). Don't use a shared
 * layoutId for the flight: the card stays mounted under the overlay. See DESIGN.md §12.
 */
export const heroArt: Variants = {
  hidden: { opacity: 0, scale: 1.06, filter: "blur(8px)" },
  visible: { opacity: 1, scale: 1, filter: "blur(0px)", transition: { duration: duration.slower, ease: ease.emerge } },
};

/** Content swap when stepping to the previous/next item inside an open drawer. custom = ±1. */
export const drawerStep: Variants = {
  enter: (dir: number = 1) => ({ opacity: 0, x: 24 * dir }),
  center: { opacity: 1, x: 0, transition: spring.ui },
  exit: (dir: number = 1) => ({ opacity: 0, x: -24 * dir, transition: { duration: duration.fast, ease: ease.glide } }),
};

/* ───────────────────────────── Menus & popovers ───────────────────────────── */

export const popover: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: -4, transition: { duration: duration.fast, ease: ease.glide } },
  visible: { opacity: 1, scale: 1, y: 0, transition: spring.ui },
};

export const modal: Variants = {
  hidden: { opacity: 0, scale: 0.97, y: 12, transition: { duration: duration.fast, ease: ease.glide } },
  visible: { opacity: 1, scale: 1, y: 0, transition: spring.sheet },
};

/* ───────────────────────────── Numbers & progress ───────────────────────────── */

/**
 * Count-up options for `animate(from, to, countUp(from, to))` from "motion".
 * Duration grows with the size of the change, so small deltas don't crawl and
 * huge ones don't blur past.
 */
export function countUp(from: number, to: number) {
  const delta = Math.abs(to - from);
  const d = delta === 0 ? 0 : Math.min(1.2, Math.max(0.45, 0.35 + Math.log10(delta + 1) * 0.13));
  return { duration: d, ease: ease.emerge } satisfies Transition;
}

/** Progress bars: animate `scaleX` (transform-origin: left), never width. */
export const progressFill: Transition = { duration: 0.9, ease: ease.emerge, delay: 0.1 };

/** Mastery ring: animate SVG `pathLength` (or stroke-dashoffset). */
export const ringFill: Transition = { duration: 0.8, ease: ease.emerge };

/* ───────────────────────────── Loading ───────────────────────────── */

/** Skeleton → content swap: content fades in over the skeleton, no travel. */
export const reveal: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: duration.base, ease: ease.sharp } },
};

/** Sync button icon while a profile refresh runs (use on the icon wrapper). */
export const syncSpin: TargetAndTransition = {
  rotate: 360,
  transition: { duration: 0.9, ease: "linear", repeat: Infinity },
};

/* ───────────────────────────── Celebration ───────────────────────────── */

/** The gold mastery seal stamps in. */
export const sealStamp: Variants = {
  hidden: { opacity: 0, scale: 1.6, rotate: -8, filter: "blur(10px)" },
  visible: { opacity: 1, scale: 1, rotate: 0, filter: "blur(0px)", transition: { ...spring.soft, opacity: { duration: 0.2 } } },
};

/** Rays behind the seal fade in, then rotate slowly (CSS --animate-rays). */
export const rays: Variants = {
  hidden: { opacity: 0, scale: 0.6 },
  visible: { opacity: 1, scale: 1, transition: { duration: 1.1, ease: ease.emerge, delay: 0.15 } },
};

/** One burst mote. `custom` = { angle (rad), distance (px), delay (s) }. Use ~18 motes. */
export const mote: Variants = {
  hidden: { opacity: 0, x: 0, y: 0, scale: 0.4 },
  visible: ({ angle, distance, delay }: { angle: number; distance: number; delay: number }) => ({
    opacity: [0, 1, 0],
    x: Math.cos(angle) * distance,
    y: Math.sin(angle) * distance,
    scale: [0.4, 1, 0.6],
    transition: { duration: 1.1, ease: ease.emerge, delay, times: [0, 0.25, 1] },
  }),
};

export function burstMotes(count = 18, radius = 120) {
  return Array.from({ length: count }, (_, i) => ({
    angle: (i / count) * Math.PI * 2 + (i % 2 ? 0.12 : -0.08),
    distance: radius * (0.7 + ((i * 37) % 10) / 22),
    delay: 0.18 + (i % 5) * 0.02,
  }));
}

/** Text under the seal. */
export const celebrateText: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: (i: number = 0) => ({ opacity: 1, y: 0, transition: { duration: 0.6, ease: ease.emerge, delay: 0.45 + i * 0.08 } }),
};

/* ───────────────────────────── Generic ───────────────────────────── */

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: tween.enter },
};

export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: tween.fade },
};

export const popIn: Variants = {
  hidden: { opacity: 0, scale: 0.6 },
  visible: { opacity: 1, scale: 1, transition: spring.pop },
};

/* ───────────────────────────── Reduced motion ───────────────────────────── */

const TRAVEL_KEYS = new Set([
  "x", "y", "z", "scale", "scaleX", "scaleY", "rotate", "rotateX", "rotateY", "skew", "skewX", "skewY", "filter", "pathLength",
]);
const REDUCED_TRANSITION: Transition = { duration: 0.12, ease: "linear" };

function reduceTarget(target: TargetAndTransition): TargetAndTransition {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(target)) {
    if (k === "transition" || TRAVEL_KEYS.has(k)) continue;
    // Keyframe arrays collapse to their final value.
    out[k] = Array.isArray(v) ? v[v.length - 1] : v;
  }
  // pathLength-only variants (check marks) should still end drawn.
  if ("pathLength" in target) {
    const p = target.pathLength;
    out.pathLength = Array.isArray(p) ? p[p.length - 1] : p;
  }
  out.transition = REDUCED_TRANSITION;
  return out as TargetAndTransition;
}

/** Opacity-only version of any variants object (no travel, no scale, no blur, no stagger). */
export function reduceVariants(variants: Variants): Variants {
  const out: Variants = {};
  for (const [name, variant] of Object.entries(variants)) {
    if (typeof variant === "function") {
      const fn = variant as (...args: unknown[]) => unknown;
      out[name] = ((...args: unknown[]) => {
        const resolved = fn(...args);
        return typeof resolved === "object" && resolved !== null
          ? reduceTarget(resolved as TargetAndTransition)
          : resolved;
      }) as Variant;
    } else {
      out[name] = reduceTarget(variant as TargetAndTransition);
    }
  }
  return out;
}

const full = {
  page, pageChild, gridItem, listItem, bracket, chip, chipCheck, chipBadge, chipPing, chipArt, star, swap,
  drawerScrim, drawerPanel, drawerSection, heroArt, drawerStep, popover, modal, reveal,
  sealStamp, rays, mote, celebrateText, fadeUp, fadeIn, popIn,
};

type PresetName = keyof typeof full;
const reduced = Object.fromEntries(
  Object.entries(full).map(([k, v]) => [k, reduceVariants(v)]),
) as Record<PresetName, Variants>;

/**
 * Pick full or reduced presets. `override` comes from Settings › Reduce motion
 * ("system" follows the OS via useReducedMotion).
 *
 *   const m = useMotionPresets(settings.motion);
 *   <motion.div variants={m.v.gridItem} … transition={m.spring.ui} />
 */
export function useMotionPresets(override: "system" | "on" | "off" = "system") {
  const os = useReducedMotion();
  const isReduced = override === "on" || (override === "system" && os === true);
  return {
    reduced: isReduced,
    v: isReduced ? reduced : (full as Record<PresetName, Variants>),
    spring: isReduced
      ? ({ snap: REDUCED_TRANSITION, ui: REDUCED_TRANSITION, pop: REDUCED_TRANSITION, sheet: REDUCED_TRANSITION, soft: REDUCED_TRANSITION } as Record<keyof typeof spring, Transition>)
      : (spring as Record<keyof typeof spring, Transition>),
    /** Grid entrance: no wave at all when reduced. */
    gridDelay: (index: number, opts: { columns: number; visibleCount: number }) =>
      isReduced ? null : gridEntranceDelay(index, opts),
    listDelay: (index: number, visibleCount: number) => (isReduced ? null : listEntranceDelay(index, visibleCount)),
    countUp: (from: number, to: number): Transition => (isReduced ? { duration: 0 } : countUp(from, to)),
  };
}
