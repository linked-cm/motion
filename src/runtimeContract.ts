/**
 * The runtime-adapter contract.
 *
 * A motion CSS cannot express (rung 3) is handed across this boundary as a
 * `RuntimeMotion`: what moves, from what, for how long, what starts it and
 * what reduced motion does — never which library plays it. An adapter takes
 * those and writes the page's script; it says by name what it cannot play
 * and never approximates. Which adapter plays a page is chosen from the
 * declared runtimes (`motion-runtimes.ttl`, `runtimesCovering`), never from
 * the record. The record never names a runtime, so switching one means
 * playing the same records with another adapter.
 */

/** How a step eases: a CSS easing, or a theme token with the easing it falls back to. */
export type RuntimeEasing =
  | { readonly css: string }
  | { readonly variable: string; readonly fallback: string };

/**
 * A value at one step. CSS text for a DOM target (`translate3d(0px, -3px, 0px)`);
 * a number or a vector for a scene target's part (a scale, a position, a
 * morph weight). Widened now so 3D needs no breaking change (§7.9.2).
 */
export type RuntimeValue = string | number | readonly number[];

export interface RuntimeFrame {
  /** 0…1 of the motion. */
  readonly offset: number;
  /**
   * Property → value at this step: a CSS property for a DOM target, the
   * part's own field for a scene target. A frame may name only some of the
   * motion's properties; each property eases between the frames that name it.
   */
  readonly values: Readonly<Record<string, RuntimeValue>>;
  /** How it eases from here to the next step. */
  readonly easing?: RuntimeEasing;
}

/** The part of a scene node a motion moves: a transform channel, a uniform, a morph target or a clip. */
export type RuntimeScenePart =
  | 'position'
  | 'rotation'
  | 'quaternion'
  | 'scale'
  | `uniform:${string}`
  | `morph:${string}`
  | `clip:${string}`;

/** Where a motion plays: DOM elements by selector, or one part of a scene node (§7.9.2). */
export type RuntimeTarget =
  | { readonly kind: 'dom'; readonly selector: string }
  | { readonly kind: 'scene'; readonly node: string; readonly part: RuntimeScenePart };

/** What starts a motion. */
export type RuntimeStart =
  | { readonly kind: 'load' }
  /** Into a UI state; the pseudo-class the page would use for it. */
  | { readonly kind: 'state'; readonly pseudoClass: string }
  /** Once, when the element enters the viewport, on the clock. */
  | { readonly kind: 'in-view' }
  /** Scrubbed by the scroll position between two range offsets (`entry 0%`, `cover 35%`). */
  | { readonly kind: 'scroll'; readonly start: string; readonly end: string; readonly axis: 'block' | 'inline' };

/**
 * One timeline's motion on one target (§7.9.2): every property the timeline
 * moves on that target, in ONE keyframe list, so it is one observer and one
 * animation, never one per property. A timeline that moves several targets
 * (or one target at several delays, a stagger) is several motions with the
 * same `timelineId`.
 */
export interface RuntimeMotion {
  /** Stable, for the page's cleanup and for refusals. */
  readonly id: string;
  /** The record's timeline it plays; shared by every motion of that timeline. */
  readonly timelineId: string;
  /** Where it plays. */
  readonly target: RuntimeTarget;
  readonly start: RuntimeStart;
  readonly durationMs: number;
  readonly delayMs: number;
  readonly iterations: number | 'infinite';
  readonly direction: 'normal' | 'reverse' | 'alternate' | 'alternate-reverse';
  /** Keyed frames, for a motion that plays from one state to another. */
  readonly frames: readonly RuntimeFrame[];
  /** Follows the pointer with a lag, for a motion that does. */
  readonly follow?: { readonly lagMs: number; readonly easing: RuntimeEasing };
  /**
   * Moves between two layouts, for a motion that does (layout projection):
   * the element's style in each, as CSS text. The start takes it from `from`
   * to `to` (and back, out of a state); the box between them is measured,
   * never keyed. The frames, where it has any, still play alongside, on the
   * same clock.
   */
  readonly layout?: {
    readonly from: Readonly<Record<string, string>>;
    readonly to: Readonly<Record<string, string>>;
    /** How the box eases from one layout to the other. */
    readonly easing?: RuntimeEasing;
  };
  readonly reduced: {
    /** Plays as authored under reduced motion (a signed suppression). */
    readonly plays: boolean;
    /** Properties that still move (Fade only's opacity); the rest land. */
    readonly keeps: readonly string[];
  };
  /** The declared capabilities it needs (IRIs). */
  readonly needs: readonly string[];
}

export interface MotionRuntimeAdapter {
  /** The declared `motion:MotionRuntime` it implements. */
  readonly runtime: string;
  /** Why it cannot play `motion`, by name; empty when it can. */
  cannotPlay(motion: RuntimeMotion): readonly string[];
  /**
   * The script one page loads to play its motions: page-level, so it is one
   * install, one cleanup and shared observers, which is also what sequencing
   * and layout projection need (§7.9.2).
   */
  pageScript(pageKey: string, motions: readonly RuntimeMotion[]): string;
}

/**
 * What a motion package's adapter module exports at its declared entry
 * (`motion:adapterEntry`): one function that, given the facts
 * its own Turtle declared, returns the adapter. The module imports only this
 * contract; it never imports from the host.
 */
export interface MotionAdapterModule {
  createAdapter(declared: {
    /** The runtime's IRI, as its Turtle declares it. */
    readonly runtime: string;
    /** The capability IRIs its Turtle says it covers. */
    readonly covers: ReadonlySet<string>;
  }): MotionRuntimeAdapter;
}

/**
 * Reduced motion as one signal: the OS preference,
 * or this flag on an ancestor — the preview adapter sets it on the previewed
 * document's root when the editor's reduced-motion condition is On, and the
 * labs set it on their canvas. The page's CSS and every adapter read both.
 */
export const MOTION_REDUCED_FLAG = Object.freeze({ attribute: 'data-reduced', on: 'on' });

/** The selector prefix that holds under the flag. */
export const reducedFlagSelector = (): string => `[${MOTION_REDUCED_FLAG.attribute}="${MOTION_REDUCED_FLAG.on}"]`;

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
