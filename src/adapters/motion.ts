/**
 * The Motion adapter (`@linked.cm/motion/adapters/motion`): plays rung-3
 * motions through Motion's vanilla DOM API (motion.dev; the library also
 * published as `framer-motion`, MIT). Optional: the library is an optional
 * peer, and nothing else in this package imports this module.
 *
 * Like the package's own runtime it writes ONE script per page
 * (`pageScript`), and that script is the only code that imports the
 * library: the host that writes pages never loads it. The script imports
 * what its motions use of `animate`, `hover`, `inView`,
 * `LayoutAnimationBuilder` and `scroll` (`MOTION_LIBRARY_IMPORTS`,
 * `libraryImportsFor`), from `motion` or from `framer-motion/dom`, whichever
 * package the page's project has (`library`).
 *
 * What it plays, beyond what the package's runtime plays (keyed frames on
 * load, into a state, in view, scrubbed by scroll, staggered by delay,
 * looped; a pointer follower with a lag): a change between two layouts
 * (`RuntimeMotion.layout`), measured by Motion's layout projection, so a
 * box that changes size or place moves there instead of jumping. The hover
 * state uses Motion's hover gesture, which ignores emulated hover on touch.
 *
 * Reduced motion is the package's one signal (`REDUCED_MOTION_QUERY`, or
 * `MOTION_REDUCED_FLAG` on an ancestor), read exactly as the package's
 * runtime reads it: a motion lands at its last frame, except the properties
 * its behaviour keeps moving, unless it plays as authored (signed); a layout
 * change lands at once; the follower stays where it is, with no listener.
 * Either signal changing re-installs the page.
 *
 * What it cannot play it says by name (`cannotPlay`), never approximating:
 * a need outside what it is declared to cover, a scene target, a value that
 * is not CSS text, an easing it does not read, part of an iteration, a
 * scroll range it does not know, and a layout change that is scrubbed,
 * looped, reversed or follows the pointer. No app is named here.
 */
import {
  MOTION_REDUCED_FLAG,
  REDUCED_MOTION_QUERY,
  type MotionAdapterModule,
  type MotionRuntimeAdapter,
  type RuntimeEasing,
  type RuntimeMotion,
} from '../runtimeContract.js';

/**
 * Which package the page imports the library from: `motion`, its current
 * name, or `framer-motion`, its earlier one (its vanilla API is
 * `framer-motion/dom`). A project that already has one gets that one.
 */
export type MotionLibraryPackage = 'motion' | 'framer-motion';

/** The module a page script imports for each package. */
export const motionLibraryEntry = (library: MotionLibraryPackage): string =>
  library === 'framer-motion' ? 'framer-motion/dom' : 'motion';

/**
 * Everything a page script may take from the library, and so everything
 * its measured size (`motion:bundleKb`) covers. A page imports only what its
 * motions use (`libraryImportsFor`).
 */
export const MOTION_LIBRARY_IMPORTS = Object.freeze(['animate', 'hover', 'inView', 'LayoutAnimationBuilder', 'scroll'] as const);

export interface MotionAdapterOptions {
  readonly runtime: string;
  /** Capability IRIs the declaration says it covers. */
  readonly covers: ReadonlySet<string>;
  /** The script's own header, so a generated file is never mistaken for an authored one. */
  readonly header: string;
  /** The host's prefix for the page's cleanup handle (the page key follows it). */
  readonly cleanupPrefix: string;
  /** Which package the page imports the library from. Default: `motion`. */
  readonly library?: MotionLibraryPackage;
}

/* ── Easing: what the script reads ─────────────────────────────────────────
   Every CSS easing function: the keywords, cubic-bezier(), linear() and
   steps(). The script turns each into Motion's (a bezier array, or a
   function for linear() and steps()). This is the check `cannotPlay` makes
   at write time; the script's reader below accepts the same text. */
const CSS_EASING_KEYWORDS = new Set(['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'step-start', 'step-end']);
const STEP_POSITIONS = new Set(['start', 'end', 'jump-start', 'jump-end', 'jump-none', 'jump-both']);
const NUMBER = /^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i;

export function readsCssEasing(text: string): boolean {
  const css = text.trim();
  if (CSS_EASING_KEYWORDS.has(css)) return true;
  const call = /^([a-z-]+)\((.*)\)$/s.exec(css);
  if (!call) return false;
  const args = call[2]!.split(',').map((a) => a.trim());
  if (call[1] === 'cubic-bezier') return args.length === 4 && args.every((a) => NUMBER.test(a));
  if (call[1] === 'steps') {
    const steps = Number(args[0]);
    return Number.isInteger(steps) && steps > 0 && args.length <= 2 && (args.length === 1 || STEP_POSITIONS.has(args[1]!)) &&
      !(args[1] === 'jump-none' && steps < 2);
  }
  if (call[1] === 'linear')
    return args.length >= 2 && args.every((a) => {
      const [y, ...at] = a.split(/\s+/);
      return NUMBER.test(y!) && at.length <= 2 && at.every((x) => /^-?(\d+\.?\d*|\.\d+)%$/.test(x));
    });
  return false;
}

/* ── Scroll ranges ─────────────────────────────────────────────────────────
   A view-timeline range offset (`entry 0%`, `cover 35%`) as Motion's
   [target, container] intersection: where the target's point at the first
   fraction meets the viewport's point at the second. The same four ranges
   the package's runtime reads. */
const SCROLL_RANGES = new Set(['entry', 'exit', 'contain', 'cover']);
const readsScrollOffset = (offset: string): boolean => {
  const [name, amount, ...rest] = offset.trim().split(/\s+/);
  return SCROLL_RANGES.has(name!) && /^-?(\d+\.?\d*|\.\d+)%$/.test(amount ?? '') && !rest.length;
};

/* ── The page's player ─────────────────────────────────────────────────────
   One function, written into the page as it stands (String.raw: no
   interpolation in it). It takes the library (the seam a test observes the
   calls through), the motions, the page's constants and the window. */
const PLAYER = String.raw`(library, motions, config, win) => {
  const { animate, hover, inView, LayoutAnimationBuilder, scroll } = library;
  const doc = win.document;
  const BEZIER = { ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1] };
  const stepsOf = (n, at) => {
    const s = (t) => at === 'start' || at === 'jump-start' ? Math.min(1, Math.floor(t * n + 1) / n)
      : at === 'jump-none' ? Math.min(1, Math.floor(t * n) / (n - 1))
      : at === 'jump-both' ? Math.min(1, Math.floor(t * n + 1) / (n + 1))
      : Math.min(1, Math.floor(t * n) / n);
    return (t) => t >= 1 ? 1 : s(t);
  };
  const linearOf = (body) => {
    const stops = [];
    for (const part of body.split(',')) {
      const [y, ...at] = part.trim().split(/\s+/);
      if (!at.length) stops.push([parseFloat(y), undefined]);
      for (const x of at) stops.push([parseFloat(y), parseFloat(x) / 100]);
    }
    if (stops.length < 2 || stops.some(([y, x]) => Number.isNaN(y) || Number.isNaN(x))) return undefined;
    stops[0][1] ??= 0; stops[stops.length - 1][1] ??= 1;
    let known = 0;
    for (let i = 1; i < stops.length; i++) {
      if (stops[i][1] === undefined) continue;
      stops[i][1] = Math.max(stops[i][1], stops[known][1]);
      for (let j = known + 1; j < i; j++) stops[j][1] = stops[known][1] + (stops[i][1] - stops[known][1]) * (j - known) / (i - known);
      known = i;
    }
    return (t) => {
      if (t <= stops[0][1]) return stops[0][0];
      for (let i = 1; i < stops.length; i++) {
        const [y1, x1] = stops[i];
        if (t > x1) continue;
        const [y0, x0] = stops[i - 1];
        return x1 === x0 ? y1 : y0 + (y1 - y0) * (t - x0) / (x1 - x0);
      }
      return stops[stops.length - 1][0];
    };
  };
  const easeOf = (text) => {
    const css = String(text ?? '').trim();
    if (css === 'linear') return 'linear';
    if (BEZIER[css]) return BEZIER[css];
    if (css === 'step-start') return stepsOf(1, 'start');
    if (css === 'step-end') return stepsOf(1, 'end');
    const call = /^([a-z-]+)\(([\s\S]*)\)$/.exec(css);
    if (!call) return undefined;
    const args = call[2].split(',').map((a) => a.trim());
    if (call[1] === 'cubic-bezier') { const n = args.map(Number); return n.length === 4 && n.every(Number.isFinite) ? n : undefined; }
    if (call[1] === 'steps') { const n = Number(args[0]); const pos = args[1] ?? 'end'; return Number.isInteger(n) && n > 0 && args.length <= 2 && !(pos === 'jump-none' && n < 2) ? stepsOf(n, pos) : undefined; }
    if (call[1] === 'linear') return linearOf(call[2]);
    return undefined;
  };
  /* A theme token's easing is read where the page runs; the declared one is its fallback. */
  const easing = (e) => !e ? 'linear' : 'css' in e ? easeOf(e.css)
    : (easeOf(win.getComputedStyle(doc.documentElement).getPropertyValue(e.variable).trim()) ?? easeOf(e.fallback));
  /* Played backwards: the same curve, mirrored. */
  const flip = (ease) => Array.isArray(ease) ? [1 - ease[2], 1 - ease[3], 1 - ease[0], 1 - ease[1]]
    : typeof ease === 'function' ? (t) => 1 - ease(1 - t) : ease;
  /* A plain number is handed over as one: Motion reads the text "0" as no value. */
  const valueOf = (v) => /^-?(\d+\.?\d*|\.\d+)$/.test(String(v).trim()) ? Number(v) : v;
  const key = (property) => property.startsWith('--') ? property : property.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  const offsetOf = (offset) => {
    const [name, amount] = offset.trim().split(/\s+/); const p = parseFloat(amount) / 100;
    return name === 'entry' ? [p, 1] : name === 'exit' ? [p, 0] : name === 'contain' ? [1 - p, 1 - p] : [p, 1 - p];
  };
  /* Each property eases between the frames that name it; a property the
     first or last frame leaves out starts or ends at the element's own value. */
  const keyframesOf = (element, frames, reversed, timing) => {
    const properties = [...new Set(frames.flatMap((f) => Object.keys(f.values)))];
    const keyframes = {}; const transition = {};
    for (const property of properties) {
      const named = frames.filter((f) => property in f.values);
      const own = () => win.getComputedStyle(element).getPropertyValue(property);
      let values = named.map((f) => valueOf(f.values[property])); let times = named.map((f) => f.offset);
      let ease = named.slice(0, -1).map((f) => easing(f.easing));
      if (times[0] > 0) { values = [own(), ...values]; times = [0, ...times]; ease = ['linear', ...ease]; }
      if (times[times.length - 1] < 1) { ease = [...ease, easing(named[named.length - 1].easing)]; values = [...values, own()]; times = [...times, 1]; }
      if (reversed) { values = values.reverse(); times = times.map((t) => 1 - t).reverse(); ease = ease.map(flip).reverse(); }
      if (property === '__proto__' || property === 'constructor' || property === 'prototype') continue;
      const targetKey = key(property);
      Object.defineProperty(keyframes, targetKey, { value: values, enumerable: true, writable: true, configurable: true });
      Object.defineProperty(transition, targetKey, { value: { ...timing, times, ease: ease.length ? ease : 'linear' }, enumerable: true, writable: true, configurable: true });
    }
    return { keyframes, transition };
  };
  const install = () => {
    win[config.cleanupKey]?.();
    const cleanups = [];
    const on = (target, type, listener, options) => { target.addEventListener(type, listener, options); cleanups.push(() => target.removeEventListener(type, listener, options)); };
    for (const motion of motions) {
      for (const element of doc.querySelectorAll(motion.target.selector)) {
        const reduced = !motion.reduced.plays && (win.matchMedia(config.reducedQuery).matches || Boolean(element.closest(config.flag)));
        if (motion.follow) {
          if (reduced) { element.style.translate = ''; continue; }
          const lag = motion.follow.lagMs / 1000; const ease = easing(motion.follow.easing);
          on(doc, 'pointermove', (event) => {
            const rect = element.getBoundingClientRect(); const now = win.getComputedStyle(element).translate;
            const [nx, ny] = !now || now === 'none' ? [0, 0] : now.split(' ').map(parseFloat);
            const x = nx + event.clientX - (rect.left + rect.width / 2); const y = (ny || 0) + event.clientY - (rect.top + rect.height / 2);
            if (!lag) { element.style.translate = x + 'px ' + y + 'px'; return; }
            animate(element, { translate: x + 'px ' + y + 'px' }, { duration: lag, ease });
          }, { passive: true });
          continue;
        }
        const players = [];
        if (motion.frames.length) {
          const last = {}; for (const f of motion.frames) Object.assign(last, f.values);
          const frames = reduced
            ? motion.frames.map((f) => ({ ...f, values: Object.fromEntries(Object.entries(f.values).map(([k, v]) => [k, motion.reduced.keeps.includes(k) ? v : last[k] ?? v])) }))
            : motion.frames;
          const lands = reduced && !Object.keys(last).some((k) => motion.reduced.keeps.includes(k));
          const reversed = motion.direction === 'reverse' || motion.direction === 'alternate-reverse';
          /* A value's own transition replaces the motion's, so each carries the whole clock. */
          const timing = {
            duration: lands ? 0 : motion.durationMs / 1000, delay: lands ? 0 : motion.delayMs / 1000,
            repeat: lands ? 0 : motion.iterations === 'infinite' ? Infinity : motion.iterations - 1,
            repeatType: motion.direction.startsWith('alternate') ? 'reverse' : 'loop',
          };
          const { keyframes, transition } = keyframesOf(element, frames, reversed, timing);
          const controls = animate(element, keyframes, { ...timing, ...transition });
          cleanups.push(() => controls.cancel());
          if (motion.start.kind !== 'load') { controls.pause(); controls.time = 0; }
          players.push({
            controls,
            play: () => { controls.speed = 1; controls.play(); },
            back: () => { if (!(controls.time > 0)) return; controls.speed = -1; controls.play(); },
          });
        }
        if (motion.layout) {
          const lands = reduced;
          const set = (values) => { for (const [k, v] of Object.entries(values)) element.style.setProperty(k, v); };
          const to = (values) => lands
            ? set(values)
            : new LayoutAnimationBuilder(element, () => set(values), { duration: motion.durationMs / 1000, delay: motion.delayMs / 1000, ease: easing(motion.layout.easing) });
          element.setAttribute('data-layout', '');
          set(motion.layout.from);
          cleanups.push(() => {
            element.removeAttribute('data-layout');
            for (const k of new Set([...Object.keys(motion.layout.from), ...Object.keys(motion.layout.to)])) element.style.removeProperty(k);
          });
          players.push({ play: () => to(motion.layout.to), back: () => to(motion.layout.from) });
        }
        const start = motion.start;
        const play = () => { for (const p of players) p.play(); };
        const back = () => { for (const p of players) p.back(); };
        if (start.kind === 'load') { if (motion.layout) play(); }
        else if (start.kind === 'scroll') {
          for (const p of players) if (p.controls)
            cleanups.push(scroll(p.controls, { target: element, axis: start.axis === 'inline' ? 'x' : 'y', offset: [offsetOf(start.start), offsetOf(start.end)] }));
        } else if (start.kind === 'state') {
          if (start.pseudoClass === ':active') { on(element, 'pointerdown', play); on(element, 'pointerup', back); on(element, 'pointercancel', back); }
          else if (start.pseudoClass === ':focus-visible') { on(element, 'focusin', play); on(element, 'focusout', back); }
          else cleanups.push(hover(element, () => { play(); return back; }));
        } else if (start.kind === 'in-view') cleanups.push(inView(element, () => { play(); }));
      }
    }
    /* Reduced motion can change while the page is open: the OS preference,
       or the preview's flag on any element. Either re-installs. */
    const media = win.matchMedia(config.reducedQuery); on(media, 'change', install);
    const flagWatch = new win.MutationObserver(install);
    flagWatch.observe(doc.documentElement, { subtree: true, attributes: true, attributeFilter: [config.flagAttribute] });
    cleanups.push(() => flagWatch.disconnect());
    win[config.cleanupKey] = () => { for (const cleanup of cleanups) cleanup(); delete win[config.cleanupKey]; };
  };
  win.requestAnimationFrame(install);
}`;

/** What of the library a page's motions use: a page imports only that, so it ships only that. */
export function libraryImportsFor(motions: readonly RuntimeMotion[]): readonly (typeof MOTION_LIBRARY_IMPORTS)[number][] {
  const uses = {
    animate: motions.some((m) => m.frames.length > 0 || Boolean(m.follow)),
    hover: motions.some((m) => m.start.kind === 'state' && m.start.pseudoClass !== ':active' && m.start.pseudoClass !== ':focus-visible'),
    inView: motions.some((m) => m.start.kind === 'in-view'),
    LayoutAnimationBuilder: motions.some((m) => Boolean(m.layout)),
    scroll: motions.some((m) => m.start.kind === 'scroll'),
  };
  return MOTION_LIBRARY_IMPORTS.filter((name) => uses[name]);
}

const pageScript = (options: MotionAdapterOptions, pageKey: string, motions: readonly RuntimeMotion[]): string => {
  const names = libraryImportsFor(motions).join(', ');
  const config = {
    cleanupKey: `${options.cleanupPrefix}${pageKey}`,
    reducedQuery: REDUCED_MOTION_QUERY,
    flagAttribute: MOTION_REDUCED_FLAG.attribute,
    flag: `[${MOTION_REDUCED_FLAG.attribute}="${MOTION_REDUCED_FLAG.on}"]`,
  };
  return (
    `${options.header}\n` +
    (names ? `import { ${names} } from ${JSON.stringify(motionLibraryEntry(options.library ?? 'motion'))};\n` : '') +
    `const library = { ${names} };\n` +
    `const motions = ${JSON.stringify(motions, null, 2)};\n` +
    `const config = ${JSON.stringify(config)};\n` +
    `(${PLAYER})(library, motions, config, window);\n` +
    `if (import.meta.hot) import.meta.hot.dispose(() => window[config.cleanupKey]?.());\n`
  );
};

const easingRefusal = (where: string, easing: RuntimeEasing | undefined): string[] => {
  if (!easing) return [];
  const text = 'css' in easing ? easing.css : easing.fallback;
  return readsCssEasing(text) ? [] : [`eases ${where} with ${text}, which is not a CSS easing`];
};

/** Why this adapter cannot play a motion, by name; empty when it can. */
function refusalsOf(options: MotionAdapterOptions, motion: RuntimeMotion): string[] {
  const reasons = motion.needs.filter((need) => !options.covers.has(need)).map((need) => `needs ${need}`);
  if (motion.target.kind !== 'dom')
    reasons.push(`plays DOM elements only; ${motion.target.node} is a scene node (${motion.target.part})`);
  const notCss = [...new Set(motion.frames.flatMap((f) => Object.entries(f.values).filter(([, v]) => typeof v !== 'string').map(([k]) => k)))];
  if (notCss.length) reasons.push(`plays CSS values only; ${notCss.sort().join(', ')} ${notCss.length > 1 ? 'are' : 'is'} not CSS text`);
  if (!Number.isFinite(motion.durationMs) || motion.durationMs < 0)
    reasons.push(`plays non-negative finite durations only; ${motion.durationMs} is not one`);
  if (!Number.isFinite(motion.delayMs) || motion.delayMs < 0)
    reasons.push(`plays non-negative finite delays only; ${motion.delayMs} is not one`);
  for (const f of motion.frames) {
    if (!Number.isFinite(f.offset) || f.offset < 0 || f.offset > 1)
      reasons.push(`plays frame offsets between 0 and 1 only; ${f.offset} is not one`);
    reasons.push(...easingRefusal(`its frame at ${f.offset}`, f.easing));
  }
  if (motion.follow) reasons.push(...easingRefusal('its follower', motion.follow.easing));
  if (motion.iterations !== 'infinite' && (!Number.isInteger(motion.iterations) || motion.iterations < 1))
    reasons.push(`plays whole iterations only; ${motion.iterations} is not one`);
  if (motion.start.kind === 'scroll')
    for (const offset of [motion.start.start, motion.start.end])
      if (!readsScrollOffset(offset)) reasons.push(`reads the scroll ranges entry, exit, contain and cover only; ${offset} is not one`);
  if (motion.layout) {
    reasons.push(...easingRefusal('its layout change', motion.layout.easing));
    if (motion.start.kind === 'scroll') reasons.push('plays a change between two layouts on its start, never scrubbed by scroll');
    if (motion.iterations !== 1) reasons.push('plays a change between two layouts once, never looped');
    if (motion.direction !== 'normal') reasons.push(`plays a change between two layouts forwards only, not ${motion.direction}`);
    if (motion.follow) reasons.push('plays a change between two layouts or a pointer follower, not both');
  }
  return reasons;
}

/** Create the adapter for a declared runtime this module implements. */
export function motionAdapter(options: MotionAdapterOptions): MotionRuntimeAdapter {
  const frozenOptions: MotionAdapterOptions = { ...options, covers: new Set(options.covers) };
  return {
    runtime: frozenOptions.runtime,
    cannotPlay: (motion) => refusalsOf(frozenOptions, motion),
    pageScript: (pageKey, motions) => pageScript(frozenOptions, pageKey, motions),
  };
}

/** What the adapter writes when its host says nothing more (`MotionAdapterModule`). */
export const MOTION_ADAPTER_DEFAULTS = Object.freeze({
  header: "/* Generated by @linked.cm/motion's Motion adapter. Do not edit. */",
  cleanupPrefix: '__linkedMotion:',
});

/** The adapter entry the contract defines (`motion:adapterEntry`). */
export const createAdapter: MotionAdapterModule['createAdapter'] = (declared) =>
  motionAdapter({ ...MOTION_ADAPTER_DEFAULTS, runtime: declared.runtime, covers: declared.covers });
