/**
 * The Motion adapter (`src/adapters/motion.ts`): what it writes for a page,
 * observed at the library's seam. The page script is run as written, with
 * the library it would import replaced by a recorder of the calls it makes
 * (`animate`, `hover`, `inView`, `scroll`, `LayoutAnimationBuilder`) and a
 * small window; nothing of the library is mocked beyond those calls.
 */
import { describe, expect, it } from 'vitest';

import { createAdapter, libraryImportsFor, motionAdapter, readsCssEasing } from '../src/adapters/motion';
import { webAnimationsRuntime } from '../src/runtime';
import type { RuntimeMotion } from '../src/runtimeContract';
import { motionRuntimeVocabulary, runtimesCovering } from '../src/runtimeVocabulary';

const MCAP = 'https://linked.cm/ont/motion/capability/';
const MRUNTIME = 'https://linked.cm/ont/motion/runtime/';
const vocabulary = motionRuntimeVocabulary();
const declared = vocabulary.runtimes.find((r) => r.iri === `${MRUNTIME}motion`)!;
const adapter = createAdapter({ runtime: declared.iri, covers: declared.capabilities });

const motionOf = (over: Partial<RuntimeMotion>): RuntimeMotion => ({
  id: 'm', timelineId: 't', target: { kind: 'dom', selector: '.a' }, start: { kind: 'load' },
  durationMs: 200, delayMs: 0, iterations: 1, direction: 'normal',
  frames: [{ offset: 0, values: { opacity: '0' }, easing: { css: 'ease-out' } }, { offset: 1, values: { opacity: '1' } }],
  reduced: { plays: false, keeps: [] }, needs: [], ...over,
});
const LAYOUT = { from: { 'margin-left': '0px' }, to: { 'margin-left': '300px' }, easing: { css: 'linear' } } as const;

/* ── The seam and a small window ─────────────────────────────────────────── */

type Listener = (event?: unknown) => void;
class Target {
  readonly listeners = new Map<string, Listener[]>();
  addEventListener(type: string, listener: Listener) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]); }
  removeEventListener(type: string, listener: Listener) { this.listeners.set(type, (this.listeners.get(type) ?? []).filter((l) => l !== listener)); }
  fire(type: string, event?: unknown) { for (const l of this.listeners.get(type) ?? []) l(event); }
}
class FakeElement extends Target {
  readonly attributes = new Map<string, string>();
  readonly style = Object.assign(Object.create(null) as Record<string, string>, {
    setProperty: (k: string, v: string) => { this.inline[k] = v; },
    removeProperty: (k: string) => { delete this.inline[k]; },
  });
  readonly inline: Record<string, string> = {};
  constructor(readonly selector: string, readonly flagged: boolean) { super(); }
  setAttribute(k: string, v: string) { this.attributes.set(k, v); }
  removeAttribute(k: string) { this.attributes.delete(k); }
  closest() { return this.flagged ? {} : null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 50 }; }
}
interface Controls { time: number; speed: number; state: string; pause(): void; play(): void; cancel(): void }
type Call =
  | { fn: 'animate'; el: FakeElement; keyframes: Record<string, unknown>; options: Record<string, any>; controls: Controls }
  | { fn: 'hover'; el: FakeElement; start: () => unknown }
  | { fn: 'inView'; el: FakeElement; start: () => unknown }
  | { fn: 'scroll'; controls: Controls; options: Record<string, any> }
  | { fn: 'layout'; el: FakeElement; options: Record<string, any>; applied: Record<string, string> };

function play(script: string, env: { reducedOS?: boolean; flagged?: boolean; tokens?: Record<string, string> } = {}) {
  const calls: Call[] = [];
  const cleanups: string[] = [];
  const library = {
    animate: (el: FakeElement, keyframes: Record<string, unknown>, options: Record<string, unknown>) => {
      const controls: Controls = { time: 0, speed: 1, state: 'running', pause() { this.state = 'paused'; }, play() { this.state = 'running'; }, cancel() { this.state = 'cancelled'; } };
      calls.push({ fn: 'animate', el, keyframes, options, controls });
      return controls;
    },
    hover: (el: FakeElement, start: () => unknown) => (calls.push({ fn: 'hover', el, start }), () => cleanups.push('hover')),
    inView: (el: FakeElement, start: () => unknown) => (calls.push({ fn: 'inView', el, start }), () => cleanups.push('inView')),
    scroll: (controls: Controls, options: Record<string, unknown>) => (calls.push({ fn: 'scroll', controls, options }), () => cleanups.push('scroll')),
    LayoutAnimationBuilder: class {
      constructor(el: FakeElement, update: () => void, options: Record<string, unknown>) {
        update();
        calls.push({ fn: 'layout', el, options, applied: { ...el.inline } });
      }
    },
  };
  const elements = new Map<string, FakeElement[]>();
  const document = Object.assign(new Target(), {
    documentElement: {},
    querySelectorAll: (selector: string) => {
      if (!elements.has(selector)) elements.set(selector, [new FakeElement(selector, Boolean(env.flagged))]);
      return elements.get(selector)!;
    },
  });
  const media = Object.assign(new Target(), { matches: Boolean(env.reducedOS) });
  const observers: { callback: () => void }[] = [];
  const win: Record<string, unknown> = {
    document,
    matchMedia: () => media,
    getComputedStyle: () => ({ getPropertyValue: (name: string) => env.tokens?.[name] ?? '', translate: 'none' }),
    requestAnimationFrame: (callback: () => void) => callback(),
    MutationObserver: class { constructor(readonly callback: () => void) { observers.push(this); } observe() {} disconnect() {} },
  };
  /* The script as written, without its import (the seam stands in for it) and the dev-server hook. */
  const lines = script.split('\n');
  expect(lines.filter((l) => l.startsWith('import ')).length).toBeLessThanOrEqual(1);
  const body = lines.filter((l) => !l.startsWith('import ') && !l.startsWith('const library') && !l.startsWith('if (import.meta.hot)')).join('\n');
  new Function('library', 'window', body)(library, win);
  const of = <F extends Call['fn']>(fn: F) => calls.filter((c): c is Extract<Call, { fn: F }> => c.fn === fn);
  return { calls, of, cleanups, win, media, element: (selector = '.a') => elements.get(selector)?.[0], observers };
}
const pageOf = (motions: RuntimeMotion[], env?: Parameters<typeof play>[1]) => play(adapter.pageScript('page', motions), env);

/* ── Mapping: record → Motion calls ──────────────────────────────────────── */

describe('a record is played through Motion’s animate', () => {
  it('one motion is one animate call: every property in one keyframe set, on the motion’s clock', () => {
    const page = pageOf([motionOf({
      durationMs: 400, delayMs: 100,
      frames: [
        { offset: 0, values: { opacity: '0', 'background-color': 'red' }, easing: { css: 'ease-out' } },
        { offset: 0.5, values: { opacity: '0.4' }, easing: { css: 'cubic-bezier(0.2, 0, 0, 1)' } },
        { offset: 1, values: { opacity: '1', 'background-color': 'blue' } },
      ],
    })]);
    const [call] = page.of('animate');
    expect(page.of('animate')).toHaveLength(1);
    expect(call!.keyframes).toEqual({ opacity: [0, 0.4, 1], backgroundColor: ['red', 'blue'] });
    expect(call!.options).toMatchObject({ duration: 0.4, delay: 0.1, repeat: 0, repeatType: 'loop' });
    /* Each property eases between the frames that name it, carrying the whole clock. */
    expect(call!.options.opacity).toEqual({ duration: 0.4, delay: 0.1, repeat: 0, repeatType: 'loop', times: [0, 0.5, 1], ease: [[0, 0, 0.58, 1], [0.2, 0, 0, 1]] });
    expect(call!.options.backgroundColor).toMatchObject({ times: [0, 1], ease: [[0, 0, 0.58, 1]] });
    /* On load it runs at once: not paused. */
    expect(call!.controls.state).toBe('running');
  });

  it('a property the first or last frame leaves out starts or ends at the element’s own value', () => {
    const page = pageOf([motionOf({ frames: [{ offset: 0.25, values: { opacity: '0.5' } }, { offset: 0.75, values: { opacity: '1' } }] })]);
    expect(page.of('animate')[0]!.keyframes.opacity).toEqual(['', 0.5, 1, '']);
    expect(page.of('animate')[0]!.options.opacity.times).toEqual([0, 0.25, 0.75, 1]);
  });

  it('a theme token’s easing is read where the page runs, the declared easing its fallback', () => {
    const token = { variable: '--motion-feel-smooth', fallback: 'ease' };
    const frames = [{ offset: 0, values: { opacity: '0' }, easing: token }, { offset: 1, values: { opacity: '1' } }];
    expect(pageOf([motionOf({ frames })], { tokens: { '--motion-feel-smooth': 'cubic-bezier(0.3, 0, 0, 1)' } }).of('animate')[0]!.options.opacity.ease).toEqual([[0.3, 0, 0, 1]]);
    expect(pageOf([motionOf({ frames })]).of('animate')[0]!.options.opacity.ease).toEqual([[0.25, 0.1, 0.25, 1]]);
  });

  it('linear() (the sampled spring) and steps() become Motion easing functions with the same curve', () => {
    const ease = (css: string) => pageOf([motionOf({ frames: [{ offset: 0, values: { opacity: '0' }, easing: { css } }, { offset: 1, values: { opacity: '1' } }] })])
      .of('animate')[0]!.options.opacity.ease[0] as (t: number) => number;
    const spring = ease('linear(0, 0.6 20%, 1.1 50%, 1)');
    expect([0, 0.1, 0.2, 0.35, 0.5, 0.75, 1].map((t) => Number(spring(t).toFixed(3)))).toEqual([0, 0.3, 0.6, 0.85, 1.1, 1.05, 1]);
    expect([0, 0.5, 1].map(ease('linear(0, 0.25, 1)'))).toEqual([0, 0.25, 1]);
    expect([0, 0.3, 0.6, 1].map(ease('steps(2)'))).toEqual([0, 0, 0.5, 1]);
    expect([0, 0.3, 0.6, 1].map(ease('steps(2, jump-start)'))).toEqual([0.5, 0.5, 1, 1]);
  });

  it('loops and alternates; a reversed motion plays its keyframes backwards on a mirrored curve', () => {
    const loop = pageOf([motionOf({ iterations: 'infinite', direction: 'alternate' })]).of('animate')[0]!;
    expect(loop.options).toMatchObject({ repeat: Infinity, repeatType: 'reverse' });
    const reversed = pageOf([motionOf({ direction: 'reverse', frames: [
      { offset: 0, values: { opacity: '0' }, easing: { css: 'cubic-bezier(0.1, 0.2, 0.3, 0.4)' } },
      { offset: 0.2, values: { opacity: '0.5' } },
      { offset: 1, values: { opacity: '1' } },
    ] })]).of('animate')[0]!;
    expect(reversed.keyframes.opacity).toEqual([1, 0.5, 0]);
    expect(reversed.options.opacity.times.map((t: number) => Number(t.toFixed(2)))).toEqual([0, 0.8, 1]);
    expect(reversed.options.opacity.ease).toEqual(['linear', [0.7, 0.6, 0.9, 0.8]]);
  });

  it('a stagger is the timeline’s motions at their own delays (sequencing)', () => {
    const page = pageOf([0, 80, 160].map((delayMs, i) => motionOf({ id: `t:${i}`, delayMs, target: { kind: 'dom', selector: `.a${i}` } })));
    expect(page.of('animate').map((c) => [c.el.selector, c.options.delay])).toEqual([['.a0', 0], ['.a1', 0.08], ['.a2', 0.16]]);
  });
});

describe('each start uses the library’s own', () => {
  it('into a hover state: Motion’s hover gesture plays it, and leaving reverses it from where it is', () => {
    const page = pageOf([motionOf({ start: { kind: 'state', pseudoClass: ':hover' } })]);
    const { controls } = page.of('animate')[0]!;
    expect([controls.state, controls.time]).toEqual(['paused', 0]);
    const leave = page.of('hover')[0]!.start() as () => void;
    expect([controls.state, controls.speed]).toEqual(['running', 1]);
    controls.time = 0.1;
    leave();
    expect([controls.state, controls.speed]).toEqual(['running', -1]);
  });

  it('into :active or :focus-visible: the pointer or focus events, as the package’s runtime does', () => {
    const page = pageOf([motionOf({ start: { kind: 'state', pseudoClass: ':active' } })]);
    expect([...page.element()!.listeners.keys()]).toEqual(['pointerdown', 'pointerup', 'pointercancel']);
    expect(page.of('hover')).toEqual([]);
    page.element()!.fire('pointerdown');
    expect(page.of('animate')[0]!.controls.speed).toBe(1);
    expect([...pageOf([motionOf({ start: { kind: 'state', pseudoClass: ':focus-visible' } })]).element()!.listeners.keys()]).toEqual(['focusin', 'focusout']);
  });

  it('in view: Motion’s inView plays it once', () => {
    const page = pageOf([motionOf({ start: { kind: 'in-view' } })]);
    const { controls } = page.of('animate')[0]!;
    expect(controls.state).toBe('paused');
    page.of('inView')[0]!.start();
    expect(controls.state).toBe('running');
  });

  it('by scroll: Motion’s scroll scrubs it over the range, each view-timeline offset as a [target, viewport] meeting', () => {
    const page = pageOf([
      motionOf({ id: 'x', start: { kind: 'scroll', start: 'entry 0%', end: 'exit 100%', axis: 'inline' } }),
      motionOf({ id: 'y', target: { kind: 'dom', selector: '.b' }, start: { kind: 'scroll', start: 'cover 35%', end: 'contain 50%', axis: 'block' } }),
    ]);
    const [x, y] = page.of('scroll');
    expect(x!.controls).toBe(page.of('animate')[0]!.controls);
    expect(x!.options).toMatchObject({ axis: 'x', offset: [[0, 1], [1, 0]] });
    expect(y!.options).toMatchObject({ axis: 'y', offset: [[0.35, 0.65], [0.5, 0.5]] });
  });

  it('the pointer follower: one listener, each move animated over the lag', () => {
    const page = pageOf([motionOf({ frames: [], follow: { lagMs: 120, easing: { css: 'ease' } } })]);
    expect(page.of('animate')).toEqual([]);
    (page.win.document as unknown as Target).fire('pointermove', { clientX: 150, clientY: 25 });
    const [move] = page.of('animate');
    expect(move!.keyframes).toEqual({ translate: '100px 0px' });
    expect(move!.options).toEqual({ duration: 0.12, ease: [0.25, 0.1, 0.25, 1] });
  });
});

describe('a change between two layouts: Motion’s layout projection', () => {
  it('marks the element for projection, starts it at the first layout and projects the change to the second', () => {
    const page = pageOf([motionOf({ frames: [], layout: LAYOUT, durationMs: 1200, delayMs: 50, needs: [`${MCAP}layout-projection`] })]);
    const [layout] = page.of('layout');
    expect(page.element()!.attributes.get('data-layout')).toBe('');
    expect(layout!.applied).toEqual({ 'margin-left': '300px' });
    expect(layout!.options).toEqual({ duration: 1.2, delay: 0.05, ease: 'linear' });
    expect(page.of('animate')).toEqual([]);
  });

  it('into a state it goes to the second layout and back; its frames play alongside on the same start', () => {
    const page = pageOf([motionOf({ layout: LAYOUT, start: { kind: 'state', pseudoClass: ':hover' } })]);
    expect(page.element()!.inline).toEqual({ 'margin-left': '0px' });
    expect(page.of('layout')).toEqual([]);
    const leave = page.of('hover')[0]!.start() as () => void;
    expect(page.of('layout').map((l) => l.applied)).toEqual([{ 'margin-left': '300px' }]);
    expect(page.of('animate')[0]!.controls.state).toBe('running');
    leave();
    expect(page.of('layout').map((l) => l.applied)).toEqual([{ 'margin-left': '300px' }, { 'margin-left': '0px' }]);
  });

  it('in view, it projects once it is seen', () => {
    const page = pageOf([motionOf({ frames: [], layout: LAYOUT, start: { kind: 'in-view' } })]);
    expect(page.of('layout')).toEqual([]);
    page.of('inView')[0]!.start();
    expect(page.of('layout')).toHaveLength(1);
  });
});

/* ── Reduced motion ──────────────────────────────────────────────────────── */

describe('reduced motion, read exactly as the package’s runtime reads it', () => {
  for (const [signal, env] of [['the OS preference', { reducedOS: true }], ['the flag on an ancestor', { flagged: true }]] as const) {
    it(`${signal}: a motion lands at its last frame at once; one that plays as authored still plays`, () => {
      const landed = pageOf([motionOf({ delayMs: 300, iterations: 'infinite' })], env).of('animate')[0]!;
      expect(landed.keyframes).toEqual({ opacity: [1, 1] });
      expect(landed.options).toMatchObject({ duration: 0, delay: 0, repeat: 0 });
      const signed = pageOf([motionOf({ reduced: { plays: true, keeps: [] } })], env).of('animate')[0]!;
      expect(signed.keyframes).toEqual({ opacity: [0, 1] });
      expect(signed.options.duration).toBe(0.2);
    });

    it(`${signal}: the properties its behaviour keeps still move; the rest land`, () => {
      const call = pageOf([motionOf({ frames: [
        { offset: 0, values: { opacity: '0', transform: 'translateY(8px)' } },
        { offset: 1, values: { opacity: '1', transform: 'none' } },
      ], reduced: { plays: false, keeps: ['opacity'] } })], env).of('animate')[0]!;
      expect(call.keyframes).toEqual({ opacity: [0, 1], transform: ['none', 'none'] });
      expect(call.options.duration).toBe(0.2);
    });

    it(`${signal}: a layout change lands at once, with no projection`, () => {
      const page = pageOf([motionOf({ frames: [], layout: LAYOUT })], env);
      expect(page.of('layout')).toEqual([]);
      expect(page.element()!.inline).toEqual({ 'margin-left': '300px' });
    });

    it(`${signal}: the follower stays where it is, with no pointer listener at all`, () => {
      const page = pageOf([motionOf({ frames: [], follow: { lagMs: 120, easing: { css: 'linear' } } })], env);
      expect((page.win.document as unknown as Target).listeners.get('pointermove') ?? []).toEqual([]);
      expect(page.element()!.style.translate).toBe('');
    });
  }

  it('a change of either signal re-installs the page: the old animations are cancelled and the new ones read the signal', () => {
    const page = pageOf([motionOf({ start: { kind: 'in-view' } })]);
    const first = page.of('animate')[0]!.controls;
    page.media.matches = true;
    page.media.fire('change');
    expect(first.state).toBe('cancelled');
    expect(page.cleanups).toContain('inView');
    expect(page.of('animate')[1]!.options.duration).toBe(0);
    page.observers.at(-1)!.callback();
    expect(page.of('animate')).toHaveLength(3);
  });
});

/* ── What it cannot play, by name ────────────────────────────────────────── */

describe('cannotPlay names what it cannot play, and never approximates', () => {
  it('plays what it is declared to cover', () => {
    for (const motion of [
      motionOf({ needs: [`${MCAP}viewport-start`, `${MCAP}sequencing`] }),
      motionOf({ frames: [], layout: LAYOUT, needs: [`${MCAP}layout-projection`] }),
      motionOf({ start: { kind: 'scroll', start: 'cover 0%', end: 'cover 100%', axis: 'block' }, needs: [`${MCAP}scroll-linked`] }),
    ]) expect(adapter.cannotPlay(motion)).toEqual([]);
  });

  it('refuses each by name', () => {
    expect(adapter.cannotPlay(motionOf({ needs: [`${MCAP}gesture-velocity`, `${MCAP}svg-path`] }))).toEqual([`needs ${MCAP}gesture-velocity`, `needs ${MCAP}svg-path`]);
    expect(adapter.cannotPlay(motionOf({ target: { kind: 'scene', node: 'hero', part: 'rotation' }, frames: [{ offset: 0, values: { rotation: [0, 1, 0] } }] }))).toEqual([
      'plays DOM elements only; hero is a scene node (rotation)',
      'plays CSS values only; rotation is not CSS text',
    ]);
    expect(adapter.cannotPlay(motionOf({ frames: [{ offset: 0, values: { opacity: '0' }, easing: { css: 'bounce' } }] }))).toEqual(['eases its frame at 0 with bounce, which is not a CSS easing']);
    expect(adapter.cannotPlay(motionOf({ frames: [{ offset: 0, values: { opacity: '0' }, easing: { variable: '--x', fallback: 'spring(1)' } }] }))).toEqual(['eases its frame at 0 with spring(1), which is not a CSS easing']);
    expect(adapter.cannotPlay(motionOf({ iterations: 1.5 }))).toEqual(['plays whole iterations only; 1.5 is not one']);
    expect(adapter.cannotPlay(motionOf({ start: { kind: 'scroll', start: 'entry-crossing 0%', end: 'cover 100%', axis: 'block' } }))).toEqual([
      'reads the scroll ranges entry, exit, contain and cover only; entry-crossing 0% is not one',
    ]);
    expect(adapter.cannotPlay(motionOf({ layout: LAYOUT, start: { kind: 'scroll', start: 'cover 0%', end: 'cover 100%', axis: 'block' }, iterations: 2, direction: 'alternate' }))).toEqual([
      'plays a change between two layouts on its start, never scrubbed by scroll',
      'plays a change between two layouts once, never looped',
      'plays a change between two layouts forwards only, not alternate',
    ]);
    expect(adapter.cannotPlay(motionOf({ frames: [], layout: LAYOUT, follow: { lagMs: 0, easing: { css: 'linear' } } }))).toEqual([
      'plays a change between two layouts or a pointer follower, not both',
    ]);
  });

  it('reads every CSS easing function, and nothing else', () => {
    for (const css of ['linear', 'ease', 'ease-in-out', 'step-end', 'cubic-bezier(0.2, 0, 0, 1)', 'linear(0, 0.5 40%, 1)', 'linear(0, 0.2 10% 20%, 1)', 'steps(4, jump-none)'])
      expect([css, readsCssEasing(css)]).toEqual([css, true]);
    for (const css of ['bounce', 'cubic-bezier(1, 2)', 'linear(0)', 'steps(0)', 'steps(1, jump-none)', 'spring(1, 100, 10, 0)'])
      expect([css, readsCssEasing(css)]).toEqual([css, false]);
  });

  it('the package’s own runtime refuses a layout change by name (positive control: the need alone is not the only guard)', () => {
    const ours = vocabulary.runtimes.find((r) => r.generatedPerPage)!;
    const runtime = webAnimationsRuntime({ runtime: ours.iri, covers: ours.capabilities, header: '/* g */', cleanupPrefix: '__m:' });
    expect(runtime.cannotPlay(motionOf({ layout: LAYOUT }))).toEqual(['plays keyed frames only; a change between two layouts is measured, not keyed']);
  });
});

/* ── The page script, the entry, and the declared facts ──────────────────── */

describe('the page script and the adapter entry', () => {
  it('imports only what its motions use, from the package the project has', () => {
    const script = motionAdapter({ runtime: declared.iri, covers: declared.capabilities, header: '/* host header */', cleanupPrefix: '__host:', library: 'framer-motion' })
      .pageScript('home', [motionOf({}), motionOf({ frames: [], layout: LAYOUT })]);
    const lines = script.split('\n');
    expect(lines[0]).toBe('/* host header */');
    expect(lines[1]).toBe('import { animate, LayoutAnimationBuilder } from "framer-motion/dom";');
    expect(script).toContain('"cleanupKey":"__host:home"');
    expect(adapter.pageScript('home', [motionOf({ start: { kind: 'in-view' } })]).split('\n')[1]).toBe('import { animate, inView } from "motion";');
    expect(libraryImportsFor([])).toEqual([]);
    expect(adapter.pageScript('none', []).split('\n').some((l) => l.startsWith('import '))).toBe(false);
  });

  it('createAdapter is the contract’s entry: the declared runtime, covering what its Turtle says', () => {
    expect(adapter.runtime).toBe(`${MRUNTIME}motion`);
    expect(declared.adapter).toEqual({ kind: 'module', entry: '@linked.cm/motion/adapters/motion' });
    expect([...declared.capabilities].map((c) => c.slice(MCAP.length)).sort()).toEqual(['layout-projection', 'pointer-follow', 'scroll-linked', 'sequencing', 'viewport-start']);
    /* Its cover is what it is handed, not a list of its own. */
    expect(createAdapter({ runtime: 'x', covers: new Set() }).cannotPlay(motionOf({ needs: [`${MCAP}layout-projection`] }))).toEqual([`needs ${MCAP}layout-projection`]);
  });

  it('runtimesCovering: ours first where it covers the need, Motion for layout projection, nothing for what neither plays', () => {
    const ids = (...needs: string[]) => runtimesCovering(needs.map((n) => `${MCAP}${n}`), vocabulary.runtimes).map((r) => r.id);
    expect(ids('viewport-start', 'pointer-follow')).toEqual(['web-animations', 'motion']);
    expect(ids('layout-projection')).toEqual(['motion']);
    expect(ids('layout-projection', 'scroll-linked')).toEqual(['motion']);
    expect(ids('gesture-velocity')).toEqual([]);
    expect(ids('skeletal-clip')).toEqual([]);
  });

  it('detection finds a project by either package name and either import', () => {
    const detection = declared.detection!;
    expect(detection.packageNames).toEqual(['framer-motion', 'motion', 'motion-dom']);
    expect(detection.imports).toEqual(expect.arrayContaining(['motion', 'motion/react', 'framer-motion', 'framer-motion/dom']));
    expect(detection.importNeeds).toEqual(expect.arrayContaining([
      { pattern: 'animateLayout', capability: `${MCAP}layout-projection` },
      { pattern: 'LayoutGroup', capability: `${MCAP}layout-projection` },
    ]));
  });
});
