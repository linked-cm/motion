/**
 * The package's own runtime (`@linked.cm/motion/runtime`): a small per-page
 * Web Animations script, the default adapter behind the contract
 * (`runtimeContract.ts`). A page that loads it loads nothing else from the
 * package.
 *
 * It plays keyed frames started on load, into a state, in view or by the
 * scroll position, staggered by delay, looped; and a pointer follower with a
 * lag. One motion is one animation (every property it moves in one keyframe
 * list), and the page shares one viewport observer. Easings are the theme's tokens, read where the page runs with the
 * declared easing as fallback. Reduced motion (the OS, or the preview's flag
 * on an ancestor): a motion lands at its last frame, except the properties
 * its behaviour keeps moving, unless it plays as authored (signed); the
 * follower stays where it is, with no pointer listener at all. When either
 * signal changes the page re-installs, so nothing needs a reload.
 *
 * What it cannot play it says (`cannotPlay`): any need outside what it is
 * declared to cover, a change between two layouts, a scene target (a 3D
 * node's part) and a value that is not CSS text. No app is named here.
 */
import { MOTION_REDUCED_FLAG, REDUCED_MOTION_QUERY, type MotionRuntimeAdapter, type RuntimeMotion } from './runtimeContract.js';

export interface WebAnimationsRuntimeOptions {
  readonly runtime: string;
  /** Capability IRIs the declaration says it covers. */
  readonly covers: ReadonlySet<string>;
  /** The script's own header, so a generated file is never mistaken for an authored one. */
  readonly header: string;
  /**
   * The host's prefix for the page's cleanup handle on `globalThis` (the page
   * key follows it), so two hosts' pages never share one and the runtime
   * names no app.
   */
  readonly cleanupPrefix: string;
}

const pageScript = (options: WebAnimationsRuntimeOptions, pageKey: string, motions: readonly RuntimeMotion[]): string =>
  `${options.header}\n` +
  `const motions = ${JSON.stringify(motions, null, 2)};\n` +
  `const cleanupKey = ${JSON.stringify(`${options.cleanupPrefix}${pageKey}`)};\n` +
  `const reducedQuery = ${JSON.stringify(REDUCED_MOTION_QUERY)};\n` +
  `const flagAttribute = ${JSON.stringify(MOTION_REDUCED_FLAG.attribute)};\n` +
  `const flag = ${JSON.stringify(`[${MOTION_REDUCED_FLAG.attribute}="${MOTION_REDUCED_FLAG.on}"]`)};\n` +
  `const easing = (e) => !e ? 'linear' : 'css' in e ? e.css : (getComputedStyle(document.documentElement).getPropertyValue(e.variable).trim() || e.fallback);\n` +
  `const camel = (p) => p.replace(/-([a-z])/g, (_, c) => c.toUpperCase());\n` +
  `const frameOf = (f) => ({ offset: f.offset, easing: easing(f.easing), ...Object.fromEntries(Object.entries(f.values).map(([k, v]) => [camel(k), v])) });\n` +
  `const along = (axis, rect) => axis === 'inline' ? { at: rect.left, size: rect.width, view: innerWidth } : { at: rect.top, size: rect.height, view: innerHeight };\n` +
  `const rangeAt = (offset, size, view) => {\n` +
  `  const [name, amount] = offset.split(/\\s+/); const p = parseFloat(amount) / 100; const h = size; const H = view;\n` +
  `  return name === 'entry' ? p * h : name === 'exit' ? H + p * h : name === 'contain' ? h + p * (H - h) : p * (H + h);\n` +
  `};\n` +
  `const install = () => {\n` +
  `  globalThis[cleanupKey]?.();\n` +
  `  const cleanups = [];\n` +
  `  const on = (target, type, listener, options) => { target.addEventListener(type, listener, options); cleanups.push(() => target.removeEventListener(type, listener, options)); };\n` +
  `  const waiting = new Map(); let observer;\n` +
  `  const whenInView = (element, play) => {\n` +
  `    observer ??= new IntersectionObserver((entries) => { for (const entry of entries) { if (!entry.isIntersecting) continue; const plays = waiting.get(entry.target) ?? []; waiting.delete(entry.target); observer.unobserve(entry.target); for (const p of plays) p(); } });\n` +
  `    if (!waiting.has(element)) { waiting.set(element, []); observer.observe(element); } waiting.get(element).push(play);\n` +
  `  };\n` +
  `  cleanups.push(() => observer?.disconnect());\n` +
  `  for (const motion of motions) {\n` +
  `    for (const element of document.querySelectorAll(motion.target.selector)) {\n` +
  `      const reduced = !motion.reduced.plays && (matchMedia(reducedQuery).matches || Boolean(element.closest(flag)));\n` +
  `      if (motion.follow) {\n` +
  `        if (reduced) { element.style.translate = ''; continue; }\n` +
  `        const lag = motion.follow.lagMs; let running;\n` +
  `        on(document, 'pointermove', (event) => {\n` +
  `          const rect = element.getBoundingClientRect(); const now = getComputedStyle(element).translate;\n` +
  `          const [nx, ny] = now === 'none' ? [0, 0] : now.split(' ').map(parseFloat);\n` +
  `          const x = nx + event.clientX - (rect.left + rect.width / 2); const y = (ny || 0) + event.clientY - (rect.top + rect.height / 2);\n` +
  `          running?.cancel(); element.style.translate = x + 'px ' + y + 'px';\n` +
  `          if (lag) running = element.animate([{ translate: now === 'none' ? '0px 0px' : now }, { translate: x + 'px ' + y + 'px' }], { duration: lag, easing: easing(motion.follow.easing) });\n` +
  `        }, { passive: true });\n` +
  `        continue;\n` +
  `      }\n` +
  `      const last = {}; for (const f of motion.frames) Object.assign(last, f.values);\n` +
  `      const frames = reduced\n` +
  `        ? motion.frames.map((f) => ({ ...f, values: Object.fromEntries(Object.entries(f.values).map(([k, v]) => [k, motion.reduced.keeps.includes(k) ? v : last[k] ?? v])) }))\n` +
  `        : motion.frames;\n` +
  `      const lands = reduced && !Object.keys(last).some((k) => motion.reduced.keeps.includes(k));\n` +
  `      const animation = element.animate(frames.map(frameOf), {\n` +
  `        duration: lands ? 1 : motion.durationMs, delay: lands ? 0 : motion.delayMs, fill: 'both',\n` +
  `        iterations: lands ? 1 : motion.iterations === 'infinite' ? Infinity : motion.iterations, direction: motion.direction,\n` +
  `      });\n` +
  `      cleanups.push(() => animation.cancel());\n` +
  `      const start = motion.start;\n` +
  `      if (start.kind === 'scroll') {\n` +
  `        animation.pause();\n` +
  `        const update = () => {\n` +
  `          const { at, size, view } = along(start.axis, element.getBoundingClientRect()); const a = rangeAt(start.start, size, view); const b = rangeAt(start.end, size, view);\n` +
  `          const progress = Math.max(0, Math.min(1, (view - at - a) / Math.max(b - a, 1)));\n` +
  `          animation.currentTime = progress * (lands ? 1 : motion.durationMs);\n` +
  `        };\n` +
  `        on(document, 'scroll', update, { passive: true, capture: true }); update();\n` +
  `      } else if (start.kind === 'state') {\n` +
  `        animation.pause(); animation.currentTime = 0;\n` +
  `        const [enter, leave] = start.pseudoClass === ':active' ? [['pointerdown'], ['pointerup', 'pointercancel']] : start.pseudoClass === ':focus-visible' ? [['focusin'], ['focusout']] : [['pointerenter'], ['pointerleave']];\n` +
  `        for (const type of enter) on(element, type, () => { animation.playbackRate = 1; animation.play(); });\n` +
  `        for (const type of leave) on(element, type, () => { if (!(animation.currentTime > 0)) return; animation.playbackRate = -1; animation.play(); });\n` +
  `      } else if (start.kind === 'in-view') {\n` +
  `        animation.pause(); animation.currentTime = 0;\n` +
  `        whenInView(element, () => animation.play());\n` +
  `      }\n` +
  `    }\n` +
  `  }\n` +
  /* Reduced motion can change while the page is open: the OS preference, or
     the preview's flag on any element. Either re-installs. */
  `  const media = matchMedia(reducedQuery); on(media, 'change', install);\n` +
  `  const flagWatch = new MutationObserver(install);\n` +
  `  flagWatch.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: [flagAttribute] });\n` +
  `  cleanups.push(() => flagWatch.disconnect());\n` +
  `  globalThis[cleanupKey] = () => { for (const cleanup of cleanups) cleanup(); delete globalThis[cleanupKey]; };\n` +
  `};\n` +
  `requestAnimationFrame(install);\n` +
  `if (import.meta.hot) import.meta.hot.dispose(() => globalThis[cleanupKey]?.());\n`;

/** Why this script cannot play a motion: a need it does not cover, a scene target, or a value that is not CSS text. */
function refusalsOf(options: WebAnimationsRuntimeOptions, motion: RuntimeMotion): string[] {
  const reasons = motion.needs.filter((need) => !options.covers.has(need)).map((need) => `needs ${need}`);
  if (motion.layout) reasons.push('plays keyed frames only; a change between two layouts is measured, not keyed');
  if (motion.target.kind !== 'dom')
    reasons.push(`plays DOM elements only; ${motion.target.node} is a scene node (${motion.target.part})`);
  const notCss = [...new Set(motion.frames.flatMap((f) => Object.entries(f.values).filter(([, v]) => typeof v !== 'string').map(([k]) => k)))];
  if (notCss.length) reasons.push(`plays CSS values only; ${notCss.sort().join(', ')} ${notCss.length > 1 ? 'are' : 'is'} not CSS text`);
  return reasons;
}

/** Create the adapter for a declared runtime that this script implements. */
export function webAnimationsRuntime(options: WebAnimationsRuntimeOptions): MotionRuntimeAdapter {
  const frozenOptions: WebAnimationsRuntimeOptions = { ...options, covers: new Set(options.covers) };
  return {
    runtime: frozenOptions.runtime,
    cannotPlay: (motion) => refusalsOf(frozenOptions, motion),
    pageScript: (pageKey, motions) => pageScript(frozenOptions, pageKey, motions),
  };
}
