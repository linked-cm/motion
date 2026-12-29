/**
 * Motion's spring, read two ways (`@linked.cm/motion/adapters/motionSpring`):
 * as Physics (stiffness, damping, mass) or as Bounce + duration (bounce, and
 * the visual duration it settles in). One spring, two spellings; this module
 * turns one into the other so a host can rewrite a spring's options without
 * changing how it moves.
 *
 * The arithmetic is Motion's own (motion-dom 15.0.1,
 * `animation/generators/spring`, MIT): a bounce is a damping ratio as SwiftUI
 * maps it (0 critically damped, towards 1 undamped, below 0 overdamped,
 * limited at 0.05), a visual duration is the time of one natural period over
 * 1.2, and an overdamped spring's frequency is scaled so it arrives when the
 * critically damped one would. A duration without a visual duration is solved
 * numerically as Motion solves it (`findSpring`). The spring from Physics uses
 * mass 1, Motion's default, which time-defined springs assume.
 *
 * Pure and import-free; nothing else in this package imports it.
 */

export interface SpringPhysics {
  readonly stiffness: number;
  readonly damping: number;
  readonly mass?: number;
}

export interface SpringFeel {
  readonly bounce: number;
  /** Seconds. */
  readonly visualDuration: number;
}

/** Motion's limits (motion-dom 15.0.1). */
const MIN_DAMPING = 0.05;
const VISUAL_PERIOD = 1.2;
const ROOT_ITERATIONS = 12;
const SAFE_MIN = 0.001;
const MIN_DURATION = 0.01;
const MAX_DURATION = 10;

/** Motion's bounce → damping ratio. */
export const dampingRatioOfBounce = (bounce: number): number =>
  bounce < 0 ? 1 / Math.max(1 + bounce, MIN_DAMPING) : Math.max(1 - bounce, MIN_DAMPING);

/** The bounce that gives a damping ratio (the inverse, within Motion's limits). */
export const bounceOfDampingRatio = (ratio: number): number => (ratio <= 1 ? 1 - ratio : 1 / ratio - 1);

function approximateRoot(envelope: (x: number) => number, derivative: (x: number) => number, guess: number): number {
  let result = guess;
  for (let i = 1; i < ROOT_ITERATIONS; i += 1) result -= envelope(result) / derivative(result);
  return result;
}

/** Motion's scale of an overdamped spring's natural frequency (1 at or below critical damping). */
export function overdampedFreqScale(dampingRatio: number, criticalFreqTime: number): number {
  if (!(dampingRatio > 1)) return 1;
  const root = Math.sqrt(dampingRatio * dampingRatio - 1);
  const slow = dampingRatio - root;
  const fast = dampingRatio + root;
  const target = 2 * root * Math.exp(-criticalFreqTime) * (1 + criticalFreqTime);
  return (
    approximateRoot(
      (t) => fast * Math.exp(-slow * t) - slow * Math.exp(-fast * t) - target,
      (t) => Math.exp(-fast * t) - Math.exp(-slow * t),
      criticalFreqTime
    ) / criticalFreqTime
  );
}

/** Bounce + visual duration → the Physics Motion resolves it to (mass 1). */
export function physicsOfFeel(feel: SpringFeel): Required<SpringPhysics> {
  if (!Number.isFinite(feel.bounce) || feel.bounce < -1 || feel.bounce > 1) {
    throw new RangeError(`bounce must be finite between -1 and 1 (got ${feel.bounce})`);
  }
  if (!Number.isFinite(feel.visualDuration) || feel.visualDuration <= 0) {
    throw new RangeError(`visualDuration must be a positive finite number (got ${feel.visualDuration})`);
  }
  const ratio = dampingRatioOfBounce(feel.bounce);
  const root = ((2 * Math.PI) / (feel.visualDuration * VISUAL_PERIOD)) * overdampedFreqScale(ratio, (2 * Math.PI) / VISUAL_PERIOD);
  const stiffness = root * root;
  return { stiffness, damping: 2 * ratio * Math.sqrt(stiffness), mass: 1 };
}

/** Physics → the bounce and visual duration that move the same (written for mass 1). */
export function feelOfPhysics(physics: SpringPhysics): SpringFeel {
  const mass = physics.mass ?? 1;
  if (!Number.isFinite(physics.stiffness) || physics.stiffness <= 0) {
    throw new RangeError(`stiffness must be a positive finite number (got ${physics.stiffness})`);
  }
  if (!Number.isFinite(physics.damping) || physics.damping < 0) {
    throw new RangeError(`damping must be a non-negative finite number (got ${physics.damping})`);
  }
  if (!Number.isFinite(mass) || mass <= 0) {
    throw new RangeError(`mass must be a positive finite number (got ${mass})`);
  }
  const ratio = physics.damping / (2 * Math.sqrt(physics.stiffness * mass));
  const natural = Math.sqrt(physics.stiffness / mass);
  const scale = overdampedFreqScale(ratio, (2 * Math.PI) / VISUAL_PERIOD);
  return { bounce: bounceOfDampingRatio(ratio), visualDuration: ((2 * Math.PI) / (VISUAL_PERIOD * natural)) * scale };
}

/** Bounce + duration (no visual duration) → Physics, solved as Motion's `findSpring` solves it (seconds in). */
export function physicsOfBounceDuration(input: { readonly bounce: number; readonly duration: number }): Required<SpringPhysics> {
  if (!Number.isFinite(input.bounce) || input.bounce < -1 || input.bounce > 1) {
    throw new RangeError(`bounce must be finite between -1 and 1 (got ${input.bounce})`);
  }
  if (!Number.isFinite(input.duration) || input.duration <= 0) {
    throw new RangeError(`duration must be a positive finite number (got ${input.duration})`);
  }
  const ratio = dampingRatioOfBounce(input.bounce);
  const duration = Math.min(MAX_DURATION, Math.max(MIN_DURATION, input.duration));
  const calcAngularFreq = (f: number, r: number) => f * Math.sqrt(1 - r * r);
  let envelope: (f: number) => number;
  let derivative: (f: number) => number;
  if (ratio < 1) {
    envelope = (f) => {
      const decay = f * ratio;
      return SAFE_MIN - (decay / calcAngularFreq(f, ratio)) * Math.exp(-decay * duration);
    };
    derivative = (f) => {
      const decay = f * ratio;
      const e = ratio * ratio * f * f * duration;
      const g = calcAngularFreq(f * f, ratio);
      const factor = -envelope(f) + SAFE_MIN > 0 ? -1 : 1;
      return (factor * -e * Math.exp(-decay * duration)) / g;
    };
  } else {
    envelope = (f) => -SAFE_MIN + Math.exp(-f * duration) * (f * duration + 1);
    derivative = (f) => Math.exp(-f * duration) * (-f * (duration * duration));
  }
  const critical = approximateRoot(envelope, derivative, 5 / duration);
  const natural = critical * overdampedFreqScale(ratio, critical * duration);
  const stiffness = natural * natural;
  return { stiffness, damping: ratio * 2 * Math.sqrt(stiffness), mass: 1 };
}

/**
 * The converter as a site's readings call it (`motion:convertedBy "motion-spring"`): the values of the reading the
 * code is written in, by their declared roles (`motion:converterRole`), and the roles of the reading to write; the
 * values for those roles, or undefined where the written ones cannot decide the spring. Physics is written for
 * mass 1 (its `mass` role is left out); Bounce + duration as a bounce and a visual duration.
 */
export function convertSpringReading(
  from: Readonly<Record<string, number>>,
  toRoles: readonly string[]
): Readonly<Record<string, number>> | undefined {
  const wantsFeel = toRoles.includes('bounce');
  const wantsPhysics = toRoles.includes('stiffness');
  if (wantsFeel && from.stiffness !== undefined && from.damping !== undefined) {
    const mass = from.mass ?? 1;
    if (!Number.isFinite(from.stiffness) || !(from.stiffness > 0) || !Number.isFinite(from.damping) || from.damping < 0 || !Number.isFinite(mass) || !(mass > 0)) return undefined;
    const feel = feelOfPhysics({ stiffness: from.stiffness, damping: from.damping, mass });
    return toRoles.includes('visualDuration') ? { bounce: feel.bounce, visualDuration: feel.visualDuration } : undefined;
  }
  if (wantsPhysics && from.bounce !== undefined) {
    if (!Number.isFinite(from.bounce) || from.bounce < -1 || from.bounce > 1) return undefined;
    const physics =
      from.visualDuration !== undefined
        ? Number.isFinite(from.visualDuration) && from.visualDuration > 0
          ? physicsOfFeel({ bounce: from.bounce, visualDuration: from.visualDuration })
          : undefined
        : from.duration !== undefined
          ? Number.isFinite(from.duration) && from.duration > 0
            ? physicsOfBounceDuration({ bounce: from.bounce, duration: from.duration })
            : undefined
          : undefined;
    return physics ? { stiffness: physics.stiffness, damping: physics.damping } : undefined;
  }
  return undefined;
}

/** The converters a site's readings may name (`motion:convertedBy`), by that name. */
export const READING_CONVERTERS: Readonly<
  Record<string, (from: Readonly<Record<string, number>>, toRoles: readonly string[]) => Readonly<Record<string, number>> | undefined>
> = Object.freeze({ 'motion-spring': convertSpringReading });
